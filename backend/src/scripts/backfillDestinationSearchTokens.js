import { pathToFileURL } from 'node:url';
import { getEnv } from '../config/env.js';
import { connectDatabase, disconnectDatabase } from '../database/connection.js';
import { Destination } from '../modules/destinations/destination.model.js';
import { buildDestinationSearchTokens } from '../modules/destinations/destination.search.js';
import { logger as defaultLogger } from '../utils/logger.js';

const MAX_CONFLICT_RETRIES = 3;
const SOURCE_PROJECTION =
  'name cityLocality stateProvince country categories knownAttractions shortDescription';

export function buildIncompleteSearchTokensFilter() {
  return {
    $or: [
      { searchTokens: { $exists: false } },
      { searchTokens: null },
      { searchTokens: { $size: 0 } },
    ],
  };
}

export async function verifySearchTokenCompleteness() {
  const incompleteCount = await Destination.countDocuments(buildIncompleteSearchTokensFilter());
  const totalCount = await Destination.countDocuments({});
  return {
    complete: incompleteCount === 0,
    totalCount,
    incompleteCount,
  };
}

/**
 * Builds an optimistic concurrency filter over all searchable source fields.
 * Since Destination uses versionKey: false, exact source-field equality guarantees
 * that any concurrent modification causes matchedCount === 0 instead of overwriting newer tokens.
 */
function buildSourceSnapshotFilter(doc) {
  return {
    _id: doc._id,
    name: doc.name ?? null,
    cityLocality: doc.cityLocality ?? '',
    stateProvince: doc.stateProvince ?? '',
    country: doc.country ?? null,
    categories: doc.categories ?? [],
    shortDescription: doc.shortDescription ?? null,
    knownAttractions: doc.knownAttractions ?? [],
  };
}

async function resolveConflictWithRetries(docId, failures, log) {
  for (let attempt = 1; attempt <= MAX_CONFLICT_RETRIES; attempt += 1) {
    const latest = await Destination.findById(docId).select(SOURCE_PROJECTION).lean();
    if (!latest) {
      failures.push({ id: String(docId), error: 'Document no longer exists during backfill retry' });
      return { updated: 0, conflicts: 1 };
    }

    const freshTokens = buildDestinationSearchTokens(latest);
    const res = await Destination.updateOne(
      buildSourceSnapshotFilter(latest),
      { $set: { searchTokens: freshTokens } },
      { __allowControlledSearchTokenWrite: 'BACKFILL' }
    );

    if (res.matchedCount === 1) {
      log.info({ id: String(docId), attempt }, 'Resolved backfill concurrency conflict via fresh re-read');
      return { updated: res.modifiedCount || 1, conflicts: 1 };
    }
  }

  failures.push({
    id: String(docId),
    error: `Persistent optimistic concurrency conflict after ${MAX_CONFLICT_RETRIES} retries`,
  });
  return { updated: 0, conflicts: 1 };
}

