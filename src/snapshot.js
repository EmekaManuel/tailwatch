// Snapshots on disk, score history, the 7-day trend, the alerts diff and the watchlist.
import fs from 'node:fs';
import path from 'node:path';
import { THRESHOLDS, scoreDataset, trendFor } from './score.js';

export const SCHEMA = 'chr.snapshot.v1';
export const SNAPSHOT_ID = /^[A-Za-z0-9_-]{1,64}$/;
const DAY = 86_400_000;

export function writeJson(file, data, { mode } = {}) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const tmp = `${file}.${process.pid}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(data), mode ? { mode } : undefined);
  fs.renameSync(tmp, file);
}

function readJson(file, fallback) {
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch (err) {
    if (err.code === 'ENOENT') return fallback;
    throw new Error(`Could not read ${file}: ${err.message}`);
  }
}

export function snapshotId(date, mode = 'live') {
  const stamp = date.toISOString().replace(/\.\d{3}Z$/, 'Z').replace(/[-:]/g, '');
  return mode === 'demo' ? `demo-${stamp}` : stamp;
}

/** New flags and status changes since the previous snapshot. */
export function diffAlerts(previous, current) {
  if (!previous) return [];
  const rank = { Healthy: 3, Watch: 2, Weakening: 1, Stressed: 0 };
  const groups = (record) => [{ ...record.benchmark, key: 'benchmark' }, ...record.segments];
  const before = new Map(groups(previous).map((g) => [g.key, g]));
  const alerts = [];
  for (const group of groups(current)) {
    const old = before.get(group.key);
    if (!old) continue;
    const base = { segmentKey: group.key, segmentName: group.name, score: group.score, previousScore: old.score };
    if (old.status !== group.status && old.status in rank && group.status in rank) {
      const worse = rank[group.status] < rank[old.status];
      alerts.push({
        ...base,
        type: 'status_change',
        direction: worse ? 'worse' : 'better',
        from: old.status,
        to: group.status,
        text: `${group.name} moved from ${old.status} to ${group.status} (score ${old.score} to ${group.score}).`,
        order: worse ? 0 : 2,
        weight: Math.abs(group.score - old.score),
      });
    }
    const known = new Set(old.flags.map((f) => f.id));
    for (const flag of group.flags) {
      if (known.has(flag.id)) continue;
      alerts.push({
        ...base,
        type: 'new_flag',
        direction: 'new',
        flagId: flag.id,
        title: flag.title,
        confidence: flag.confidence,
        text: flag.observation,
        order: 1,
        weight: flag.priority,
      });
    }
  }
  return alerts.sort((a, b) => a.order - b.order || b.weight - a.weight).map(({ order, weight, ...alert }) => alert);
}

/** Scores a dataset and assembles the snapshot record (not yet saved or attested). */
export function buildSnapshot({ dataset, previous = null, reference = null, now = new Date(), mode = 'live' }) {
  const scored = scoreDataset(dataset, { reference });
  const pastScore = (key) =>
    key === 'benchmark' ? reference?.ecosystemScore : reference?.scores?.[key];
  const withTrend = (group) => ({ ...group, trend: trendFor(group.score, pastScore(group.key), reference?.createdAt ?? null) });

  const universeLiquidity = {};
  for (const id of dataset.universeIds) {
    const liquidity = dataset.tokens[id]?.onchain?.liquidity;
    if (typeof liquidity === 'number') universeLiquidity[id] = liquidity;
  }

  const record = {
    schema: SCHEMA,
    id: snapshotId(now, mode),
    createdAt: now.toISOString(),
    collectedAt: dataset.collectedAt,
    mode,
    dataSource: mode === 'demo' ? 'Synthetic sample data' : 'CoinGecko API',
    previousId: previous?.id ?? null,
    referenceId: reference?.id ?? null,
    universe: dataset.universe,
    unresolved: dataset.unresolved,
    warnings: dataset.warnings,
    stats: dataset.stats,
    ecosystem: { ...scored.ecosystem, trend: trendFor(scored.ecosystem.score, reference?.ecosystemScore, reference?.createdAt ?? null) },
    benchmark: withTrend(scored.benchmark),
    segments: scored.segments.map(withTrend),
    universeLiquidity,
    alerts: [],
    attestation: { status: 'unattested' },
  };
  record.alerts = diffAlerts(previous, record);
  return record;
}

export function summarise(record) {
  const brief = (g) => ({
    score: g.score,
    status: g.status,
    confidence: g.confidence,
    indicators: Object.fromEntries(Object.entries(g.indicators).map(([k, v]) => [k, v.score])),
    flags: g.flags.map((f) => f.id),
  });
  return {
    id: record.id,
    createdAt: record.createdAt,
    mode: record.mode,
    ecosystem: brief(record.benchmark),
    segments: Object.fromEntries(record.segments.map((s) => [s.key, brief(s)])),
    alertCount: record.alerts.length,
    attestation: {
      status: record.attestation?.status ?? 'unattested',
      signature: record.attestation?.signature ?? null,
      cluster: record.attestation?.cluster ?? null,
    },
  };
}

export function verdictFor(change) {
  if (typeof change !== 'number') return 'No change';
  const { points } = THRESHOLDS.watch;
  return change >= points ? 'Improving' : change <= -points ? 'Deteriorating' : 'No change';
}

export function createStore(dataDir) {
  const snapshotDir = path.join(dataDir, 'snapshots');
  const watchFile = path.join(dataDir, 'watch.json');
  const summaries = new Map();
  const fileOf = (id) => path.join(snapshotDir, `${id}.json`);

  function ids() {
    try {
      return fs.readdirSync(snapshotDir).filter((f) => f.endsWith('.json')).map((f) => f.slice(0, -5));
    } catch (err) {
      if (err.code === 'ENOENT') return [];
      throw err;
    }
  }

  function get(id) {
    if (!SNAPSHOT_ID.test(id ?? '')) return null;
    return readJson(fileOf(id), null);
  }

  /** Summaries, oldest first. Parsed once per file version. */
  function list() {
    const out = [];
    for (const id of ids()) {
      let stamp;
      try {
        const stat = fs.statSync(fileOf(id));
        stamp = `${stat.mtimeMs}:${stat.size}`;
      } catch {
        continue;
      }
      let cached = summaries.get(id);
      if (cached?.stamp !== stamp) {
        const record = get(id);
        if (!record || record.schema !== SCHEMA) continue;
        cached = { stamp, summary: summarise(record) };
        summaries.set(id, cached);
      }
      out.push(cached.summary);
    }
    return out.sort((a, b) => a.createdAt.localeCompare(b.createdAt) || a.id.localeCompare(b.id));
  }

  const latest = () => {
    const last = list().at(-1);
    return last ? get(last.id) : null;
  };

  /** The snapshot nearest to 7 days before `at`, within the tolerance window. */
  function reference(at = new Date()) {
    const { days, toleranceDays } = THRESHOLDS.trend;
    const target = at.getTime() - days * DAY;
    let best = null;
    for (const s of list()) {
      const distance = Math.abs(Date.parse(s.createdAt) - target);
      if (distance <= toleranceDays * DAY && (!best || distance < best.distance)) best = { distance, id: s.id };
    }
    if (!best) return null;
    const record = get(best.id);
    return {
      id: record.id,
      createdAt: record.createdAt,
      liquidity: record.universeLiquidity ?? {},
      ecosystemScore: record.ecosystem.score,
      scores: Object.fromEntries(record.segments.map((s) => [s.key, s.score])),
    };
  }

  function save(record) {
    const base = record.id;
    for (let n = 2; fs.existsSync(fileOf(record.id)); n += 1) record.id = `${base}-${n}`;
    writeJson(fileOf(record.id), record);
    return record;
  }

  /** Only the attestation block is mutable: it is excluded from the snapshot hash. */
  function setAttestation(id, attestation) {
    const record = get(id);
    if (!record) throw new Error(`Unknown snapshot ${id}`);
    record.attestation = attestation;
    writeJson(fileOf(id), record);
    return record;
  }

  function segmentHistory(key) {
    let known = null;
    return list()
      .map((s) => {
        const g = key === 'benchmark' ? s.ecosystem : s.segments[key];
        if (!g) return null;
        const newFlags = known ? g.flags.filter((f) => !known.has(f)) : [];
        known = new Set(g.flags);
        return {
          id: s.id,
          createdAt: s.createdAt,
          score: g.score,
          status: g.status,
          indicators: g.indicators,
          flags: g.flags,
          newFlags,
          attested: s.attestation.status === 'attested',
        };
      })
      .filter(Boolean);
  }

  const watchItems = () => readJson(watchFile, { items: [] }).items;
  const saveWatch = (items) => writeJson(watchFile, { items });

  function addWatch(key, note = '', { record = latest(), now = new Date() } = {}) {
    const segment = record?.segments.find((s) => s.key === key);
    if (!segment) throw Object.assign(new Error(`Unknown segment "${key}". Refresh first, then watch it.`), { status: 404 });
    const text = String(note ?? '').trim().slice(0, 500);
    const items = watchItems();
    let item = items.find((i) => i.key === key);
    if (item) {
      // Watching again only edits the note: the baseline stays at the first flag.
      item.note = text;
    } else {
      item = {
        key,
        name: segment.name,
        note: text,
        flaggedAt: now.toISOString(),
        baselineSnapshotId: record.id,
        baselineScore: segment.score,
        baselineStatus: segment.status,
        baselineIndicators: Object.fromEntries(Object.entries(segment.indicators).map(([k, v]) => [k, v.score])),
        baselineFlags: segment.flags.map((f) => f.id),
      };
      items.push(item);
    }
    saveWatch(items);
    return item;
  }

  function removeWatch(key) {
    const items = watchItems();
    const next = items.filter((i) => i.key !== key);
    saveWatch(next);
    return next.length !== items.length;
  }

  function watchView({ record = latest(), now = new Date() } = {}) {
    return watchItems().map((item) => {
      const segment = record?.segments.find((s) => s.key === item.key) ?? null;
      const current = segment?.score ?? null;
      const change = typeof current === 'number' && typeof item.baselineScore === 'number' ? current - item.baselineScore : null;
      const series = segmentHistory(item.key).filter((h) => h.createdAt >= item.flaggedAt || h.id === item.baselineSnapshotId);
      return {
        ...item,
        currentScore: current,
        currentStatus: segment?.status ?? 'No data',
        currentIndicators: segment ? Object.fromEntries(Object.entries(segment.indicators).map(([k, v]) => [k, v.score])) : {},
        confidence: segment?.confidence ?? 'Low',
        change,
        daysSince: Math.max(0, Math.floor((now.getTime() - Date.parse(item.flaggedAt)) / DAY)),
        verdict: verdictFor(change),
        openFlags: segment ? segment.flags.length : 0,
        clearedFlags: segment ? item.baselineFlags.filter((id) => !segment.flags.some((f) => f.id === id)).length : 0,
        series: series.map((h) => ({ createdAt: h.createdAt, score: h.score, status: h.status })),
      };
    });
  }

  return { dataDir, list, get, latest, reference, save, setAttestation, segmentHistory, watchItems, saveWatch, addWatch, removeWatch, watchView };
}
