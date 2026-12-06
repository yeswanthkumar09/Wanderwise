/* eslint-disable no-console */
import fs from 'node:fs';
import { performance } from 'node:perf_hooks';
import { MongoMemoryServer } from 'mongodb-memory-server';
import mongoose from 'mongoose';
import { resetEnvCache } from '../config/env.js';
import { Destination, DESTINATION_STATUSES } from '../modules/destinations/destination.model.js';
import { buildDestinationSearchTokens } from '../modules/destinations/destination.search.js';
import { listPublicDestinations } from '../modules/destinations/destination.service.js';

const LOCAL_MONGOD = 'C:\\Program Files\\MongoDB\\Server\\8.2\\bin\\mongod.exe';

function percentile(sorted, p) {
  if (sorted.length === 0) return 0;
  const idx = Math.min(sorted.length - 1, Math.floor((p / 100) * sorted.length));
  return Number(sorted[idx].toFixed(2));
}

function collectPlanStages(node, stages = [], indexes = new Set()) {
  if (!node || typeof node !== 'object') return { stages, indexes: Array.from(indexes) };

  if (node.stage) {
    stages.push(node.stage);
    if (node.indexName) indexes.add(node.indexName);
  }

  if (node.$cursor) {
    collectPlanStages(node.$cursor.queryPlanner?.winningPlan, stages, indexes);
    collectPlanStages(node.$cursor.executionStats?.executionStages, stages, indexes);
  }
  if (node.queryPlanner?.winningPlan) {
    collectPlanStages(node.queryPlanner.winningPlan, stages, indexes);
  }
  if (node.inputStage) collectPlanStages(node.inputStage, stages, indexes);
  if (Array.isArray(node.inputStages)) {
    for (const child of node.inputStages) collectPlanStages(child, stages, indexes);
  }
  if (Array.isArray(node.stages)) {
    for (const st of node.stages) collectPlanStages(st, stages, indexes);
  }
  if (node.shards && typeof node.shards === 'object') {
    for (const shard of Object.values(node.shards)) collectPlanStages(shard, stages, indexes);
  }

  return { stages, indexes: Array.from(indexes) };
}

function summarizeExplain(explainDoc) {
  const { stages, indexes } = collectPlanStages(explainDoc);
  const execStats =
    explainDoc.executionStats ||
    explainDoc.stages?.[0]?.$cursor?.executionStats ||
    {};

  return {
    stages,
    indexNames: indexes,
    usesIxScan: stages.includes('IXSCAN'),
    usesCollScan: stages.includes('COLLSCAN'),
    usesSortStage: stages.includes('SORT'),
    keysExamined: execStats.totalKeysExamined ?? null,
    docsExamined: execStats.totalDocsExamined ?? null,
    nReturned: execStats.nReturned ?? null,
  };
}

function generateSyntheticDestinations(count, ownerId) {
  const countries = ['Japan', 'India', 'France', 'Switzerland', 'Canada', 'Iceland', 'Italy', 'Peru'];
  const cats = ['NATURE', 'CULTURE', 'HERITAGE', 'ADVENTURE', 'ALPINE', 'COASTAL', 'CULINARY', 'URBAN'];
  const types = ['CITY', 'REGION', 'MOUNTAIN', 'COASTAL', 'CULTURAL_SITE'];
  const docs = new Array(count);

  for (let i = 0; i < count; i += 1) {
    const country = countries[i % countries.length];
    const cat = cats[i % cats.length];
    const name =
      i === count - 1
        ? 'Kyoto'
        : i % 50 === 0
          ? `Kyoto Basin ${i}`
          : `${country} Destination ${i}`;
    const shortDescription =
      i % 5 === 0
        ? 'Scenic mountain valley with historic shrines and nature trails.'
        : 'Cultural coastal and urban travel hub with local cuisine.';

    const base = {
      name,
      slug: `bench-dest-${i}`,
      shortDescription,
      detailedDescription: `Detailed synthetic benchmark record #${i} in ${country}.`,
      country,
      stateProvince: `${country} Region ${i % 10}`,
      cityLocality: `City${i % 200}`,
      destinationType: types[i % types.length],
      categories: [cat],
      knownAttractions: [{ name: `Landmark ${i % 100}`, summary: 'Attraction', category: cat }],
      featured: i % 10 === 0,
      status: DESTINATION_STATUSES.PUBLISHED,
      publishedAt: new Date(Date.now() - i * 1000),
      createdBy: ownerId,
    };
    base.searchTokens = buildDestinationSearchTokens(base);
    docs[i] = base;
  }
  return docs;
}

async function runQueryBenchmark(label, query, warmSamples = 100) {
  const totalRuns = warmSamples + 1;
  const durations = [];
  let lastResult = null;
  for (let i = 0; i < totalRuns; i += 1) {
    const t0 = performance.now();
    lastResult = await listPublicDestinations({ page: 1, limit: 12, sort: 'featured', ...query });
    durations.push(performance.now() - t0);
  }
  const coldMs = Number(durations[0].toFixed(2));
  const warmSorted = durations.slice(1).sort((a, b) => a - b);
  return {
    label,
    warmSamples,
    coldMs,
    p50WarmMs: percentile(warmSorted, 50),
    p95WarmMs: percentile(warmSorted, 95),
    p99WarmMs: percentile(warmSorted, 99),
    returned: lastResult?.items?.length || 0,
    totalMatched: lastResult?.meta?.total || 0,
  };
}

