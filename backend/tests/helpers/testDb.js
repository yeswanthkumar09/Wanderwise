import fs from 'node:fs';
import mongoose from 'mongoose';
import { MongoMemoryReplSet, MongoMemoryServer } from 'mongodb-memory-server';
import { resetEnvCache } from '../../src/config/env.js';
import { connectDatabase, disconnectDatabase } from '../../src/database/connection.js';
import { clearMockEmailOutbox } from '../../src/services/email.service.js';

const LOCAL_MONGOD = 'C:\\Program Files\\MongoDB\\Server\\8.2\\bin\\mongod.exe';

let mongoServer = null;
let mongoReplSet = null;

export function applyTestEnv(uri) {
  process.env.NODE_ENV = 'test';
  process.env.PORT = '5001';
  process.env.MONGODB_URI = uri;
  process.env.FRONTEND_URL = 'http://localhost:5173';
  process.env.JWT_ACCESS_SECRET = 'test_access_secret_key_minimum_32_characters_long';
  process.env.JWT_REFRESH_SECRET = 'test_refresh_secret_key_minimum_32_characters_long';
  process.env.ACCESS_TOKEN_EXPIRY = '15m';
  process.env.REFRESH_TOKEN_EXPIRY = '7d';
  process.env.JWT_ISSUER = 'wanderwise-api';
  process.env.JWT_AUDIENCE = 'wanderwise-client';
  process.env.EMAIL_TRANSPORT_MODE = 'mock';
  process.env.EMAIL_FROM = 'Wanderwise <no-reply@wanderwise.app>';
  process.env.LOG_LEVEL = 'silent';
  resetEnvCache();
}

export async function startTestDatabase() {
  if (process.env.MONGODB_TEST_URI) {
    applyTestEnv(process.env.MONGODB_TEST_URI);
    await connectDatabase(process.env.MONGODB_TEST_URI);
    return process.env.MONGODB_TEST_URI;
  }

  const systemBinary = fs.existsSync(LOCAL_MONGOD) ? LOCAL_MONGOD : undefined;
  mongoServer = await MongoMemoryServer.create({
    binary: systemBinary ? { systemBinary } : undefined,
  });
  const uri = mongoServer.getUri('wanderwise_test');
  applyTestEnv(uri);
  await connectDatabase(uri);
  return uri;
}

export async function startReplicaTestDatabase() {
  if (process.env.MONGODB_REPLSET_TEST_URI) {
    applyTestEnv(process.env.MONGODB_REPLSET_TEST_URI);
    await connectDatabase(process.env.MONGODB_REPLSET_TEST_URI, {
      requireTransactions: true,
    });
    return process.env.MONGODB_REPLSET_TEST_URI;
  }

  const systemBinary = fs.existsSync(LOCAL_MONGOD) ? LOCAL_MONGOD : undefined;
  mongoReplSet = await MongoMemoryReplSet.create({
    binary: systemBinary ? { systemBinary } : undefined,
    replSet: {
      count: 1,
      name: 'rs0',
      storageEngine: 'wiredTiger',
    },
  });
  const uri = mongoReplSet.getUri('wanderwise_test');
  applyTestEnv(uri);
  await connectDatabase(uri, { requireTransactions: true });
  return uri;
}

export async function clearTestDatabase() {
  clearMockEmailOutbox();
  if (mongoose.connection.readyState !== 1) return;
  const collections = await mongoose.connection.db.collections();
  await Promise.all(collections.map((collection) => collection.deleteMany({})));
}

export async function stopTestDatabase() {
  await disconnectDatabase();
  if (mongoServer) {
    await mongoServer.stop();
    mongoServer = null;
  }
  if (mongoReplSet) {
    await mongoReplSet.stop();
    mongoReplSet = null;
  }
}

export function extractCookies(res) {
  const raw = res.headers['set-cookie'] || [];
  const map = {};
  for (const header of raw) {
    const [pair] = header.split(';');
    const idx = pair.indexOf('=');
    if (idx > 0) {
      map[pair.slice(0, idx)] = decodeURIComponent(pair.slice(idx + 1));
    }
  }
  return { raw, map };
}
