import mongoose from 'mongoose';
import { AppError } from '../utils/AppError.js';
import { logger } from '../utils/logger.js';

const READY_STATE_LABELS = {
  0: 'disconnected',
  1: 'connected',
  2: 'connecting',
  3: 'disconnecting',
};

const DISCONNECTED_TOPOLOGY = Object.freeze({
  topologyMode: 'disconnected',
  replicaSet: null,
  supportsTransactions: false,
  isWritablePrimary: false,
});

let cachedTopology = { ...DISCONNECTED_TOPOLOGY };

function resolveRequireTransactionsFlag(overrideValue) {
  if (overrideValue !== undefined) {
    return Boolean(overrideValue);
  }
  if (process.env.MONGO_REQUIRE_TRANSACTIONS !== undefined) {
    return process.env.MONGO_REQUIRE_TRANSACTIONS === 'true';
  }
  return process.env.NODE_ENV === 'production';
}

/**
 * Probes MongoDB topology cleanly via admin hello command without exposing credentials.
 */
export async function detectDatabaseTopology() {
  if (mongoose.connection.readyState !== 1 || !mongoose.connection.db) {
    cachedTopology = { ...DISCONNECTED_TOPOLOGY };
    return { ...cachedTopology };
  }

  try {
    const hello = await mongoose.connection.db.admin().command({ hello: 1 });
    const isReplicaSet = Boolean(hello.setName);
    const isSharded = hello.msg === 'isdbgrid';
    const supportsTransactions = isReplicaSet || isSharded;

    cachedTopology = {
      topologyMode: isSharded ? 'sharded' : isReplicaSet ? 'replicaSet' : 'standalone',
      replicaSet: hello.setName || null,
      supportsTransactions,
      isWritablePrimary: Boolean(hello.isWritablePrimary),
    };
  } catch (error) {
    logger.warn(
      { errName: error.name, errMessage: error.message },
      'Failed to probe MongoDB topology'
    );
    cachedTopology = {
      topologyMode: 'unknown',
      replicaSet: null,
      supportsTransactions: false,
      isWritablePrimary: false,
    };
  }

  return { ...cachedTopology };
}

export function getDatabaseTopology() {
  return { ...cachedTopology };
}

/**
 * Ensures the active MongoDB deployment supports multi-document ACID transactions.
 */
export async function assertTransactionSupport(context = 'Transactional database operations') {
  if (mongoose.connection.readyState !== 1) {
    throw new AppError(
      503,
      'DATABASE_UNAVAILABLE',
      `${context} cannot run because MongoDB is not connected.`
    );
  }

  const topology = await detectDatabaseTopology();
  if (!topology.supportsTransactions) {
    throw new AppError(
      503,
      'TRANSACTION_SUPPORT_REQUIRED',
      `${context} require a MongoDB Replica Set (e.g. rs0) or sharded cluster; detected standalone topology.`
    );
  }
  return topology;
}

/**
 * Connects Mongoose to MongoDB with startup verification, topology detection, and sanitized logging.
 */
export async function connectDatabase(mongodbUri, options = {}) {
  if (!mongodbUri) {
    throw new Error('MongoDB connection URI is required');
  }

  mongoose.set('strictQuery', true);

  try {
    const conn = await mongoose.connect(mongodbUri, {
      serverSelectionTimeoutMS: options.serverSelectionTimeoutMS ?? 5000,
      autoIndex: options.autoIndex ?? process.env.NODE_ENV !== 'production',
    });

    // Verify startup connectivity explicitly with ping and inspect replica-set topology
    await conn.connection.db.admin().command({ ping: 1 });
    const topology = await detectDatabaseTopology();
    const requireTransactions = resolveRequireTransactionsFlag(options.requireTransactions);

    if (requireTransactions && !topology.supportsTransactions) {
      await disconnectDatabase();
      throw new AppError(
        503,
        'TRANSACTION_SUPPORT_REQUIRED',
        'MongoDB Replica Set (e.g. rs0) or sharded cluster is required when MONGO_REQUIRE_TRANSACTIONS=true; standalone deployment detected.'
      );
    }

    logger.info(
      {
        dbName: conn.connection.name,
        host: conn.connection.host,
        topologyMode: topology.topologyMode,
        replicaSet: topology.replicaSet,
        supportsTransactions: topology.supportsTransactions,
      },
      'MongoDB connected successfully'
    );
    return conn;
  } catch (error) {
    logger.error(
      { errName: error.name, errMessage: error.message },
      'MongoDB connection failed'
    );
    throw error;
  }
}

export async function disconnectDatabase() {
  if (mongoose.connection.readyState === 0) {
    cachedTopology = { ...DISCONNECTED_TOPOLOGY };
    return;
  }
  await mongoose.disconnect();
  cachedTopology = { ...DISCONNECTED_TOPOLOGY };
  logger.info('MongoDB connection closed gracefully');
}

export function getDatabaseStatus() {
  const state = mongoose.connection.readyState;
  const topology = state === 1 ? cachedTopology : DISCONNECTED_TOPOLOGY;
  return {
    readyState: state,
    status: READY_STATE_LABELS[state] || 'unknown',
    connected: state === 1,
    topologyMode: topology.topologyMode,
    replicaSet: topology.replicaSet,
    supportsTransactions: topology.supportsTransactions,
  };
}

/**
 * Strictly executes work inside a MongoDB ACID transaction and fails loudly if unsupported.
 * Never falls back silently to non-transactional execution.
 */
export async function runRequiredTransaction(work) {
  await assertTransactionSupport('Transactional database operations');

  const session = await mongoose.startSession();
  try {
    let result;
    await session.withTransaction(async () => {
      result = await work(session);
    });
    return result;
  } finally {
    await session.endSession();
  }
}

/**
 * Executes work inside a MongoDB ACID transaction when connected to a replica set/mongos,
 * or executes sequentially on standalone MongoDB instances (preserved for legacy Phase 2-8 paths).
 */
export async function runWithOptionalTransaction(work) {
  const topology = await detectDatabaseTopology();

  if (!topology.supportsTransactions) {
    return work(null);
  }

  const session = await mongoose.startSession();
  try {
    let result;
    await session.withTransaction(async () => {
      result = await work(session);
    });
    return result;
  } finally {
    await session.endSession();
  }
}
