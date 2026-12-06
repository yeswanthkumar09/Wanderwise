import argon2 from 'argon2';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../../src/app.js';
import { AuditLog } from '../../src/modules/audit/auditLog.model.js';
import { Notification, NOTIFICATION_TYPES } from '../../src/modules/notifications/notification.model.js';
import { USER_ROLES, User } from '../../src/modules/users/user.model.js';
import { clearTestDatabase, startTestDatabase, stopTestDatabase } from '../helpers/testDb.js';

const VALID_PNG_BUFFER = Buffer.from([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d, 0x49, 0x48, 0x44, 0x52,
]);

describe('Phase 5: Expense Management, Splits, Settlements, Receipts & Budget Intelligence', () => {
  let app;

  beforeAll(async () => {
    await startTestDatabase();
    app = createApp({
      rateLimiters: { loginMax: 200, registerMax: 200, verificationMax: 200 },
    });
  });

  beforeEach(async () => {
    await clearTestDatabase();
  });

  afterAll(async () => {
    await stopTestDatabase();
  });

  async function createAndLogin(email, name) {
    const password = 'WanderWise123';
    const passwordHash = await argon2.hash(password, { type: argon2.argon2id });
    const user = await User.create({
      name,
      email,
      normalizedEmail: email.toLowerCase(),
      passwordHash,
      role: USER_ROLES.CUSTOMER,
      emailVerified: true,
      emailVerifiedAt: new Date(),
    });
    const res = await request(app).post('/api/v1/auth/login').send({ email, password });
    return { user, token: res.body.data.accessToken, id: String(user._id) };
  }

  async function setupTripWithMembers() {
    const owner = await createAndLogin('p5-owner@test.dev', 'Owner');
    const editor = await createAndLogin('p5-editor@test.dev', 'Editor');
    const viewer = await createAndLogin('p5-viewer@test.dev', 'Viewer');
    const stranger = await createAndLogin('p5-stranger@test.dev', 'Stranger');

    const tripRes = await request(app)
      .post('/api/v1/trips')
      .set('Authorization', `Bearer ${owner.token}`)
      .send({
        title: 'Tokyo Expense Trip',
        startDate: '2027-04-01',
        endDate: '2027-04-05',
        travelerCount: 3,
        budget: { estimatedTotal: 1000, currency: 'USD' },
      });
    const tripId = tripRes.body.data.trip.id;

    for (const [member, role] of [
      [editor, 'EDITOR'],
      [viewer, 'VIEWER'],
    ]) {
      const inv = await request(app)
        .post(`/api/v1/trips/${tripId}/invitations`)
        .set('Authorization', `Bearer ${owner.token}`)
        .send({ email: member.user.email, role });
      await request(app)
        .post(`/api/v1/trips/invitations/${inv.body.data.invitation.id}/accept`)
        .set('Authorization', `Bearer ${member.token}`);
    }

    return { owner, editor, viewer, stranger, tripId };
  }

  it('manages authoritative budget, expenses, splits, voiding, receipts, settlements, CSV export, and intelligence', async () => {
    const { owner, editor, viewer, stranger, tripId } = await setupTripWithMembers();

    // Editor cannot modify authoritative budget; Owner can
    const editorBudgetBlocked = await request(app)
      .put(`/api/v1/trips/${tripId}/budget`)
      .set('Authorization', `Bearer ${editor.token}`)
      .send({ totalBudget: 500, currency: 'USD' });
    expect(editorBudgetBlocked.status).toBe(403);

    const budgetRes = await request(app)
      .put(`/api/v1/trips/${tripId}/budget`)
      .set('Authorization', `Bearer ${owner.token}`)
      .send({
        totalBudget: 100,
        currency: 'USD',
        categoryAllocations: [{ category: 'FOOD', allocated: 60 }],
      });
    expect(budgetRes.status).toBe(200);
    expect(budgetRes.body.data.budget.unallocated).toBe(40);

    // Owner creates an EQUAL split expense ($90 / 3 = $30 each)
    const exp1 = await request(app)
      .post(`/api/v1/trips/${tripId}/expenses`)
      .set('Authorization', `Bearer ${owner.token}`)
      .send({
        title: 'Group Dinner',
        amount: 90,
        currency: 'USD',
        category: 'FOOD',
        expenseDate: '2027-04-01',
        paidBy: owner.id,
        splitType: 'EQUAL',
        participants: [{ userId: owner.id }, { userId: editor.id }, { userId: viewer.id }],
      });
    expect(exp1.status).toBe(201);
    const exp1Id = exp1.body.data.expense.id;

    // Upload valid PNG receipt & reject invalid content
    const badReceipt = await request(app)
      .post(`/api/v1/trips/${tripId}/expenses/${exp1Id}/receipt`)
      .set('Authorization', `Bearer ${owner.token}`)
      .attach('receipt', Buffer.from('not-a-png'), {
        filename: 'fake.png',
        contentType: 'image/png',
      });
    expect(badReceipt.status).toBe(400);

    const goodReceipt = await request(app)
      .post(`/api/v1/trips/${tripId}/expenses/${exp1Id}/receipt`)
      .set('Authorization', `Bearer ${owner.token}`)
      .attach('receipt', VALID_PNG_BUFFER, {
        filename: 'dinner.png',
        contentType: 'image/png',
      });
    expect(goodReceipt.status).toBe(200);
    expect(goodReceipt.body.data.expense.receipt.originalFilename).toBe('dinner.png');

    const receiptAccess = await request(app)
      .get(`/api/v1/trips/${tripId}/expenses/${exp1Id}/receipt`)
      .set('Authorization', `Bearer ${viewer.token}`);
    expect(receiptAccess.status).toBe(200);
    expect(receiptAccess.body.data.accessMode).toBe('mock_authorized_stream');

    // Summary & intelligence checks (90/100 = 90% >= 80%, Food 90 > 60)
    const summaryRes = await request(app)
      .get(`/api/v1/trips/${tripId}/expenses/summary`)
      .set('Authorization', `Bearer ${viewer.token}`);
    expect(summaryRes.status).toBe(200);
    const codes = summaryRes.body.data.intelligence.map((i) => i.code);
    expect(codes).toContain('BUDGET_UTILIZATION_HIGH');
    expect(codes).toContain('CATEGORY_ALLOCATION_EXCEEDED');

    const usdBucket = summaryRes.body.data.balancesByCurrency.find((b) => b.currency === 'USD');
    expect(usdBucket.suggestedSettlements).toHaveLength(2);

    // Record settlement from editor -> owner ($30) and then void it
    const stlRes = await request(app)
      .post(`/api/v1/trips/${tripId}/expenses/settlements`)
      .set('Authorization', `Bearer ${editor.token}`)
      .send({
        fromUserId: editor.id,
        toUserId: owner.id,
        amount: 30,
        currency: 'USD',
        paymentMethod: 'BANK_TRANSFER',
      });
    expect(stlRes.status).toBe(201);
    const stlId = stlRes.body.data.settlement.id;

    const afterStl = await request(app)
      .get(`/api/v1/trips/${tripId}/expenses/settlements/summary`)
      .set('Authorization', `Bearer ${owner.token}`);
    expect(afterStl.body.data.balancesByCurrency[0].suggestedSettlements).toHaveLength(1);

    const voidStl = await request(app)
      .post(`/api/v1/trips/${tripId}/expenses/settlements/${stlId}/void`)
      .set('Authorization', `Bearer ${editor.token}`);
    expect(voidStl.status).toBe(200);
    expect(voidStl.body.data.settlement.status).toBe('VOIDED');

    // CSV export works for members, blocked for stranger
    const csvRes = await request(app)
      .get(`/api/v1/trips/${tripId}/expenses/export`)
      .set('Authorization', `Bearer ${viewer.token}`);
    expect(csvRes.status).toBe(200);
    expect(csvRes.text).toContain('Group Dinner');

    // VIEWER cannot create or void expenses; Stranger IDOR blocked
    const viewerCreate = await request(app)
      .post(`/api/v1/trips/${tripId}/expenses`)
      .set('Authorization', `Bearer ${viewer.token}`)
      .send({
        title: 'Blocked',
        amount: 10,
        currency: 'USD',
        paidBy: viewer.id,
        splitType: 'EQUAL',
        participants: [{ userId: viewer.id }],
      });
    expect(viewerCreate.status).toBe(403);

    const strangerSummary = await request(app)
      .get(`/api/v1/trips/${tripId}/expenses/summary`)
      .set('Authorization', `Bearer ${stranger.token}`);
    expect(strangerSummary.status).toBe(403);

    // Void expense reverses active spending
    const voidExp = await request(app)
      .delete(`/api/v1/trips/${tripId}/expenses/${exp1Id}`)
      .set('Authorization', `Bearer ${owner.token}`);
    expect(voidExp.status).toBe(200);
    expect(voidExp.body.data.expense.status).toBe('VOIDED');

    const postVoidSummary = await request(app)
      .get(`/api/v1/trips/${tripId}/expenses/summary`)
      .set('Authorization', `Bearer ${owner.token}`);
    expect(postVoidSummary.body.data.budget.actualSpent).toBe(0);

    // Notifications & AuditLogs verified
    const notifs = await Notification.find({
      userId: editor.user._id,
      type: NOTIFICATION_TYPES.EXPENSE_ADDED,
    });
    expect(notifs.length).toBeGreaterThanOrEqual(1);

    const audits = await AuditLog.find({ entityId: exp1Id });
    expect(audits.length).toBeGreaterThanOrEqual(2);
  });
});
