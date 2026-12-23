//! A race between two friends: who is in it, what they signed, and who won.
use crate::{f64s::F, sim, Error, Key};
use soroban_sdk::{contractevent, contracttype, xdr::ToXdr, Bytes, BytesN, Env};

/// A friend has a day to take their try, then a few minutes to land it. The game asks for a
/// little less than this, so a jump made in time is never turned away for being slow to arrive.
pub const OPEN_FOR: u64 = 24 * 3600 + 900;
pub const JUMP_WITHIN: u64 = 1500;
const KEPT_FOR: u32 = 518_400; // ledgers, about a month

/// How a jump counted. The times are the bits of an f64, like everywhere else.
#[contracttype]
#[derive(Clone, Debug, PartialEq)]
pub struct End { pub down: bool, pub time: u64, pub off: u32, pub height: u64 }
impl End {
    pub fn of(level: &[u8], moves: &Bytes, pull_tick: u32, pull: u64) -> End {
        let f = sim::finish(&sim::Level::new(level), &moves.to_alloc_vec(), pull_tick, F(pull));
        End { down: f.down, time: f.time.0, off: f.off, height: f.height.0 }
    }
    pub const NONE: End = End { down: false, time: 0, off: 0, height: 0 };
    fn counts(&self) -> F { F(self.time) - F::int(self.off as i32) }
}
#[contracttype]
#[derive(Clone, Copy, Debug, PartialEq)]
#[repr(u32)]
pub enum Winner { Nobody = 0, Player = 1, Friend = 2, Tie = 3 }
/// `second` only means something once `answered`. `over` with nobody as winner means the friend never came.
#[contracttype]
#[derive(Clone, Debug, PartialEq)]
pub struct Race { pub level: u32, pub player: BytesN<32>, pub invite: BytesN<32>, pub first: End, pub closes: u64, pub friend: Option<BytesN<32>>, pub answered: bool, pub second: End, pub winner: Winner, pub over: bool }
#[contractevent]
pub struct Won { #[topic] pub id: BytesN<32>, pub winner: Winner }

/// The first jump always came down alive, or the race would not exist.
pub fn winner(first: &End, second: &End) -> Winner {
    if !second.down { return Winner::Player; }
    let (a, b) = (first.counts(), second.counts());
    if b.lt(a) { Winner::Friend } else if a.lt(b) { Winner::Player } else { Winner::Tie }
}
pub fn load(env: &Env, key: &Key) -> Result<Race, Error> {
    let mut r: Race = env.storage().persistent().get(key).ok_or(Error::NoRace)?;
    if !r.over && r.closes < env.ledger().timestamp() {
        r.over = true;
        if r.friend.is_some() { r.winner = Winner::Player; }
    }
    Ok(r)
}
pub fn save(env: &Env, key: &Key, r: &Race) {
    env.storage().persistent().set(key, r);
    env.storage().persistent().extend_ttl(key, KEPT_FOR / 2, KEPT_FOR);
}

pub const START: u8 = 1;
pub const ACCEPT: u8 = 2;
pub const ANSWER: u8 = 3;
/// What players sign begins with this network and this contract, so a signature is good nowhere else.
pub fn message(env: &Env, what: u8) -> Bytes {
    let mut here = Bytes::from_array(env, &env.ledger().network_id().to_array());
    here.append(&env.current_contract_address().to_xdr(env));
    let mut m = Bytes::from_array(env, &env.crypto().sha256(&here).to_array());
    m.push_back(what);
    m
}
pub fn add_jump(env: &Env, m: &mut Bytes, moves: &Bytes, pull_tick: u32, pull: u64) {
    m.extend_from_array(&env.crypto().sha256(moves).to_array());
    m.extend_from_array(&pull_tick.to_be_bytes());
    m.extend_from_array(&pull.to_be_bytes());
}
