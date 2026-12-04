// One refresh: collect (or generate) a dataset, score it, store it, then try to attest it.
import { collect } from './collect.js';
import { createClient } from './coingecko.js';
import { loadSegments } from './config.js';
import { createStore, buildSnapshot } from './snapshot.js';
import { chainFromConfig, attestPending, safeMessage } from './attest.js';

export function createServices(config, { client = null, chain = null, store = null, log = console.log } = {}) {
  const services = { config, log, store: store ?? createStore(config.dataDir), chain: chain ?? chainFromConfig(config, log) };
  let live = client;
  // Built lazily so the app can start, and explain itself, without a key.
  services.client = () => {
    live ??= createClient({
      apiKey: config.apiKey,
      plan: config.plan,
      baseUrl: config.baseUrl,
      cacheDir: config.cacheDir,
      perMinute: config.perMinute,
      log,
    });
    return live;
  };
  services.canRefresh = () => config.demo || Boolean(client) || Boolean(config.apiKey);
  return services;
}

export async function runRefresh(services, { onProgress = () => {}, now = null } = {}) {
  const { config, store, chain, log } = services;
  let dataset;
  if (config.demo) {
    const { nextDemoDataset } = await import('./demo.js');
    onProgress({ stage: 'Generating sample data', done: 0, total: 0 });
    dataset = nextDemoDataset(store, { segmentsPath: config.segmentsPath });
  } else {
    dataset = await collect({ client: services.client(), config, segmentsConfig: loadSegments(config.segmentsPath), onProgress, log });
  }

  const takenAt = now ?? new Date();
  onProgress({ stage: 'Scoring segments', done: 0, total: 0 });
  const record = store.save(
    buildSnapshot({ dataset, previous: store.latest(), reference: store.reference(takenAt), now: takenAt, mode: config.demo ? 'demo' : 'live' }),
  );

  if (config.solana.attest) {
    onProgress({ stage: 'Attesting on Solana', done: 0, total: 0 });
    try {
      // Sample history is never back-filled on chain: only the snapshot just taken.
      await attestPending(store, chain, { limit: config.demo ? 1 : 5, ids: config.demo ? [record.id] : null, log });
    } catch (err) {
      // An attestation problem must never lose a refresh.
      log(`Attestation skipped: ${safeMessage(err, chain.rpcUrl)}`);
    }
  }
  return store.get(record.id);
}
