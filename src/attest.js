// Snapshot fingerprints on Solana: canonical JSON → SHA-256 → SPL Memo transaction → verify.
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { Connection, Keypair, PublicKey, Transaction, TransactionInstruction, clusterApiUrl, LAMPORTS_PER_SOL } from '@solana/web3.js';
import bs58 from 'bs58';

export const MEMO_PROGRAM_ID = 'MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr';
export const MEMO_PREFIX = 'chr:v1';
const DECIMALS = 12;
const MIN_LAMPORTS = 10_000;
const AIRDROP_LAMPORTS = LAMPORTS_PER_SOL / 2;
const RESEND_AFTER_MS = 3 * 60_000;

/** Deterministic JSON: sorted keys, integers as integers, other numbers at fixed decimals. */
export function canonicalize(value) {
  if (value === null || value === undefined) return 'null';
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) return 'null';
    return Number.isSafeInteger(value) ? String(value) : value.toFixed(DECIMALS);
  }
  if (typeof value === 'boolean') return String(value);
  if (typeof value === 'string') return JSON.stringify(value);
  if (typeof value.toJSON === 'function') return canonicalize(value.toJSON());
  if (Array.isArray(value)) return `[${value.map(canonicalize).join(',')}]`;
  const body = Object.keys(value)
    .filter((k) => value[k] !== undefined && typeof value[k] !== 'function')
    .sort()
    .map((k) => `${JSON.stringify(k)}:${canonicalize(value[k])}`);
  return `{${body.join(',')}}`;
}

/** SHA-256 of the snapshot without its attestation block, which is written afterwards. */
export function snapshotHash(record) {
  const { attestation, ...body } = record;
  return crypto.createHash('sha256').update(canonicalize(body)).digest('hex');
}

export const memoText = (snapshotId, hash) => `${MEMO_PREFIX}:${snapshotId}:${hash}`;

export function parseMemo(text) {
  const m = /^chr:v1:([A-Za-z0-9_-]{1,64}):([0-9a-f]{64})$/.exec(String(text ?? ''));
  return m ? { snapshotId: m[1], hash: m[2] } : null;
}

const clusterQuery = (cluster) => (cluster === 'mainnet-beta' ? '' : `?cluster=${encodeURIComponent(cluster)}`);
export const explorerUrl = (signature, cluster) => `https://explorer.solana.com/tx/${encodeURIComponent(signature)}${clusterQuery(cluster)}`;
export const explorerAddressUrl = (address, cluster) => `https://explorer.solana.com/address/${encodeURIComponent(address)}${clusterQuery(cluster)}`;

export class FundingError extends Error {}
export class PendingError extends Error {
  constructor(message, signature) {
    super(message);
    this.signature = signature;
  }
}

