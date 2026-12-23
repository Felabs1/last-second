use referee::{f64s::F, sim::{finish, replay, Level, Phase}};
fn hex(s: &str) -> Vec<u8> { (0..s.len() / 2).map(|i| u8::from_str_radix(&s[i * 2..i * 2 + 2], 16).unwrap()).collect() }
#[test] fn maths_is_bit_for_bit() {
    let mut s = 88172645463325252u64; let mut r = || { s ^= s << 13; s ^= s >> 7; s ^= s << 17; s };
    let same = |a: F, b: f64, what: &str, x: f64, y: f64| assert!(a.0 == b.to_bits() || (b.is_nan()), "{what} {x:e} {y:e}: {:e} not {b:e}", f64::from_bits(a.0));
    for n in 0..8_000_000u64 {
        let (mut a, mut b) = (r(), r());
        match n % 4 { 0 => { a = (a & !(0x7ff << 52)) | ((1000 + (a >> 52) % 48) << 52); b = (b & !(0x7ff << 52)) | ((1000 + (b >> 52) % 48) << 52); } 1 => { b = a ^ (b & 0x8000_0000_0000_0fff); } 2 => { a = ((a % 2000) as f64 / 8.0).to_bits(); b = ((b % 2000) as f64 / 4.0 - 250.0).to_bits(); } _ => {} }
        let (x, y) = (f64::from_bits(a), f64::from_bits(b)); if !x.is_finite() || !y.is_finite() { continue; }
        same(F(a) + F(b), x + y, "+", x, y); same(F(a) - F(b), x - y, "-", x, y); same(F(a) * F(b), x * y, "*", x, y);
        if n % 8 < 5 { let v = x.abs(); same(F(a).abs().sqrt(), v.sqrt(), "root", v, 0.0); }
        if y != 0.0 { same(F(a) / F(b), x / y, "/", x, y); }
        assert_eq!(F(a).lt(F(b)), x < y); assert_eq!(F(a).le(F(b)), x <= y);
        if x.abs() < 1e9 { assert_eq!(F(a).floor(), x.floor() as i32, "floor {x}"); }
    }
    for i in 0..200_000u32 { let v = i.wrapping_mul(2654435761); assert_eq!(F::uint(v).0, (v as f64).to_bits()); }
    for i in -100000..100000 { assert_eq!(F::int(i).0, (i as f64).to_bits()); }
}
#[test] fn jumps_end_the_same() {
    let text = std::fs::read_to_string("data/jumps.txt").unwrap(); let mut level = vec![]; let (mut n, mut bad) = (0, vec![]);
    for line in text.lines() {
        if let Some(l) = line.strip_prefix("L ") { level = hex(l); continue; }
        let p: Vec<&str> = line.split(' ').collect(); let l = Level::new(&level); let b = |k: usize| u64::from_str_radix(p[k], 16).unwrap();
        let s = replay(&l, &hex(p[2]), p[3].parse().unwrap(), F(b(4))); n += 1;
        let got = (s.tick, s.phase != Phase::Crashed, s.landed, s.on_roof, s.ring, s.land_t.0, s.height.0, s.x.0, s.y.0, s.z.0);
        let want = (p[5].parse::<u32>().unwrap(), p[6] == "1", p[7] == "1", p[8] == "1", p[9].parse::<u32>().unwrap(), b(10), b(11), b(12), b(13), b(14));
        let e = finish(&l, &hex(p[2]), p[3].parse().unwrap(), F(b(4)));
        let (down, time, off) = (p[15] == "1", b(16), p[17].parse::<u32>().unwrap());
        if (e.down, e.time.0, e.off) != (down, time, off) { bad.push(format!("{n} {} counted {} {:e} {} not {down} {:e} {off}", p[1], e.down, f64::from_bits(e.time.0), e.off, f64::from_bits(time))); }
        if got != want { bad.push(format!("{n} {}: {got:?} not {want:?}", p[1])); }
    }
    assert!(bad.is_empty(), "{} of {n} differ\n{}", bad.len(), bad[..bad.len().min(6)].join("\n")); println!("{n} jumps identical");
}
