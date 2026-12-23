#![cfg_attr(target_family = "wasm", no_std)]
extern crate alloc;
pub mod f64s;
pub mod race;
pub mod rock;
pub mod sim;
use race::{End, Race, Winner};
use soroban_sdk::{contract, contracterror, contractimpl, contracttype, Address, Bytes, BytesN, Env};

#[contracttype]
pub struct Verdict { pub alive: bool, pub landed: bool, pub roof: bool, pub ring: u32, pub ticks: u32, pub time: u64, pub height: u64, pub x: u64, pub y: u64, pub z: u64 }
#[contracttype]
pub enum Key { Owner, Level(u32), Race(BytesN<32>) }
#[contracterror]
#[derive(Copy, Clone, Debug, PartialEq)]
pub enum Error { NoLevel = 1, LevelExists = 2, NoRace = 3, RaceExists = 4, NotDown = 5, Taken = 6, Yourself = 7, TooLate = 8, NotAccepted = 9, Finished = 10 }
/// Stored data is put away when nobody pays for it, so every use buys the longest stay again once a month has gone.
fn keep(env: &Env, key: &Key) {
    let max = env.storage().max_ttl();
    env.storage().persistent().extend_ttl(key, max - 518_400, max);
    env.storage().instance().extend_ttl(max - 518_400, max);
}
fn level(env: &Env, level: u32) -> Result<alloc::vec::Vec<u8>, Error> {
    let key = Key::Level(level);
    let d: Bytes = env.storage().persistent().get(&key).ok_or(Error::NoLevel)?;
    keep(env, &key);
    Ok(d.to_alloc_vec())
}
#[contract]
pub struct Referee;
#[contractimpl]
impl Referee {
    /// Whoever sets the contract up owns the list of levels.
    pub fn __constructor(env: Env, owner: Address) { env.storage().instance().set(&Key::Owner, &owner); }
    /// Adds a level. Only the owner may, and a level never changes once it is in, so nobody can move a wall after a race.
    pub fn add_level(env: Env, level: u32, data: Bytes) -> Result<(), Error> {
        let owner: Address = env.storage().instance().get(&Key::Owner).unwrap();
        owner.require_auth();
        let key = Key::Level(level);
        if env.storage().persistent().has(&key) { return Err(Error::LevelExists); }
        sim::Level::new(&data.to_alloc_vec());
        env.storage().persistent().set(&key, &data);
        keep(&env, &key);
        Ok(())
    }
    /// Plays a jump from its recorded moves and says how it ended.
    pub fn judge(env: Env, level: u32, moves: Bytes, pull_tick: u32, pull: u64) -> Result<Verdict, Error> {
        let d = self::level(&env, level)?;
        let l = sim::Level::new(&d);
        let s = sim::replay(&l, &moves.to_alloc_vec(), pull_tick, f64s::F(pull));
        Ok(Verdict { alive: s.phase != sim::Phase::Crashed, landed: s.landed, roof: s.on_roof, ring: s.ring, ticks: s.tick, time: s.land_t.0, height: s.height.0, x: s.x.0, y: s.y.0, z: s.z.0 })
    }

    // Races. Anyone may send these and pay for them; what counts is the players' own signatures inside.

    /// Starts a race with a jump already made. `invite` is the public half of a key that only the race's link holds.
    pub fn start(env: Env, level: u32, nonce: BytesN<16>, invite: BytesN<32>, moves: Bytes, pull_tick: u32, pull: u64, player: BytesN<32>, sig: BytesN<64>) -> Result<BytesN<32>, Error> {
        let mut m = race::message(&env, race::START);
        m.extend_from_array(&level.to_be_bytes());
        m.extend_from_array(&nonce.to_array());
        m.extend_from_array(&invite.to_array());
        race::add_jump(&env, &mut m, &moves, pull_tick, pull);
        m.extend_from_array(&player.to_array());
        env.crypto().ed25519_verify(&player, &m, &sig);
        let id = env.crypto().sha256(&m).to_bytes();
        let key = Key::Race(id.clone());
        if env.storage().persistent().has(&key) { return Err(Error::RaceExists); }
        let first = End::of(&self::level(&env, level)?, &moves, pull_tick, pull);
        if !first.down { return Err(Error::NotDown); }
        let closes = env.ledger().timestamp() + race::OPEN_FOR;
        race::save(&env, &key, &Race { level, player, invite, first, closes, friend: None, answered: false, second: End::NONE, winner: Winner::Nobody, over: false });
        Ok(id)
    }
    /// The friend takes their one try. Whoever holds the link signs their key in, and nobody can take the place after that.
    pub fn accept(env: Env, id: BytesN<32>, friend: BytesN<32>, sig: BytesN<64>) -> Result<(), Error> {
        let key = Key::Race(id.clone());
        let mut r = race::load(&env, &key)?;
        if r.friend.is_some() { return Err(Error::Taken); }
        if r.over { return Err(Error::TooLate); }
        if r.player == friend { return Err(Error::Yourself); }
        let mut m = race::message(&env, race::ACCEPT);
        m.extend_from_array(&id.to_array());
        m.extend_from_array(&friend.to_array());
        env.crypto().ed25519_verify(&r.invite, &m, &sig);
        r.friend = Some(friend);
        r.closes = env.ledger().timestamp() + race::JUMP_WITHIN;
        race::save(&env, &key, &r);
        Ok(())
    }
    /// The friend's jump. It is played here, and the winner is decided for good.
    pub fn answer(env: Env, id: BytesN<32>, moves: Bytes, pull_tick: u32, pull: u64, sig: BytesN<64>) -> Result<Race, Error> {
        let key = Key::Race(id.clone());
        let mut r = race::load(&env, &key)?;
        let friend = r.friend.clone().ok_or(Error::NotAccepted)?;
        if r.answered { return Err(Error::Finished); }
        if r.over { return Err(Error::TooLate); }
        let mut m = race::message(&env, race::ANSWER);
        m.extend_from_array(&id.to_array());
        race::add_jump(&env, &mut m, &moves, pull_tick, pull);
        env.crypto().ed25519_verify(&friend, &m, &sig);
        let second = End::of(&self::level(&env, r.level)?, &moves, pull_tick, pull);
        r.winner = race::winner(&r.first, &second);
        r.second = second;
        r.answered = true;
        r.over = true;
        race::save(&env, &key, &r);
        race::Won { id, winner: r.winner }.publish(&env);
        Ok(r)
    }
    /// How a race stands right now. A friend who took their try and never landed it has lost.
    pub fn race(env: Env, id: BytesN<32>) -> Result<Race, Error> { race::load(&env, &Key::Race(id)) }
}
