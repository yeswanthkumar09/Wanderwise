import { afterEach, describe, expect, it } from 'vitest';
import {
  clearMockEmailOutbox,
  getMockEmailOutbox,
  sendPasswordResetEmail,
  sendVerificationEmail,
  sendWelcomeEmail,
  setEmailTransportForTesting,
} from '../../src/services/email.service.js';
import { applyTestEnv } from '../helpers/testDb.js';

describe('Email Service Abstraction', () => {
  afterEach(() => {
    setEmailTransportForTesting(null);
    clearMockEmailOutbox();
  });

  it('records branded verification, welcome, and reset emails in test/mock transport without secrets', async () => {
    applyTestEnv('mongodb://127.0.0.1:27017/unused');

    const vRes = await sendVerificationEmail({
      to: 'traveler@example.com',
      name: 'Aria',
      code: '482910',
    });
    const wRes = await sendWelcomeEmail({
      to: 'traveler@example.com',
      name: 'Aria',
      role: 'CUSTOMER',
    });
    const rRes = await sendPasswordResetEmail({
      to: 'traveler@example.com',
      name: 'Aria',
      resetToken: 'reset_tok_example',
    });

    expect(vRes.delivered).toBe(true);
    expect(wRes.delivered).toBe(true);
    expect(rRes.delivered).toBe(true);

    const outbox = getMockEmailOutbox();
    expect(outbox).toHaveLength(3);
    expect(outbox[0].subject).toMatch(/Verify your Wanderwise/i);
    expect(outbox[0].html).toContain('482910');
    expect(outbox[2].text).toContain('reset-password?token=reset_tok_example');
  });

  it('handles email provider failures gracefully without throwing', async () => {
    applyTestEnv('mongodb://127.0.0.1:27017/unused');
    setEmailTransportForTesting({
      sendMail: async () => {
        throw new Error('SMTP relay temporarily unreachable');
      },
    });

    const result = await sendVerificationEmail({
      to: 'traveler@example.com',
      name: 'Aria',
      code: '123456',
    });

    expect(result.delivered).toBe(false);
    expect(result.error).toContain('SMTP relay temporarily unreachable');
  });
});
