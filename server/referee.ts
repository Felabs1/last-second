// Talks to the referee contract on Stellar. Players sign their own moves; this
// only carries them there and pays the fee, so it cannot change who won.
import { Address, BASE_FEE, Contract, hash, Keypair, Networks, rpc, scValToNative, TransactionBuilder, xdr, nativeToScVal } from '@stellar/stellar-sdk';
import { bytes, type Packed } from '../src/duel';

const PASSPHRASE = Networks.TESTNET, RPC = 'https://soroban-testnet.stellar.org';
const MAX_FEE = 5_000_000n; // half a test XLM; a jump costs about a hundredth of that

const BAD_SIGNATURE = -1, TOO_MUCH = -2; // not the contract's own words, but just as final
/** The contract said no, and will say no again. */
export class Refused extends Error { constructor(readonly code: number) { super(`contract error ${code}`); } }
export type Winner = 'a' | 'b' | 'tie' | null;
export interface Standing { over: boolean; winner: Winner; friend: string | null; answered: boolean }
/** What `Races` needs from the chain. The tests put their own in its place. */
export interface Judge {
  /** The contract new races go to. Older races stay with the one they began with. */
  readonly contract: string;
  /** What players sign first, so that a signature counts for one contract only. */
  domainOf(contract: string): Uint8Array;
  start(contract: string, level: number, nonce: string, invite: string, p: Packed, player: string, sig: string, sent: (tx: string) => void): Promise<void>;
  accept(contract: string, id: string, friend: string, sig: string, sent: (tx: string) => void): Promise<void>;
  answer(contract: string, id: string, p: Packed, sig: string, sent: (tx: string) => void): Promise<void>;
  /** How the contract says a race stands, or null if it has never heard of it. */
  read(contract: string, id: string): Promise<Standing | null>;
  /** Whether a transaction went in. Null: it may still, or it is too old to know. */
  settled(tx: string): Promise<boolean | null>;
}

const raw = (h: string | Uint8Array) => xdr.ScVal.scvBytes(Buffer.from(typeof h === 'string' ? bytes(h) : h) as never);
const u32 = (v: number) => nativeToScVal(v, { type: 'u32' }), u64 = (v: bigint) => nativeToScVal(v, { type: 'u64' });
const jump = (p: Packed) => [raw(p.moves), u32(p.pullTick), u64(p.pull)];

export class Referee implements Judge {
  private domains = new Map<string, Uint8Array>(); private server: rpc.Server; private payer: Keypair;
  constructor(readonly contract: string, secret: string, url = RPC) {
    this.server = new rpc.Server(url, { timeout: 15_000 }); // a call that never comes back would hold up every race
    this.payer = Keypair.fromSecret(secret);
  }
  domainOf(contract: string) {
    let d = this.domains.get(contract); if (!d) this.domains.set(contract, d = new Uint8Array(hash(Buffer.concat([hash(Buffer.from(PASSPHRASE)), new Address(contract).toScVal().toXDR() as Uint8Array])))); return d;
  }
  start(contract: string, level: number, nonce: string, invite: string, p: Packed, player: string, sig: string, sent: (tx: string) => void) { return this.call(contract, 'start', [u32(level), raw(nonce), raw(invite), ...jump(p), raw(player), raw(sig)], sent); }
  accept(contract: string, id: string, friend: string, sig: string, sent: (tx: string) => void) { return this.call(contract, 'accept', [raw(id), raw(friend), raw(sig)], sent); }
  answer(contract: string, id: string, p: Packed, sig: string, sent: (tx: string) => void) { return this.call(contract, 'answer', [raw(id), ...jump(p), raw(sig)], sent); }

  async read(contract: string, id: string) {
    const sim = await this.server.simulateTransaction(await this.build(contract, 'race', [raw(id)]));
    if (rpc.Api.isSimulationError(sim)) { if (refusal(sim.error) === 3) return null; throw new Error(sim.error.slice(0, 300)); }
    const r = scValToNative(sim.result!.retval) as { over: boolean; winner: number; friend?: Uint8Array | null; answered: boolean };
    return { over: r.over, winner: ([null, 'a', 'b', 'tie'] as const)[r.winner], friend: r.friend ? Buffer.from(r.friend).toString('hex') : null, answered: r.answered };
  }
  async settled(tx: string) { const r = await this.server.getTransaction(tx); return r.status === 'SUCCESS' ? true : r.status === 'FAILED' ? false : null; }

  private async build(contract: string, method: string, args: xdr.ScVal[]) {
    const from = await this.server.getAccount(this.payer.publicKey()).catch(async e => { // new, or the test network was wiped
      if (!/not found/i.test(String((e as Error)?.message ?? e))) throw e;
      await this.server.fundAddress(this.payer.publicKey()); return this.server.getAccount(this.payer.publicKey());
    });
    return new TransactionBuilder(from, { fee: BASE_FEE, networkPassphrase: PASSPHRASE }).addOperation(new Contract(contract).call(method, ...args)).setTimeout(60).build();
  }
  private async call(contract: string, method: string, args: xdr.ScVal[], sent: (tx: string) => void) {
    const plain = await this.build(contract, method, args), sim = await this.server.simulateTransaction(plain);
    if (rpc.Api.isSimulationError(sim)) { const code = refusal(sim.error); if (code) throw new Refused(code); if (/Error\(Crypto/.test(sim.error)) throw new Refused(BAD_SIGNATURE); if (/Error\(Budget/.test(sim.error)) throw new Refused(TOO_MUCH); throw new Error(sim.error.slice(0, 300)); }
    const tx = rpc.assembleTransaction(plain, sim).build(); if (BigInt(tx.fee) > MAX_FEE) throw new Error(`fee of ${tx.fee} is too high`);
    tx.sign(this.payer); const id = Buffer.from(tx.hash()).toString('hex'); sent(id);
    const got = await this.server.sendTransaction(tx); if (got.status !== 'PENDING' && got.status !== 'DUPLICATE') throw new Error(`not taken: ${got.status}`);
    const end = await this.server.pollTransaction(id, { attempts: 30, sleepStrategy: () => 1000 }); if (end.status !== 'SUCCESS') throw new Error(`transaction ${end.status}`);
  }
}
const refusal = (error: string) => Number(/Error\(Contract, #(\d+)\)/.exec(error)?.[1] ?? 0);

/** A new account to pay the fees from. */
export const newPayer = () => Keypair.random().secret();
