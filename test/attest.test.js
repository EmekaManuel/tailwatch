import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { Keypair, Transaction } from '@solana/web3.js';
import bs58 from 'bs58';
import {
  canonicalize, snapshotHash, memoText, parseMemo, explorerUrl, decodeTransaction, memoInstruction,
  attestRecord, attestPending, verifySnapshot, createChain, safeMessage, airdropReason, MEMO_PROGRAM_ID,
} from '../src/attest.js';
import { createStore, buildSnapshot } from '../src/snapshot.js';
import { token, datasetOf } from './helpers.js';
import { fakeChain } from './fake-chain.js';

const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'chr-attest-'));
const snapshot = (now = new Date('2026-12-04T12:00:00Z')) => buildSnapshot({ dataset: datasetOf({ a: [token({ d30: -12.345678 }), token({})] }), now });

test('canonical JSON sorts keys and fixes decimals', () => {
  assert.equal(canonicalize({ b: 1, a: [0.1 + 0.2, -0, null, true, 'x'], skip: undefined }), '{"a":[0.300000000000,0,null,true,"x"],"b":1}');
  assert.equal(canonicalize({ y: 2, x: 1 }), canonicalize({ x: 1, y: 2 }));
  assert.equal(canonicalize(Number.NaN), 'null');
  assert.equal(canonicalize(new Date('2026-01-01T00:00:00Z')), '"2026-01-01T00:00:00.000Z"');
});

test('the hash survives a round trip through disk and ignores the attestation block', () => {
  const record = snapshot();
  const reloaded = JSON.parse(JSON.stringify(record));
  assert.equal(snapshotHash(reloaded), snapshotHash(record));
  assert.equal(snapshotHash({ ...reloaded, attestation: { status: 'attested', signature: 'z' } }), snapshotHash(record));
  reloaded.segments[0].score += 1;
  assert.notEqual(snapshotHash(reloaded), snapshotHash(record));
});

test('memo format', () => {
  const hash = 'a'.repeat(64);
  assert.equal(memoText('20261204T120000Z', hash), `chr:v1:20261204T120000Z:${hash}`);
  assert.deepEqual(parseMemo(`chr:v1:demo-1:${hash}`), { snapshotId: 'demo-1', hash });
  assert.equal(parseMemo('chr:v1:x:short'), null);
  assert.equal(parseMemo('hello'), null);
  assert.equal(explorerUrl('abc', 'devnet'), 'https://explorer.solana.com/tx/abc?cluster=devnet');
  assert.equal(explorerUrl('abc', 'mainnet-beta'), 'https://explorer.solana.com/tx/abc');
});

test('decodes a real compiled memo transaction, in compiled and legacy shapes', () => {
  const signer = Keypair.generate();
  const tx = new Transaction({ feePayer: signer.publicKey, recentBlockhash: bs58.encode(Buffer.alloc(32, 7)) }).add(memoInstruction(signer.publicKey, 'chr:v1:x:y'));
  const message = tx.compileMessage();
  const decoded = decodeTransaction({ transaction: { message }, meta: { err: null }, blockTime: 5, slot: 9 });
  assert.deepEqual(decoded.memos, ['chr:v1:x:y']);
  assert.deepEqual(decoded.signers, [signer.publicKey.toBase58()]);
  const legacy = {
    header: { numRequiredSignatures: 1 },
    accountKeys: [signer.publicKey.toBase58(), MEMO_PROGRAM_ID],
    instructions: [{ programIdIndex: 1, data: bs58.encode(Buffer.from('hi')) }],
  };
  assert.deepEqual(decodeTransaction({ transaction: { message: legacy } }).memos, ['hi']);
});

