use soroban_sdk::{testutils::{Address as _, EnvTestConfig}, Address, Bytes, Env};
mod wasm { soroban_sdk::contractimport!(file = "data/referee.wasm"); }
fn hex(s: &str) -> Vec<u8> { (0..s.len() / 2).map(|i| u8::from_str_radix(&s[i * 2..i * 2 + 2], 16).unwrap()).collect() }
/// Stellar's limit for one transaction, and what a race adds to playing the jump: signatures, storage and the event.
const LIMIT: u64 = 400_000_000; const RACE: u64 = 12_000_000;
/// Every recorded jump of one place, through the real contract. A race never plays on once you open above 36 metres, so those only have to be right.
fn cost(place: u32) {
    let text = std::fs::read_to_string("data/jumps.txt").unwrap(); let mut lv = 0u32; let (mut n, mut bad) = (0, 0); let mut env = Env::default(); let mut id = None; let mut rows: Vec<(u32, String, u32, u64)> = vec![];
    for line in text.lines() {
        if let Some(l) = line.strip_prefix("L ") { lv += 1; if (lv - 1) / 5 != place { continue; } env = Env::new_with_config(EnvTestConfig { capture_snapshot_at_drop: false }); env.cost_estimate().disable_resource_limits(); env.cost_estimate().budget().reset_unlimited(); env.mock_all_auths(); let a = env.register(wasm::WASM, (Address::generate(&env),)); wasm::Client::new(&env, &a).add_level(&lv, &Bytes::from_slice(&env, &hex(l))); id = Some(a); continue; }
        if (lv - 1) / 5 != place { continue; }
        let p: Vec<&str> = line.split(' ').collect(); let b = |k: usize| u64::from_str_radix(p[k], 16).unwrap(); let m = hex(p[2]);
        let c = wasm::Client::new(&env, id.as_ref().unwrap()); env.cost_estimate().budget().reset_unlimited();
        let r = c.judge(&lv, &Bytes::from_slice(&env, &m), &p[3].parse().unwrap(), &b(4)); n += 1;
        if (r.ticks, r.alive, r.landed, r.roof, r.ring, r.time, r.height, r.x, r.y, r.z) != (p[5].parse().unwrap(), p[6] == "1", p[7] == "1", p[8] == "1", p[9].parse().unwrap(), b(10), b(11), b(12), b(13), b(14)) { bad += 1; }
        if f64::from_bits(r.height) <= 36.0 { rows.push((lv, p[1].into(), r.ticks, env.cost_estimate().budget().cpu_instruction_cost())); }
    }
    for l in place * 5 + 1..=place * 5 + 5 { let worst: Vec<String> = ["Kofi", "Maya", "Dex", "wild", "hug", "straight"].iter().filter_map(|w| rows.iter().filter(|r| r.0 == l && r.1 == *w).max_by_key(|r| r.3).map(|r| format!("{w} {:.0}M in {} ticks", r.3 as f64 / 1e6, r.2))).collect(); println!("level {l}: {}", worst.join(", ")); }
    let most = rows.iter().map(|r| r.3).max().unwrap(); println!("{n} jumps, {bad} different, dearest {:.0}M", most as f64 / 1e6); assert_eq!(bad, 0); assert!(most + RACE < LIMIT, "a jump that Stellar would refuse: {most}");
}
#[test] fn city() { cost(0); }
#[test] fn canyon() { cost(1); }
#[test] fn sea() { cost(2); }
#[test] fn levels_are_locked() {
    let text = std::fs::read_to_string("data/jumps.txt").unwrap(); let d = hex(text.lines().next().unwrap().strip_prefix("L ").unwrap());
    let env = Env::new_with_config(EnvTestConfig { capture_snapshot_at_drop: false }); let a = env.register(wasm::WASM, (Address::generate(&env),)); let c = wasm::Client::new(&env, &a); let d = Bytes::from_slice(&env, &d);
    assert!(c.try_add_level(&1, &d).is_err(), "a stranger added a level");
    env.mock_all_auths(); c.add_level(&1, &d);
    assert_eq!(c.try_add_level(&1, &d), Err(Ok(wasm::Error::LevelExists)));
    assert_eq!(c.try_judge(&2, &Bytes::new(&env), &0, &0).err(), Some(Ok(wasm::Error::NoLevel)));
    assert!(c.try_add_level(&3, &Bytes::from_slice(&env, &[1; 40])).is_err(), "a broken level got in");
}
