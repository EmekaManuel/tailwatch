// An in-memory stand-in for the Solana side of attest.js.
import { Keypair } from '@solana/web3.js';
import { PendingError, FundingError } from '../src/attest.js';

export function fakeChain({ cluster = 'devnet' } = {}) {
  const keypair = Keypair.generate();
  const ledger = new Map();
  const chain = {
    cluster,
    rpcUrl: null,
    mode: 'ok',
    sent: 0,
    ledger,
    loadKeypair: () => keypair,
    async ensureFunds() {
      if (chain.mode === 'unfunded') throw new FundingError('The devnet airdrop is unavailable. Fund the wallet.');
    },
    async sendMemo(signer, text) {
      if (chain.mode === 'down') throw new Error('fetch failed https://rpc.example.com/?api-key=sekret');
      const signature = `sig${(chain.sent += 1)}`;
      ledger.set(signature, { memos: [text], signers: [signer.publicKey.toBase58()], err: null, blockTime: Math.floor(Date.now() / 1000), slot: chain.sent });
      if (chain.mode === 'slow') throw new PendingError('Sent, but not confirmed in time', signature);
      return { signature };
    },
    async getMemoTransaction(signature) {
      return ledger.get(signature) ?? null;
    },
  };
  return chain;
}