/** Custom RPC URLs often carry an access token, so they are removed from any message we keep. */
export function safeMessage(err, rpcUrl = null) {
  let text = String(err?.message ?? err);
  if (rpcUrl) text = text.split(rpcUrl).join('[rpc]');
  return text.replace(/(https?:\/\/[^\s?"']+)\?[^\s"']*/g, '$1?[redacted]').replace(/\s+/g, ' ').slice(0, 240);
}

function withTimeout(promise, ms, label) {
  let timer;
  const timeout = new Promise((_, reject) => {
    timer = setTimeout(() => reject(new Error(`${label} timed out after ${ms / 1000}s`)), ms);
  });
  return Promise.race([promise, timeout]).finally(() => clearTimeout(timer));
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

export function airdropReason(err, rpcUrl = null) {
  const text = String(err?.message ?? err);
  if (/faucet is closed|\b410\b/i.test(text)) return 'the RPC faucet is closed';
  if (/\b429\b|rate.?limit|airdrop limit/i.test(text)) return 'rate limit reached';
  return safeMessage(err, rpcUrl);
}

/** Reads memo texts and signers out of a getTransaction response (legacy or v0). */
export function decodeTransaction(tx) {
  const message = tx.transaction.message;
  const keys = (message.staticAccountKeys ?? message.accountKeys).map((k) => (typeof k === 'string' ? k : k.toBase58()));
  const instructions = message.compiledInstructions ?? message.instructions;
  const memos = instructions
    .filter((ix) => keys[ix.programIdIndex] === MEMO_PROGRAM_ID)
    .map((ix) => Buffer.from(typeof ix.data === 'string' ? bs58.decode(ix.data) : ix.data).toString('utf8'));
  return {
    memos,
    signers: keys.slice(0, message.header.numRequiredSignatures),
    err: tx.meta?.err ?? null,
    blockTime: tx.blockTime ?? null,
    slot: tx.slot ?? null,
  };
}

export function memoInstruction(signer, text) {
  return new TransactionInstruction({
    keys: [{ pubkey: signer, isSigner: true, isWritable: false }],
    programId: new PublicKey(MEMO_PROGRAM_ID),
    data: Buffer.from(text, 'utf8'),
  });
}

/** Everything that touches the Solana RPC or the signing key sits behind this object. */
export function createChain({ cluster = 'devnet', rpcUrl = null, secretKey = null, keypairPath = null, generatedKeypairPath, log = () => {} } = {}) {
  const connections = new Map();
  function connection(target = cluster) {
    if (!connections.has(target)) {
      const url = target === cluster && rpcUrl ? rpcUrl : clusterApiUrl(target);
      connections.set(target, new Connection(url, { commitment: 'confirmed', disableRetryOnRateLimit: true }));
    }
    return connections.get(target);
  }

  function readKeypair(file) {
    let bytes;
    try {
      bytes = JSON.parse(fs.readFileSync(file, 'utf8'));
    } catch (err) {
      if (err.code === 'ENOENT') throw err;
      throw new Error(`Keypair file ${path.basename(file)} is not a JSON byte array`);
    }
    return Keypair.fromSecretKey(Uint8Array.from(bytes));
  }

  function loadKeypair({ create = true } = {}) {
    if (secretKey) {
      try {
        return Keypair.fromSecretKey(bs58.decode(secretKey));
      } catch {
        throw new Error('SOLANA_SECRET_KEY is not a valid base58 secret key');
      }
    }
    if (keypairPath) return readKeypair(keypairPath);
    if (cluster === 'mainnet-beta') throw new FundingError('Set SOLANA_KEYPAIR to a funded keypair to attest on mainnet-beta.');
    try {
      return readKeypair(generatedKeypairPath);
    } catch (err) {
      if (err.code !== 'ENOENT') throw err;
      if (!create) return null;
    }
    const keypair = Keypair.generate();
    fs.mkdirSync(path.dirname(generatedKeypairPath), { recursive: true });
    fs.writeFileSync(generatedKeypairPath, JSON.stringify([...keypair.secretKey]), { mode: 0o600, flag: 'wx' });
    log(`Created a new ${cluster} keypair: ${keypair.publicKey.toBase58()}`);
    return keypair;
  }

  async function confirm(signature, target, ms = 45_000) {
    const deadline = Date.now() + ms;
    while (Date.now() < deadline) {
      try {
        const { value } = await withTimeout(connection(target).getSignatureStatuses([signature]), 15_000, 'getSignatureStatuses');
        const status = value?.[0];
        if (status?.err) throw Object.assign(new Error(`Transaction failed on chain: ${JSON.stringify(status.err)}`), { onChain: true });
        if (status && ['confirmed', 'finalized'].includes(status.confirmationStatus)) return status;
      } catch (err) {
        if (err.onChain) throw err;
        /* transient RPC error: keep polling until the deadline */
      }
      await sleep(1500);
    }
    throw new PendingError('Sent, but not confirmed in time', signature);
  }

  async function ensureFunds(keypair) {
    const conn = connection();
    const address = keypair.publicKey.toBase58();
    const balance = await withTimeout(conn.getBalance(keypair.publicKey), 20_000, 'getBalance');
    if (balance >= MIN_LAMPORTS) return balance;
    if (cluster === 'mainnet-beta') throw new FundingError(`Fund ${address} with a little SOL to attest on mainnet-beta.`);
    try {
      log(`Requesting a ${cluster} airdrop for ${address}`);
      const signature = await withTimeout(conn.requestAirdrop(keypair.publicKey, AIRDROP_LAMPORTS), 20_000, 'requestAirdrop');
      await confirm(signature, cluster);
    } catch (err) {
      throw new FundingError(
        `The ${cluster} airdrop is unavailable (${airdropReason(err, rpcUrl)}). Fund ${address} at https://faucet.solana.com, then run npm run attest.`,
      );
    }
    return withTimeout(conn.getBalance(keypair.publicKey), 20_000, 'getBalance');
  }

  async function sendMemo(keypair, text) {
    const conn = connection();
    const { blockhash, lastValidBlockHeight } = await withTimeout(conn.getLatestBlockhash(), 20_000, 'getLatestBlockhash');
    const tx = new Transaction({ feePayer: keypair.publicKey, blockhash, lastValidBlockHeight }).add(memoInstruction(keypair.publicKey, text));
    tx.sign(keypair);
    const signature = bs58.encode(tx.signature);
    try {
      await withTimeout(conn.sendRawTransaction(tx.serialize()), 20_000, 'sendRawTransaction');
    } catch (err) {
      // A timeout leaves the outcome unknown; any other error means it was rejected.
      if (/timed out/.test(err.message)) throw new PendingError(err.message, signature);
      throw err;
    }
    await confirm(signature, cluster);
    return { signature };
  }

  async function getMemoTransaction(signature, target = cluster) {
    const tx = await withTimeout(
      connection(target).getTransaction(signature, { commitment: 'confirmed', maxSupportedTransactionVersion: 0 }),
      20_000,
      'getTransaction',
    );
    return tx ? decodeTransaction(tx) : null;
  }

  return { cluster, rpcUrl, loadKeypair, ensureFunds, sendMemo, getMemoTransaction };
}

export const chainFromConfig = (config, log) => createChain({ ...config.solana, secretKey: config.solana.secretKey, log });

const isoTime = (blockTime) => (blockTime ? new Date(blockTime * 1000).toISOString() : null);

/**
 * Attests one snapshot. Never throws: on failure it returns an "unattested" block that records
 * why, so that a later refresh or `npm run attest` can retry.
 */
export async function attestRecord(record, chain, { now = () => new Date() } = {}) {
  const hash = snapshotHash(record);
  const memo = memoText(record.id, hash);
  const previous = record.attestation ?? {};
  const base = { hash, memo, cluster: chain.cluster, lastTriedAt: now().toISOString() };

  const attested = (signature, tx, attester) => ({
    ...base,
    status: 'attested',
    signature,
    attester: tx?.signers?.[0] ?? attester ?? null,
    slot: tx?.slot ?? null,
    blockTime: isoTime(tx?.blockTime),
    attestedAt: now().toISOString(),
  });

  try {
    // A transaction sent earlier may have landed after we stopped waiting for it.
    if (previous.pendingSignature && previous.cluster === chain.cluster) {
      const tx = await chain.getMemoTransaction(previous.pendingSignature);
      if (tx && !tx.err && tx.memos.includes(memo)) return attested(previous.pendingSignature, tx);
      if (!tx && now().getTime() - Date.parse(previous.pendingSince) < RESEND_AFTER_MS) {
        return { ...previous, lastTriedAt: base.lastTriedAt };
      }
    }
    const keypair = chain.loadKeypair();
    const attester = keypair.publicKey.toBase58();
    await chain.ensureFunds(keypair);
    const { signature } = await chain.sendMemo(keypair, memo);
    const tx = await chain.getMemoTransaction(signature).catch(() => null);
    return attested(signature, tx, attester);
  } catch (err) {
    const failure = { ...base, status: 'unattested', error: safeMessage(err, chain.rpcUrl) };
    if (err instanceof FundingError) {
      failure.error = err.message;
      failure.needsFunding = true;
    }
    if (err instanceof PendingError && err.signature) {
      failure.pendingSignature = err.signature;
      failure.pendingSince = now().toISOString();
    }
    return failure;
  }
}

/** Attests unattested snapshots, newest first. Stops early if the wallet cannot be funded. */
export async function attestPending(store, chain, { limit = 5, ids = null, log = () => {} } = {}) {
  const queue = (ids ?? store.list().filter((s) => s.attestation.status !== 'attested').map((s) => s.id).reverse()).slice(0, limit);
  const results = [];
  for (const id of queue) {
    const record = store.get(id);
    if (!record) {
      results.push({ id, status: 'unattested', error: 'Unknown snapshot' });
      continue;
    }
    if (record.attestation?.status === 'attested') {
      results.push({ id, ...record.attestation });
      continue;
    }
    const attestation = await attestRecord(record, chain);
    store.setAttestation(id, attestation);
    results.push({ id, ...attestation });
    log(
      attestation.status === 'attested'
        ? `Attested ${id} on ${attestation.cluster}: ${explorerUrl(attestation.signature, attestation.cluster)}`
        : `Snapshot ${id} is unattested: ${attestation.error ?? 'confirmation pending'}`,
    );
    if (attestation.needsFunding) break;
  }
  return results;
}

/** Recomputes the hash from the stored file and compares it with the memo on chain. */
export async function verifySnapshot(record, chain) {
  const att = record.attestation ?? {};
  const computedHash = snapshotHash(record);
  const signature = att.signature ?? att.pendingSignature ?? null;
  const cluster = att.cluster ?? chain.cluster;
  const report = { snapshotId: record.id, createdAt: record.createdAt, computedHash, cluster, signature };
  if (!signature) {
    return { ...report, result: 'UNATTESTED', reason: att.error ?? 'This snapshot has not been attested yet.' };
  }
  report.explorerUrl = explorerUrl(signature, cluster);

  let tx;
  try {
    tx = await chain.getMemoTransaction(signature, cluster);
  } catch (err) {
    return { ...report, result: 'ERROR', reason: `Could not read the transaction: ${safeMessage(err, chain.rpcUrl)}` };
  }
  if (!tx) return { ...report, result: 'ERROR', reason: `Transaction not found on ${cluster}. It may be unconfirmed, or pruned from the RPC node.` };

  const memo = tx.memos.map((text) => ({ text, parsed: parseMemo(text) })).find((m) => m.parsed?.snapshotId === record.id);
  Object.assign(report, {
    attester: tx.signers[0] ?? null,
    blockTime: isoTime(tx.blockTime),
    secondsAfterSnapshot: tx.blockTime ? Math.round(tx.blockTime - Date.parse(record.createdAt) / 1000) : null,
    memo: memo?.text ?? tx.memos[0] ?? null,
    onchainHash: memo?.parsed.hash ?? null,
  });

  const mismatch = (reason) => ({ ...report, result: 'MISMATCH', reason });
  if (tx.err) return mismatch('The transaction failed on chain.');
  if (!memo) return mismatch('The transaction carries no memo for this snapshot.');
  if (memo.parsed.hash !== computedHash) return mismatch('The stored snapshot no longer matches the fingerprint written to Solana.');
  if (att.attester && !tx.signers.includes(att.attester)) return mismatch('The transaction was not signed by the recorded attester.');
  return { ...report, result: 'MATCH', reason: 'The stored snapshot matches the fingerprint written to Solana.' };
}
