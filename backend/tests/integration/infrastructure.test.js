import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../../src/app.js';
import { connectDatabase, disconnectDatabase } from '../../src/database/connection.js';
import { AppError } from '../../src/utils/AppError.js';
import { startTestDatabase, stopTestDatabase } from '../helpers/testDb.js';

describe('Backend Infrastructure, Health, CORS & Error Handling', () => {
  let app;

  beforeAll(async () => {
    await startTestDatabase();
    app = createApp({
      registerTestRoutes(expressApp) {
        expressApp.get('/api/v1/test-error', () => {
          throw new Error('Simulated unexpected internal failure');
        });
        expressApp.get('/api/v1/test-operational-error', () => {
          throw new AppError(422, 'UNPROCESSABLE', 'Invalid business state');
        });
      },
    });
  });

  afterAll(async () => {
    await stopTestDatabase();
  });

  it('reports liveness and database readiness on health endpoints without exposing secrets', async () => {
    const liveRes = await request(app).get('/api/v1/health/live');
    expect(liveRes.status).toBe(200);
    expect(liveRes.body.data.status).toBe('alive');

    const readyRes = await request(app).get('/api/v1/health');
    expect(readyRes.status).toBe(200);
    expect(readyRes.body.success).toBe(true);
    expect(readyRes.body.data.ready).toBe(true);
    expect(readyRes.body.data.database.connected).toBe(true);
    expect(JSON.stringify(readyRes.body)).not.toContain('mongodb://');
  });

  it('handles unknown routes and global errors safely without leaking stack traces in production', async () => {
    const notFound = await request(app).get('/api/v1/does-not-exist');
    expect(notFound.status).toBe(404);
    expect(notFound.body.success).toBe(false);
    expect(notFound.body.error.code).toBe('ROUTE_NOT_FOUND');

    const prevEnv = process.env.NODE_ENV;
    process.env.NODE_ENV = 'production';
    const serverErr = await request(app).get('/api/v1/test-error');
    process.env.NODE_ENV = prevEnv;

    expect(serverErr.status).toBe(500);
    expect(serverErr.body.success).toBe(false);
    expect(serverErr.body.error.code).toBe('INTERNAL_SERVER_ERROR');
    expect(serverErr.body.error.debugStack).toBeUndefined();

    const opErr = await request(app).get('/api/v1/test-operational-error');
    expect(opErr.status).toBe(422);
    expect(opErr.body.error.code).toBe('UNPROCESSABLE');
  });

  it('enforces strict CORS origins and allows configured frontend origin with credentials', async () => {
    const allowed = await request(app)
      .get('/api/v1/health/live')
      .set('Origin', 'http://localhost:5173');
    expect(allowed.status).toBe(200);
    expect(allowed.headers['access-control-allow-origin']).toBe('http://localhost:5173');
    expect(allowed.headers['access-control-allow-credentials']).toBe('true');

    const blocked = await request(app)
      .get('/api/v1/health/live')
      .set('Origin', 'https://malicious.example.com');
    expect(blocked.status).toBe(403);
    expect(blocked.body.error.code).toBe('CORS_ORIGIN_FORBIDDEN');
  });

  it('exposes OpenAPI JSON spec and fails cleanly on invalid MongoDB connection', async () => {
    const specRes = await request(app).get('/api/docs.json');
    expect(specRes.status).toBe(200);
    expect(specRes.body.openapi).toBe('3.0.3');
    expect(specRes.body.paths['/auth/login']).toBeDefined();

    await disconnectDatabase();
    const downHealth = await request(app).get('/api/v1/health');
    expect(downHealth.status).toBe(503);
    expect(downHealth.body.data.ready).toBe(false);

    await expect(
      connectDatabase('mongodb://127.0.0.1:29999/unreachable', {
        serverSelectionTimeoutMS: 300,
      })
    ).rejects.toThrow();
  });
});