test('attest then verify returns MATCH; tampering returns MISMATCH', async () => {
  const chain = fakeChain();
  const record = snapshot();
  record.attestation = await attestRecord(record, chain);
  assert.equal(record.attestation.status, 'attested');
  assert.equal(chain.ledger.get(record.attestation.signature).memos[0], memoText(record.id, snapshotHash(record)));

  const ok = await verifySnapshot(record, chain);
  assert.equal(ok.result, 'MATCH');
  assert.equal(ok.onchainHash, ok.computedHash);
  assert.ok(ok.explorerUrl.endsWith('?cluster=devnet'));

  const edited = JSON.parse(JSON.stringify(record));
  edited.segments[0].score = 99;
  assert.equal((await verifySnapshot(edited, chain)).result, 'MISMATCH');

  const impostor = { ...record, attestation: { ...record.attestation, attester: 'someoneElse' } };
  assert.equal((await verifySnapshot(impostor, chain)).result, 'MISMATCH');

  const lost = { ...record, attestation: { ...record.attestation, signature: 'missing' } };
  assert.equal((await verifySnapshot(lost, chain)).result, 'ERROR');
  assert.equal((await verifySnapshot(snapshot(), chain)).result, 'UNATTESTED');
});

test('attestation failure never throws, hides RPC tokens, and is retried later', async () => {
  const chain = fakeChain();
  const store = createStore(tmp());
  const record = store.save(snapshot());

  chain.mode = 'down';
  const [failed] = await attestPending(store, chain);
  assert.equal(failed.status, 'unattested');
  assert.ok(!failed.error.includes('sekret'));
  assert.equal(store.get(record.id).attestation.status, 'unattested');

  chain.mode = 'ok';
  const [done] = await attestPending(store, chain);
  assert.equal(done.status, 'attested');
  assert.equal((await verifySnapshot(store.get(record.id), chain)).result, 'MATCH');
});

test('a funding failure explains itself and stops the queue', async () => {
  const chain = fakeChain();
  chain.mode = 'unfunded';
  const store = createStore(tmp());
  store.save(snapshot(new Date('2026-12-01T00:00:00Z')));
  store.save(snapshot(new Date('2026-12-02T00:00:00Z')));
  const results = await attestPending(store, chain);
  assert.equal(results.length, 1);
  assert.equal(results[0].needsFunding, true);
  assert.match(results[0].error, /airdrop/);
});

test('a transaction that lands late is adopted instead of being sent twice', async () => {
  const chain = fakeChain();
  const record = snapshot();
  chain.mode = 'slow';
  record.attestation = await attestRecord(record, chain);
  assert.equal(record.attestation.status, 'unattested');
  assert.equal(record.attestation.pendingSignature, 'sig1');
  chain.mode = 'ok';
  const next = await attestRecord(record, chain);
  assert.equal(next.status, 'attested');
  assert.equal(next.signature, 'sig1');
  assert.equal(chain.sent, 1);
});

test('keypairs: generated once with private permissions, mainnet never auto-created', () => {
  const dir = tmp();
  const file = path.join(dir, 'devnet-keypair.json');
  const chain = createChain({ generatedKeypairPath: file });
  assert.equal(chain.loadKeypair({ create: false }), null);
  const first = chain.loadKeypair();
  assert.equal(chain.loadKeypair().publicKey.toBase58(), first.publicKey.toBase58());
  assert.equal(fs.statSync(file).mode & 0o777, 0o600);
  const fromSecret = createChain({ secretKey: bs58.encode(first.secretKey) }).loadKeypair();
  assert.equal(fromSecret.publicKey.toBase58(), first.publicKey.toBase58());
  assert.throws(() => createChain({ cluster: 'mainnet-beta', generatedKeypairPath: file }).loadKeypair(), /SOLANA_KEYPAIR/);
  assert.throws(() => createChain({ secretKey: 'nonsense' }).loadKeypair(), /not a valid/);
});

test('airdrop failures are explained in plain words', () => {
  assert.equal(airdropReason(new Error('410 Gone: {"error":{"message":"The RPC faucet is closed on this cluster"}}')), 'the RPC faucet is closed');
  assert.equal(airdropReason(new Error('429 Too Many Requests')), 'rate limit reached');
  assert.equal(airdropReason(new Error('socket hang up')), 'socket hang up');
});

test('error messages are redacted', () => {
  assert.equal(safeMessage(new Error('bad https://x.io/rpc?token=abc now'), null), 'bad https://x.io/rpc?[redacted] now');
  assert.equal(safeMessage('at https://x.io/secret-path', 'https://x.io/secret-path'), 'at [rpc]');
});
