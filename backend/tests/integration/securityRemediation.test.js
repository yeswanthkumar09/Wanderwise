import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { createApp } from '../../src/app.js';
import { AIConversation } from '../../src/modules/ai/ai.conversation.model.js';
import { AIActionProposal, AI_ACTION_STATUSES } from '../../src/modules/ai/ai.actionProposal.model.js';
import { AIToolExecution } from '../../src/modules/ai/ai.toolExecution.model.js';
import { computeActionPayloadHash } from '../../src/modules/ai/ai.guardrails.service.js';
import {
  confirmActionProposal,
  executeRegisteredToolCall,
  rejectActionProposal,
} from '../../src/modules/ai/ai.tool.executor.js';
import { EmailVerificationChallenge } from '../../src/modules/auth/verificationChallenge.model.js';
import { PasswordResetToken } from '../../src/modules/auth/passwordResetToken.model.js';
import { RefreshSession, REVOCATION_REASONS } from '../../src/modules/auth/refreshSession.model.js';
import { Expense } from '../../src/modules/expenses/expense.model.js';
import { ItineraryActivity } from '../../src/modules/trips/itineraryActivity.model.js';
import { ItineraryDay } from '../../src/modules/trips/itineraryDay.model.js';
import { TRIP_MEMBER_ROLES, Trip } from '../../src/modules/trips/trip.model.js';
import { USER_ROLES, User } from '../../src/modules/users/user.model.js';
import { getMockEmailOutbox } from '../../src/services/email.service.js';
import { getRegisteredTool } from '../../src/modules/ai/ai.tool.registry.js';
import {
  clearTestDatabase,
  extractCookies,
  startTestDatabase,
  stopTestDatabase,
} from '../helpers/testDb.js';

