//! Whole races through the real contract file, with real signatures, and everybody who tries to cheat.
use ed25519_dalek::{Signer, SigningKey};
use sha2::{Digest, Sha256};
use soroban_sdk::{testutils::{Address as _, EnvTestConfig, Ledger}, xdr::ToXdr, Address, Bytes, BytesN, Env};
mod wasm { soroban_sdk::contractimport!(file = "data/referee.wasm"); }
use wasm::{Error, Winner};
fn hex(s: &str) -> Vec<u8> { (0..s.len() / 2).map(|i| u8::from_str_radix(&s[i * 2..i * 2 + 2], 16).unwrap()).collect() }
const LIMIT: u64 = 400_000_000;
#[derive(Clone)]
struct Jump { who: String, moves: Vec<u8>, tick: u32, pull: u64, down: bool, time: f64, off: u32 }
fn jumps() -> (Vec<u8>, Vec<Jump>) {
    let text = std::fs::read_to_string("data/jumps.txt").unwrap(); let mut lines = text.lines(); let level = hex(&lines.next().unwrap()[2..]);
    let all = lines.take_while(|l| l.starts_with('J')).map(|l| { let p: Vec<&str> = l.split(' ').collect(); let b = |k: usize| u64::from_str_radix(p[k], 16).unwrap();
        Jump { who: p[1].into(), moves: hex(p[2]), tick: p[3].parse().unwrap(), pull: b(4), down: p[15] == "1", time: f64::from_bits(b(16)), off: p[17].parse().unwrap() } }).collect();
    (level, all)
}
struct Table { env: Env, at: Address, domain: Vec<u8>, a: SigningKey, b: SigningKey, link: SigningKey, worst: std::cell::Cell<u64> }
impl Table {
    fn new(level: &[u8]) -> Self {
        let env = Env::new_with_config(EnvTestConfig { capture_snapshot_at_drop: false }); env.cost_estimate().disable_resource_limits(); env.cost_estimate().budget().reset_unlimited();
        env.ledger().set_timestamp(1_800_000_000); let at = env.register(wasm::WASM, (Address::generate(&env),));
        env.mock_all_auths(); wasm::Client::new(&env, &at).add_level(&0, &Bytes::from_slice(&env, level)); env.set_auths(&[]);
        let mut h = Sha256::new(); h.update(env.ledger().network_id().to_array()); h.update(at.clone().to_xdr(&env).to_alloc_vec());
        let key = |n: u8| SigningKey::from_bytes(&[n; 32]);
        Table { domain: h.finalize().to_vec(), env, at, a: key(1), b: key(2), link: key(3), worst: 0.into() }
    }
    fn c(&self) -> wasm::Client<'_> { self.env.cost_estimate().budget().reset_unlimited(); wasm::Client::new(&self.env, &self.at) }
    fn spent(&self) { self.worst.set(self.worst.get().max(self.env.cost_estimate().budget().cpu_instruction_cost())); }
    fn key(&self, k: &SigningKey) -> BytesN<32> { BytesN::from_array(&self.env, &k.verifying_key().to_bytes()) }
    fn sig(&self, k: &SigningKey, m: &[u8]) -> BytesN<64> { BytesN::from_array(&self.env, &k.sign(m).to_bytes()) }
    fn msg(&self, what: u8, parts: &[&[u8]]) -> Vec<u8> { let mut m = self.domain.clone(); m.push(what); for p in parts { m.extend_from_slice(p); } m }
    fn jump(j: &Jump) -> Vec<u8> { let mut m = Sha256::digest(&j.moves).to_vec(); m.extend(j.tick.to_be_bytes()); m.extend(j.pull.to_be_bytes()); m }
    fn start(&self, j: &Jump, nonce: u8) -> Result<BytesN<32>, Option<Error>> { self.start_as(j, j, nonce) }
    fn start_as(&self, j: &Jump, claimed: &Jump, nonce: u8) -> Result<BytesN<32>, Option<Error>> {
        let m = self.msg(1, &[&0u32.to_be_bytes(), &[nonce; 16], &self.link.verifying_key().to_bytes(), &Self::jump(claimed), &self.a.verifying_key().to_bytes()]);
        let r = self.c().try_start(&0, &BytesN::from_array(&self.env, &[nonce; 16]), &self.key(&self.link), &Bytes::from_slice(&self.env, &j.moves), &j.tick, &j.pull, &self.key(&self.a), &self.sig(&self.a, &m));
        self.spent(); let id = r.map_err(|e| e.ok())?.unwrap(); assert_eq!(id.to_array().to_vec(), Sha256::digest(&m).to_vec()); Ok(id)
    }
    fn accept(&self, id: &BytesN<32>, who: &SigningKey, link: &SigningKey) -> Result<(), Option<Error>> {
        let m = self.msg(2, &[&id.to_array(), &who.verifying_key().to_bytes()]); self.c().try_accept(id, &self.key(who), &self.sig(link, &m)).map(|_| ()).map_err(|e| e.ok())
    }
    fn answer(&self, id: &BytesN<32>, j: &Jump, claimed: &Jump, who: &SigningKey) -> Result<wasm::Race, Option<Error>> {
        let m = self.msg(3, &[&id.to_array(), &Self::jump(claimed)]);
        let r = self.c().try_answer(id, &Bytes::from_slice(&self.env, &j.moves), &j.tick, &j.pull, &self.sig(who, &m)); self.spent(); r.map(|r| r.unwrap()).map_err(|e| e.ok())
    }
    fn later(&self, s: u64) { let t = self.env.ledger().timestamp(); self.env.ledger().set_timestamp(t + s); }
}
#[test] fn the_right_one_wins() {
    let (level, all) = jumps(); let t = Table::new(&level); let good: Vec<_> = all.iter().filter(|j| j.down).cloned().collect(); let mut n = 0u8; let mut seen = [0; 4];
    for (i, x) in good.iter().enumerate().step_by(3) { for y in [&all[(i * 7) % all.len()], &good[(i * 5 + 1) % good.len()], x] {
        n += 1; let id = t.start(x, n).unwrap(); t.accept(&id, &t.b, &t.link).unwrap(); let r = t.answer(&id, y, y, &t.b).unwrap();
        let (a, b) = (x.time - x.off as f64, y.time - y.off as f64); let want = if !y.down || a < b { Winner::Player } else if b < a { Winner::Friend } else { Winner::Tie };
        assert!(r.winner == want, "{} against {}", x.who, y.who); assert!(r.over && t.c().race(&id) == r); seen[r.winner as usize] += 1;
    } }
    println!("{n} races: {seen:?}; dearest step {:.0}M of 400M", t.worst.get() as f64 / 1e6); assert!(seen[1] > 0 && seen[2] > 0 && seen[3] > 0); assert!(t.worst.get() < LIMIT);
}
#[test] fn cheats_get_nowhere() {
    let (level, all) = jumps(); let t = Table::new(&level); let good: Vec<_> = all.iter().filter(|j| j.down).cloned().collect(); let (x, y) = (&good[0], &good[1]); let crash = all.iter().find(|j| !j.down).unwrap();
    assert_eq!(t.start(crash, 1), Err(Some(Error::NotDown)));
    assert_eq!(t.start_as(x, y, 1), Err(None), "moves that were not the ones signed");
    let id = t.start(x, 1).unwrap(); assert_eq!(t.start(x, 1), Err(Some(Error::RaceExists)));
    assert_eq!(t.answer(&id, y, y, &t.b), Err(Some(Error::NotAccepted)));
    let stranger = SigningKey::from_bytes(&[9; 32]);
    assert_eq!(t.accept(&id, &stranger, &stranger), Err(None), "somebody without the link");
    assert_eq!(t.accept(&id, &t.a, &t.link), Err(Some(Error::Yourself)));
    t.accept(&id, &t.b, &t.link).unwrap(); assert_eq!(t.accept(&id, &stranger, &t.link), Err(Some(Error::Taken))); assert_eq!(t.accept(&id, &t.b, &t.link), Err(Some(Error::Taken)));
    assert_eq!(t.answer(&id, y, y, &stranger), Err(None), "somebody else's jump"); assert_eq!(t.answer(&id, y, x, &t.b), Err(None), "moves swapped on the way");
    let other = t.start(x, 2).unwrap(); let m = t.msg(3, &[&other.to_array(), &Table::jump(y)]);
    assert!(t.c().try_answer(&id, &Bytes::from_slice(&t.env, &y.moves), &y.tick, &y.pull, &t.sig(&t.b, &m)).is_err(), "a signature for another race");
    t.answer(&id, y, y, &t.b).unwrap(); assert_eq!(t.answer(&id, y, y, &t.b), Err(Some(Error::Finished)), "a second try");
    assert_eq!(t.c().try_race(&BytesN::from_array(&t.env, &[0; 32])).err(), Some(Ok(Error::NoRace)));
}
#[test] fn time_runs_out() {
    let (level, all) = jumps(); let t = Table::new(&level); let x = all.iter().find(|j| j.down).unwrap();
    let (never, vanished, just) = (t.start(x, 1).unwrap(), t.start(x, 2).unwrap(), t.start(x, 3).unwrap());
    t.later(24 * 3600); assert!(!t.c().race(&never).over); t.accept(&vanished, &t.b, &t.link).unwrap(); t.accept(&just, &t.b, &t.link).unwrap();
    t.later(1500); assert!(!t.c().race(&vanished).over); assert_eq!(t.answer(&just, x, x, &t.b).unwrap().winner, Winner::Tie);
    t.later(1); let r = t.c().race(&vanished); assert!(r.over && r.winner == Winner::Player); assert_eq!(t.answer(&vanished, x, x, &t.b), Err(Some(Error::TooLate)));
    let r = t.c().race(&never); assert!(r.over && r.winner == Winner::Nobody); assert_eq!(t.accept(&never, &t.b, &t.link), Err(Some(Error::TooLate)));
}