async function flushBatch(batch, failures, log, onBeforeWriteBatch) {
  if (batch.length === 0) return { processed: 0, updated: 0, conflicts: 0 };

  if (typeof onBeforeWriteBatch === 'function') {
    await onBeforeWriteBatch(batch);
  }

  const ops = [];
  for (const doc of batch) {
    try {
      const tokens = buildDestinationSearchTokens(doc);
      ops.push({
        docId: doc._id,
        op: {
          updateOne: {
            filter: buildSourceSnapshotFilter(doc),
            update: { $set: { searchTokens: tokens } },
          },
        },
      });
    } catch (err) {
      failures.push({ id: String(doc._id), error: err.message });
    }
  }

  if (ops.length === 0) {
    return { processed: batch.length, updated: 0, conflicts: 0 };
  }

  try {
    const res = await Destination.bulkWrite(
      ops.map((item) => item.op),
      { ordered: false, __allowControlledSearchTokenWrite: 'BACKFILL' }
    );

    // Every document matched its exact snapshot — zero conflicts!
    if (res.matchedCount === ops.length) {
      return {
        processed: batch.length,
        updated: res.modifiedCount + res.upsertedCount,
        conflicts: 0,
      };
    }

    // At least one document changed concurrently; resolve individually with fresh re-reads
    log.warn(
      { expected: ops.length, matched: res.matchedCount },
      'Backfill batch detected concurrent modification; resolving per document'
    );
  } catch (err) {
    log.warn(
      { errMessage: err.message, batchSize: ops.length },
      'Bulk batch failed; retrying per document'
    );
  }

  let updated = 0;
  let conflicts = 0;
  for (const item of ops) {
    try {
      const singleRes = await Destination.updateOne(
        item.op.updateOne.filter,
        item.op.updateOne.update,
        { __allowControlledSearchTokenWrite: 'BACKFILL' }
      );
      if (singleRes.matchedCount === 1) {
        updated += singleRes.modifiedCount || 1;
      } else {
        const resolved = await resolveConflictWithRetries(item.docId, failures, log);
        updated += resolved.updated;
        conflicts += resolved.conflicts;
      }
    } catch (innerErr) {
      failures.push({
        id: String(item.docId),
        error: innerErr.message,
      });
    }
  }

  return { processed: batch.length, updated, conflicts };
}

/**
 * Cursor-based idempotent backfill for Destination.searchTokens with optimistic concurrency safety.
 *
 * Documented migration sequence:
 * 1. Deploy compatible code (DESTINATION_SEARCH_FALLBACK_ENABLED=true).
 * 2. Run: node backend/src/scripts/backfillDestinationSearchTokens.js
 * 3. Verify completeness (complete: true, incompleteCount: 0).
 * 4. Confirm search behavior.
 * 5. Set DESTINATION_SEARCH_FALLBACK_ENABLED=false and restart/reload API.
 * 6. Verify normal indexed search again.
 */
export async function runDestinationSearchTokenBackfill({
  batchSize = 200,
  onlyIncomplete = true,
  log = defaultLogger,
  onBeforeWriteBatch = null,
} = {}) {
  const query = onlyIncomplete ? buildIncompleteSearchTokensFilter() : {};
  const cursor = Destination.find(query)
    .select(SOURCE_PROJECTION)
    .lean()
    .cursor({ batchSize });

  let batch = [];
  let totalProcessed = 0;
  let totalUpdated = 0;
  let totalConflicts = 0;
  const failures = [];

  for await (const doc of cursor) {
    batch.push(doc);
    if (batch.length >= batchSize) {
      const res = await flushBatch(batch, failures, log, onBeforeWriteBatch);
      totalProcessed += res.processed;
      totalUpdated += res.updated;
      totalConflicts += res.conflicts;
      log.info({ totalProcessed, totalUpdated, totalConflicts }, 'Backfill progress');
      batch = [];
    }
  }

  if (batch.length > 0) {
    const res = await flushBatch(batch, failures, log, onBeforeWriteBatch);
    totalProcessed += res.processed;
    totalUpdated += res.updated;
    totalConflicts += res.conflicts;
  }

  const verification = await verifySearchTokenCompleteness();
  const success = failures.length === 0 && verification.complete;

  log.info(
    {
      totalProcessed,
      totalUpdated,
      totalConflicts,
      failuresCount: failures.length,
      verification,
      success,
    },
    'Destination searchTokens backfill finished'
  );

  return {
    success,
    totalProcessed,
    totalUpdated,
    totalConflicts,
    failures,
    verification,
  };
}

const isCli =
  process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url;

if (isCli) {
  const env = getEnv();
  const forceAll = process.argv.includes('--all');
  connectDatabase(env.mongodbUri)
    .then(() => runDestinationSearchTokenBackfill({ onlyIncomplete: !forceAll }))
    .then(async (result) => {
      await disconnectDatabase();
      if (!result.success) {
        process.exitCode = 1;
      }
    })
    .catch(async (err) => {
      defaultLogger.error({ errMessage: err.message }, 'Backfill crashed');
      await disconnectDatabase().catch(() => {});
      process.exitCode = 1;
    });
}