describe('Workstream 1A: Security, Atomicity, KYC Signatures & CSV Formula Safety', () => {
  let app;

  beforeAll(async () => {
    await startTestDatabase();
    process.env.AI_PROVIDER = 'mock';
    app = createApp({
      rateLimiters: {
        loginMax: 100,
        registerMax: 100,
        verificationMax: 100,
        recoveryMax: 100,
        generalMax: 500,
      },
    });
  });

  afterAll(async () => {
    await stopTestDatabase();
  });

  beforeEach(async () => {
    await clearTestDatabase();
  });

  async function registerAndVerifyUser({
    name = 'Security Tester',
    email = 'sec@example.com',
    password = 'WanderWise123',
    role = 'CUSTOMER',
  } = {}) {
    const endpoint = role === 'SELLER' ? '/api/v1/auth/register-seller' : '/api/v1/auth/register';
    const reg = await request(app).post(endpoint).send({ name, email, password });
    expect(reg.status).toBe(201);
    const code = [...getMockEmailOutbox()].reverse().find((m) => m.to === email)?.meta?.code;
    await request(app).post('/api/v1/auth/verify-email').send({ email, code }).expect(200);
    const login = await request(app).post('/api/v1/auth/login').send({ email, password });
    expect(login.status).toBe(200);
    return {
      user: login.body.data.user,
      accessToken: login.body.data.accessToken,
      cookies: extractCookies(login).map,
      email,
      password,
    };
  }

  it('prevents concurrent refresh token rotation races and revokes family on concurrent replay', async () => {
    const account = await registerAndVerifyUser({ email: 'race-refresh@example.com' });
    const { ww_refresh_token: refreshToken, ww_csrf_token: csrfToken } = account.cookies;

    const results = await Promise.all(
      Array.from({ length: 4 }, () =>
        request(app)
          .post('/api/v1/auth/refresh')
          .set('Origin', 'http://localhost:5173')
          .set('X-CSRF-Token', csrfToken)
          .set('Cookie', [`ww_refresh_token=${refreshToken}`, `ww_csrf_token=${csrfToken}`])
      )
    );

    const successes = results.filter((r) => r.status === 200);
    const reuseRejections = results.filter(
      (r) => r.status === 401 && r.body.error?.code === 'TOKEN_REUSE_DETECTED'
    );

    expect(successes.length).toBeLessThanOrEqual(1);
    expect(reuseRejections.length).toBeGreaterThanOrEqual(3);

    // Every session in the family must now be revoked cleanly
    const sessions = await RefreshSession.find({ userId: account.user.id }).lean();
    expect(sessions.every((s) => Boolean(s.revokedAt))).toBe(true);
    expect(sessions.some((s) => s.revokedReason === REVOCATION_REASONS.REUSE_DETECTED)).toBe(true);

    // Replaying even the winner token (if one was returned) must fail
    if (successes.length === 1) {
      const winnerCookies = extractCookies(successes[0]).map;
      const postReplay = await request(app)
        .post('/api/v1/auth/refresh')
        .set('Origin', 'http://localhost:5173')
        .set('X-CSRF-Token', winnerCookies.ww_csrf_token)
        .set('Cookie', [
          `ww_refresh_token=${winnerCookies.ww_refresh_token}`,
          `ww_csrf_token=${winnerCookies.ww_csrf_token}`,
        ]);
      expect(postReplay.status).toBe(401);
    }
  });

  it('consumes OTP verification and password-reset tokens atomically without concurrent double-use', async () => {
    await request(app)
      .post('/api/v1/auth/register')
      .send({ name: 'OTP User', email: 'otp-race@example.com', password: 'WanderWise123' })
      .expect(201);

    const code = getMockEmailOutbox()[0].meta.code;
    const otpResponses = await Promise.all(
      Array.from({ length: 4 }, () =>
        request(app)
          .post('/api/v1/auth/verify-email')
          .send({ email: 'otp-race@example.com', code })
      )
    );

    expect(otpResponses.filter((r) => r.status === 200)).toHaveLength(1);
    expect(otpResponses.filter((r) => r.status === 400)).toHaveLength(3);
    expect(
      getMockEmailOutbox().filter((m) => m.to === 'otp-race@example.com' && m.meta?.type === 'welcome')
    ).toHaveLength(1);

    // Concurrent invalid OTP guesses respect maxAttempts (5) atomically
    await request(app)
      .post('/api/v1/auth/register')
      .send({ name: 'OTP Limit', email: 'otp-limit@example.com', password: 'WanderWise123' })
      .expect(201);
    const limitUser = await User.findOne({ normalizedEmail: 'otp-limit@example.com' });
    const guessResponses = await Promise.all(
      Array.from({ length: 7 }, () =>
        request(app)
          .post('/api/v1/auth/verify-email')
          .send({ email: 'otp-limit@example.com', code: '000000' })
      )
    );
    const challengeAfter = await EmailVerificationChallenge.findOne({ userId: limitUser._id });
    expect(challengeAfter.attempts).toBe(5);
    expect(challengeAfter.invalidatedAt).toBeTruthy();
    expect(
      guessResponses.some((r) => r.status === 429 && r.body.error?.code === 'VERIFICATION_ATTEMPTS_EXCEEDED')
    ).toBe(true);

    // Concurrent password reset token consumption -> strictly one success + session revocation
    await request(app)
      .post('/api/v1/auth/forgot-password')
      .send({ email: 'otp-race@example.com' })
      .expect(200);
    const resetToken = [...getMockEmailOutbox()]
      .reverse()
      .find((m) => m.meta?.type === 'password_reset')?.meta?.resetToken;

    const resetResponses = await Promise.all(
      Array.from({ length: 4 }, (_, i) =>
        request(app)
          .post('/api/v1/auth/reset-password')
          .send({ token: resetToken, newPassword: `NewStrongPass${i}12` })
      )
    );
    expect(resetResponses.filter((r) => r.status === 200)).toHaveLength(1);
    expect(resetResponses.filter((r) => r.status === 400 && r.body.error?.code === 'RESET_TOKEN_USED')).toHaveLength(3);

    // Expired reset token returns RESET_TOKEN_EXPIRED cleanly
    await request(app)
      .post('/api/v1/auth/forgot-password')
      .send({ email: 'otp-race@example.com' })
      .expect(200);
    const expiredToken = [...getMockEmailOutbox()]
      .reverse()
      .find((m) => m.meta?.type === 'password_reset')?.meta?.resetToken;
    await PasswordResetToken.updateMany({}, { $set: { expiresAt: new Date(Date.now() - 5000) } });

    const expiredRes = await request(app)
      .post('/api/v1/auth/reset-password')
      .send({ token: expiredToken, newPassword: 'AnotherStrongPass12' });
    expect(expiredRes.status).toBe(400);
    expect(expiredRes.body.error.code).toBe('RESET_TOKEN_EXPIRED');
  });

  it('enforces atomic mutually-exclusive AIActionProposal transitions, canonical hash binding, and clean FAILED state', async () => {
    const account = await registerAndVerifyUser({ email: 'ai-race@example.com' });
    const trip = await Trip.create({
      tripCode: 'TRP-SECAI1',
      ownerId: account.user.id,
      title: 'Kyoto Concurrency Trip',
      startDate: new Date('2027-05-01'),
      endDate: new Date('2027-05-03'),
      members: [{ userId: account.user.id, role: TRIP_MEMBER_ROLES.OWNER }],
    });
    const day = await ItineraryDay.create({
      tripId: trip._id,
      dayNumber: 1,
      date: new Date('2027-05-01'),
    });
    const actA = await ItineraryActivity.create({
      tripId: trip._id,
      dayId: day._id,
      createdBy: account.user.id,
      title: 'Stop A',
      order: 0,
      coordinates: { lat: 35.01, lng: 135.76 },
    });
    const actB = await ItineraryActivity.create({
      tripId: trip._id,
      dayId: day._id,
      createdBy: account.user.id,
      title: 'Stop B',
      order: 1,
      coordinates: { lat: 35.03, lng: 135.72 },
    });

    const conv = await AIConversation.create({
      userId: account.user.id,
      title: 'AI Proposal Race Test',
      tripId: trip._id,
    });

    // 1. Redacted payload persistence produces matching canonical hash & confirms cleanly
    const addRes = await executeRegisteredToolCall({
      toolName: 'addItineraryActivity',
      rawArguments: {
        tripId: String(trip._id),
        dayId: String(day._id),
        title: 'Visit Museum with Bearer topsecret123',
        notes: 'Contains sk-1234567890abcdefghij test string',
      },
      user: { id: account.user.id, role: USER_ROLES.CUSTOMER },
      conversationId: conv._id,
      requestId: 'req-hash-1',
    });
    expect(addRes.ok).toBe(true);
    const redactedProposal = await AIActionProposal.findById(addRes.actionProposal.id);
    expect(redactedProposal.arguments.title).toContain('Bearer [REDACTED]');
    expect(redactedProposal.arguments.notes).toContain('[REDACTED_KEY]');
    expect(
      computeActionPayloadHash({
        userId: redactedProposal.userId,
        toolName: redactedProposal.toolName,
        argumentsObj: redactedProposal.arguments,
      })
    ).toBe(redactedProposal.payloadHash);

    // Concurrent confirmations -> strictly 1 succeeds, duplicates return 409
    const concurrentConfirms = await Promise.all(
      Array.from({ length: 4 }, () =>
        request(app)
          .post(`/api/v1/ai/actions/${addRes.actionProposal.id}/confirm`)
          .set('Authorization', `Bearer ${account.accessToken}`)
      )
    );
    expect(concurrentConfirms.filter((r) => r.status === 200)).toHaveLength(1);
    expect(
      concurrentConfirms.filter((r) => r.status === 409 && r.body.error?.code === 'AI_ACTION_ALREADY_RESOLVED')
    ).toHaveLength(3);
    expect(await ItineraryActivity.countDocuments({ tripId: trip._id, title: /Visit Museum/ })).toBe(1);

    // 2. Simultaneous confirm + reject -> strictly mutually exclusive
    const optRes = await executeRegisteredToolCall({
      toolName: 'applyItineraryOptimization',
      rawArguments: {
        tripId: String(trip._id),
        dayId: String(day._id),
        orderedActivityIds: [String(actB._id), String(actA._id)],
      },
      user: { id: account.user.id, role: USER_ROLES.CUSTOMER },
      conversationId: conv._id,
      requestId: 'req-race-2',
    });
    expect(optRes.ok).toBe(true);
    const [raceConfirm, raceReject] = await Promise.all([
      confirmActionProposal({
        actionId: optRes.actionProposal.id,
        user: { id: account.user.id, role: USER_ROLES.CUSTOMER },
        requestId: 'req-c',
      }).catch((e) => ({ err: e })),
      rejectActionProposal({
        actionId: optRes.actionProposal.id,
        user: { id: account.user.id, role: USER_ROLES.CUSTOMER },
      }).catch((e) => ({ err: e })),
    ]);

    const outcomes = [raceConfirm, raceReject];
    expect(outcomes.filter((o) => !o.err)).toHaveLength(1);
    expect(outcomes.filter((o) => o.err?.statusCode === 409 && o.err?.code === 'AI_ACTION_ALREADY_RESOLVED')).toHaveLength(1);

    // 3. Tool execution failure with long (>500 chars) message sets status FAILED cleanly instead of sticking at CONFIRMED
    const failProposalRes = await executeRegisteredToolCall({
      toolName: 'applyItineraryOptimization',
      rawArguments: {
        tripId: String(trip._id),
        dayId: String(day._id),
        orderedActivityIds: [String(actA._id), String(actB._id)],
      },
      user: { id: account.user.id, role: USER_ROLES.CUSTOMER },
      conversationId: conv._id,
      requestId: 'req-fail-3',
    });
    expect(failProposalRes.ok).toBe(true);
    const optTool = getRegisteredTool('applyItineraryOptimization');
    const execSpy = vi
      .spyOn(optTool, 'execute')
      .mockRejectedValueOnce(new Error('X'.repeat(700)));

    await expect(
      confirmActionProposal({
        actionId: failProposalRes.actionProposal.id,
        user: { id: account.user.id, role: USER_ROLES.CUSTOMER },
        requestId: 'req-fail-exec',
      })
    ).rejects.toThrow('X'.repeat(700));
    execSpy.mockRestore();

    const failedProposal = await AIActionProposal.findById(failProposalRes.actionProposal.id);
    expect(failedProposal.status).toBe(AI_ACTION_STATUSES.FAILED);
    expect(failedProposal.errorMessage).toHaveLength(500);
    const failedExecLog = await AIToolExecution.findOne({
      conversationId: conv._id,
      status: 'FAILED',
      errorCode: 'TOOL_EXECUTION_FAILED',
    });
    expect(failedExecLog).toBeTruthy();
  });

  it('rejects spoofed MIME types and invalid magic-byte signatures on seller KYC uploads while accepting valid formats', async () => {
    const seller = await registerAndVerifyUser({
      email: 'kyc-seller@example.com',
      role: 'SELLER',
    });

    // Valid PDF, JPEG, PNG, WebP must succeed
    const validPdf = await request(app)
      .post('/api/v1/seller/verification-documents')
      .set('Authorization', `Bearer ${seller.accessToken}`)
      .field('documentType', 'BUSINESS_REGISTRATION')
      .attach('document', Buffer.from('%PDF-1.7\n%valid'), {
        filename: 'license.pdf',
        contentType: 'application/pdf',
      });
    expect(validPdf.status).toBe(201);

    const validJpeg = await request(app)
      .post('/api/v1/seller/verification-documents')
      .set('Authorization', `Bearer ${seller.accessToken}`)
      .field('documentType', 'IDENTITY_AUTHORIZATION')
      .attach('document', Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10]), {
        filename: 'id.jpg',
        contentType: 'image/jpeg',
      });
    expect(validJpeg.status).toBe(201);

    const validPng = await request(app)
      .post('/api/v1/seller/verification-documents')
      .set('Authorization', `Bearer ${seller.accessToken}`)
      .field('documentType', 'TAX_CERTIFICATE')
      .attach('document', Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00]), {
        filename: 'tax.png',
        contentType: 'image/png',
      });
    expect(validPng.status).toBe(201);

    const webpBuf = Buffer.concat([Buffer.from('RIFF'), Buffer.from([0, 0, 0, 0]), Buffer.from('WEBP')]);
    const validWebp = await request(app)
      .post('/api/v1/seller/verification-documents')
      .set('Authorization', `Bearer ${seller.accessToken}`)
      .field('documentType', 'INSURANCE_PROOF')
      .attach('document', webpBuf, {
        filename: 'permit.webp',
        contentType: 'image/webp',
      });
    expect(validWebp.status).toBe(201);

    // Spoofed HTML/EXE claiming application/pdf -> 400 INVALID_FILE_CONTENT
    const spoofedPdf = await request(app)
      .post('/api/v1/seller/verification-documents')
      .set('Authorization', `Bearer ${seller.accessToken}`)
      .field('documentType', 'TOURISM_LICENSE')
      .attach('document', Buffer.from('MZ<html><script>alert(1)</script></html>'), {
        filename: 'evil.pdf',
        contentType: 'application/pdf',
      });
    expect(spoofedPdf.status).toBe(400);
    expect(spoofedPdf.body.error.code).toBe('INVALID_FILE_CONTENT');

    // PNG bytes lying as application/pdf -> 400 INVALID_FILE_CONTENT
    const mismatchedPdf = await request(app)
      .post('/api/v1/seller/verification-documents')
      .set('Authorization', `Bearer ${seller.accessToken}`)
      .field('documentType', 'TOURISM_LICENSE')
      .attach('document', Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), {
        filename: 'actually-png.pdf',
        contentType: 'application/pdf',
      });
    expect(mismatchedPdf.status).toBe(400);
    expect(mismatchedPdf.body.error.code).toBe('INVALID_FILE_CONTENT');

    // Spoofed text claiming image/jpeg -> 400 INVALID_FILE_CONTENT
    const spoofedJpeg = await request(app)
      .post('/api/v1/seller/verification-documents')
      .set('Authorization', `Bearer ${seller.accessToken}`)
      .field('documentType', 'IDENTITY_AUTHORIZATION')
      .attach('document', Buffer.from('Not a JPEG at all'), {
        filename: 'fake.jpg',
        contentType: 'image/jpeg',
      });
    expect(spoofedJpeg.status).toBe(400);
    expect(spoofedJpeg.body.error.code).toBe('INVALID_FILE_CONTENT');

    // Unsupported MIME type -> 400 INVALID_FILE_TYPE
    const unsupportedMime = await request(app)
      .post('/api/v1/seller/verification-documents')
      .set('Authorization', `Bearer ${seller.accessToken}`)
      .field('documentType', 'INSURANCE_PROOF')
      .attach('document', Buffer.from('<svg></svg>'), {
        filename: 'vector.svg',
        contentType: 'image/svg+xml',
      });
    expect(unsupportedMime.status).toBe(400);
    expect(unsupportedMime.body.error.code).toBe('INVALID_FILE_TYPE');
  });

  it('neutralizes formula injection across user-controlled Expense CSV export fields', async () => {
    const owner = await registerAndVerifyUser({
      name: '=HYPERLINK("https://evil.example","PayMe")',
      email: 'csv-owner@example.com',
    });

    const trip = await Trip.create({
      tripCode: 'TRP-CSV01',
      ownerId: owner.user.id,
      title: 'CSV Safety Trip',
      startDate: new Date('2027-07-01'),
      endDate: new Date('2027-07-03'),
      members: [{ userId: owner.user.id, role: TRIP_MEMBER_ROLES.OWNER }],
    });

    const maliciousTitles = [
      '=SUM(A1:A2)',
      "+cmd|'/C calc'!A0",
      '-2+3',
      '@SUM(1+1)',
      'Shinkansen "Green Car" Ticket',
    ];

    for (const title of maliciousTitles) {
      await request(app)
        .post(`/api/v1/trips/${trip._id}/expenses`)
        .set('Authorization', `Bearer ${owner.accessToken}`)
        .send({
          title,
          amount: 45.5,
          currency: 'USD',
          paidBy: owner.user.id,
          splitType: 'EQUAL',
          participants: [{ userId: owner.user.id }],
        })
        .expect(201);
    }

    // Also verify raw DB records with untrimmed tab and carriage-return prefixes are neutralized in CSV export
    await Expense.collection.insertOne({
      tripId: trip._id,
      createdBy: owner.user.id,
      paidBy: owner.user.id,
      title: '\t=1+1',
      category: 'OTHER',
      amountMinor: 1000,
      currency: 'USD',
      splitType: 'EQUAL',
      paymentMethod: 'CARD',
      status: 'ACTIVE',
      expenseDate: new Date('2027-07-02'),
      participants: [{ userId: owner.user.id, shareMinor: 1000 }],
    });
    await Expense.collection.insertOne({
      tripId: trip._id,
      createdBy: owner.user.id,
      paidBy: owner.user.id,
      title: '\r=1+1',
      category: 'OTHER',
      amountMinor: 1000,
      currency: 'USD',
      splitType: 'EQUAL',
      paymentMethod: 'CARD',
      status: 'ACTIVE',
      expenseDate: new Date('2027-07-02'),
      participants: [{ userId: owner.user.id, shareMinor: 1000 }],
    });

    const csvRes = await request(app)
      .get(`/api/v1/trips/${trip._id}/expenses/export`)
      .set('Authorization', `Bearer ${owner.accessToken}`);
    expect(csvRes.status).toBe(200);

    expect(csvRes.text).toContain(`"'=SUM(A1:A2)"`);
    expect(csvRes.text).toContain(`"'+cmd|'/C calc'!A0"`);
    expect(csvRes.text).toContain(`"'-2+3"`);
    expect(csvRes.text).toContain(`"'@SUM(1+1)"`);
    expect(csvRes.text).toContain(`"'\t=1+1"`);
    expect(csvRes.text).toContain(`"'\r=1+1"`);
    expect(csvRes.text).toContain(`"'=HYPERLINK(""https://evil.example"",""PayMe"")"`);
    expect(csvRes.text).toContain('"Shinkansen ""Green Car"" Ticket"');
    expect(csvRes.text).toContain('"45.5"');
  });
});