async function run() {
  process.env.MONGODB_URI ||= 'mongodb://127.0.0.1:27017/wanderwise_bench';
  process.env.FRONTEND_URL ||= 'http://localhost:5173';
  process.env.JWT_ACCESS_SECRET ||= 'bench_access_secret_minimum_32_characters_long';
  process.env.JWT_REFRESH_SECRET ||= 'bench_refresh_secret_minimum_32_characters_long';
  process.env.DESTINATION_SEARCH_FALLBACK_ENABLED = 'false';
  resetEnvCache();

  const sizesArg = process.argv.find((a) => a.startsWith('--sizes='));
  const sizes = sizesArg
    ? sizesArg.replace('--sizes=', '').split(',').map((n) => Number(n.trim())).filter(Boolean)
    : [1000, 10000, 50000];

  const warmArg = process.argv.find((a) => a.startsWith('--warm='));
  const warmSamples = warmArg ? Math.max(10, Number(warmArg.replace('--warm=', ''))) : 100;

  const systemBinary = fs.existsSync(LOCAL_MONGOD) ? LOCAL_MONGOD : undefined;
  const ms = await MongoMemoryServer.create({
    binary: systemBinary ? { systemBinary } : undefined,
  });
  await mongoose.connect(ms.getUri());
  await Destination.syncIndexes();

  const ownerId = new mongoose.Types.ObjectId();
  const report = [];

  for (const size of sizes) {
    await Destination.deleteMany({});
    const docs = generateSyntheticDestinations(size, ownerId);
    for (let i = 0; i < docs.length; i += 2000) {
      await Destination.collection.insertMany(docs.slice(i, i + 2000));
    }

    const stats = await mongoose.connection.db
      .command({ collStats: Destination.collection.name })
      .catch(() => null);

    const [
      oneCharExplain,
      partialExplain,
      multiTermExplain,
      broadExplain,
      sortedFeaturedExplain,
      relevanceAggExplain,
    ] = await Promise.all([
      Destination.find({ status: DESTINATION_STATUSES.PUBLISHED, searchTokens: 'k' }).explain(
        'executionStats'
      ),
      Destination.find({ status: DESTINATION_STATUSES.PUBLISHED, searchTokens: 'kyo' }).explain(
        'executionStats'
      ),
      Destination.find({
        status: DESTINATION_STATUSES.PUBLISHED,
        searchTokens: { $all: ['kyoto', 'japan'] },
      }).explain('executionStats'),
      Destination.find({ status: DESTINATION_STATUSES.PUBLISHED, searchTokens: 'mountain' }).explain(
        'executionStats'
      ),
      Destination.find({ status: DESTINATION_STATUSES.PUBLISHED, searchTokens: 'kyoto' })
        .sort({ featured: -1, publishedAt: -1, name: 1, _id: 1 })
        .limit(12)
        .explain('executionStats'),
      Destination.aggregate([
        { $match: { status: DESTINATION_STATUSES.PUBLISHED, searchTokens: 'kyoto' } },
        {
          $addFields: {
            _relevanceScore: {
              $add: [
                { $cond: [{ $regexMatch: { input: '$name', regex: '^kyoto$', options: 'iu' } }, 100, 0] },
                { $cond: [{ $eq: ['$featured', true] }, 2, 0] },
              ],
            },
          },
        },
        { $sort: { _relevanceScore: -1, featured: -1, publishedAt: -1, name: 1, _id: 1 } },
        { $limit: 12 },
      ]).explain('executionStats'),
    ]);

    const benchmarks = [
      await runQueryBenchmark('one_char', { q: 'k' }, warmSamples),
      await runQueryBenchmark('partial_prefix', { q: 'kyo' }, warmSamples),
      await runQueryBenchmark('one_term_rare', { q: 'Kyoto' }, warmSamples),
      await runQueryBenchmark('multi_term', { q: 'Kyoto Japan' }, warmSamples),
      await runQueryBenchmark('common_broad', { q: 'mountain' }, warmSamples),
      await runQueryBenchmark('relevance_sort', { q: 'Kyoto', sort: 'relevance' }, warmSamples),
    ];

    report.push({
      datasetSize: size,
      indexSizesBytes: stats?.indexSizes || {},
      explain: {
        oneChar: summarizeExplain(oneCharExplain),
        partialPrefix: summarizeExplain(partialExplain),
        multiTerm: summarizeExplain(multiTermExplain),
        broad: summarizeExplain(broadExplain),
        sortedFeatured: summarizeExplain(sortedFeaturedExplain),
        relevanceAggregation: summarizeExplain(relevanceAggExplain),
      },
      benchmarks,
    });
  }

  console.log(JSON.stringify(report, null, 2));
  await mongoose.disconnect();
  await ms.stop();
}

run().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
