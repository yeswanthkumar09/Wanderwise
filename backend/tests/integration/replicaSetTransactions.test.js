import mongoose from 'mongoose';
import request from 'supertest';
import { afterAll, describe, expect, it, vi } from 'vitest';
import { createApp } from '../../src/app.js';
import { resetEnvCache } from '../../src/config/env.js';
import {
  assertTransactionSupport,
  connectDatabase,
  detectDatabaseTopology,
  disconnectDatabase,
  runRequiredTransaction,
} from '../../src/database/connection.js';
import {
  clearTestDatabase,
  startReplicaTestDatabase,
  startTestDatabase,
  stopTestDatabase,
} from '../helpers/testDb.js';

const txCheckSchema = new mongoose.Schema(
  {
    code: { type: String, required: true },
    count: { type: Number, required: true, default: 1 },
  },
  { timestamps: true, optimisticConcurrency: true }
);
const GateATxCheck =
  mongoose.models.GateATxCheck || mongoose.model('GateATxCheck', txCheckSchema);

describe('MongoDB Replica Set Topology, Strict Transactions & VersionError 409 Handling', () => {
  afterAll(async () => {
    delete process.env.MONGO_REQUIRE_TRANSACTIONS;
    resetEnvCache();
    await stopTestDatabase();
  });

  it('commits and rolls back atomically on rs0 replica set, exposes health flags, and maps VersionError to HTTP 409', async () => {
    await startReplicaTestDatabase();
    await clearTestDatabase();

    const topology = await detectDatabaseTopology();
    expect(topology.topologyMode).toBe('replicaSet');
    expect(topology.replicaSet).toBe('rs0');
    expect(topology.supportsTransactions).toBe(true);
    expect(topology.isWritablePrimary).toBe(true);

    const app = createApp({
      registerTestRoutes(expressApp) {
        expressApp.post('/api/v1/gate-a/version-conflict', async (_req, res, next) => {
          try {
            const doc = await GateATxCheck.create({ code: 'CONC-1', count: 1 });
            const staleCopy = await GateATxCheck.findById(doc._id);
            const freshCopy = await GateATxCheck.findById(doc._id);

            freshCopy.count = 2;
            await freshCopy.save();

            staleCopy.count = 3;
            await staleCopy.save();
            res.status(200).json({ success: true });
          } catch (error) {
            next(error);
          }
        });
      },
    });

    const healthRes = await request(app).get('/api/v1/health');
    expect(healthRes.status).toBe(200);
    expect(healthRes.body.data.ready).toBe(true);
    expect(healthRes.body.data.database.topologyMode).toBe('replicaSet');
    expect(healthRes.body.data.database.replicaSet).toBe('rs0');
    expect(healthRes.body.data.database.supportsTransactions).toBe(true);
    expect(healthRes.body.data.database.transactionReady).toBe(true);

    // 1. Transaction Commit
    const committed = await runRequiredTransaction(async (session) => {
      await GateATxCheck.create([{ code: 'TX-COMMIT-1', count: 10 }], { session });
      await GateATxCheck.create([{ code: 'TX-COMMIT-2', count: 20 }], { session });
      return 'ok';
    });
    expect(committed).toBe('ok');
    expect(await GateATxCheck.countDocuments({ code: /^TX-COMMIT-/ })).toBe(2);

    // 2. Transaction Rollback on error
    await expect(
      runRequiredTransaction(async (session) => {
        await GateATxCheck.create([{ code: 'TX-ROLLBACK-1', count: 99 }], { session });
        throw new Error('Simulated mid-transaction failure');
      })
    ).rejects.toThrow('Simulated mid-transaction failure');
    expect(await GateATxCheck.countDocuments({ code: 'TX-ROLLBACK-1' })).toBe(0);

    // 3. Mongoose VersionError normalized to HTTP 409 CONCURRENT_MODIFICATION
    const conflictRes = await request(app).post('/api/v1/gate-a/version-conflict').send({});
    expect(conflictRes.status).toBe(409);
    expect(conflictRes.body.success).toBe(false);
    expect(conflictRes.body.error.code).toBe('CONCURRENT_MODIFICATION');

    await stopTestDatabase();
  });

  it('rejects runRequiredTransaction and strict startup when connected to standalone MongoDB', async () => {
    const standaloneUri = await startTestDatabase();

    const topology = await detectDatabaseTopology();
    expect(topology.topologyMode).toBe('standalone');
    expect(topology.replicaSet).toBeNull();
    expect(topology.supportsTransactions).toBe(false);

    // Health exposes standalone state cleanly
    process.env.MONGO_REQUIRE_TRANSACTIONS = 'false';
    resetEnvCache();
    const relaxedApp = createApp();
    const relaxedHealth = await request(relaxedApp).get('/api/v1/health');
    expect(relaxedHealth.status).toBe(200);
    expect(relaxedHealth.body.data.database.supportsTransactions).toBe(false);
    expect(relaxedHealth.body.data.database.transactionReady).toBe(false);

    process.env.MONGO_REQUIRE_TRANSACTIONS = 'true';
    resetEnvCache();
    const strictApp = createApp();
    const strictHealth = await request(strictApp).get('/api/v1/health');
    expect(strictHealth.status).toBe(503);
    expect(strictHealth.body.data.ready).toBe(false);
    expect(strictHealth.body.data.database.transactionsRequired).toBe(true);
    expect(strictHealth.body.data.database.transactionReady).toBe(false);

    // runRequiredTransaction never executes callback on standalone
    const callbackSpy = vi.fn(async () => 'should-not-run');
    await expect(runRequiredTransaction(callbackSpy)).rejects.toMatchObject({
      statusCode: 503,
      code: 'TRANSACTION_SUPPORT_REQUIRED',
    });
    expect(callbackSpy).not.toHaveBeenCalled();

    await expect(assertTransactionSupport('Hotel inventory check')).rejects.toMatchObject({
      statusCode: 503,
      code: 'TRANSACTION_SUPPORT_REQUIRED',
    });

    // connectDatabase with requireTransactions: true disconnects and rejects standalone URI
    await disconnectDatabase();
    await expect(
      connectDatabase(standaloneUri, { requireTransactions: true })
    ).rejects.toMatchObject({
      statusCode: 503,
      code: 'TRANSACTION_SUPPORT_REQUIRED',
    });
    expect(mongoose.connection.readyState).toBe(0);

    await stopTestDatabase();
  });
});
