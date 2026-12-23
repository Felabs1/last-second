//! Decimal numbers done with whole-number arithmetic, bit for bit the same as
//! the f64 every browser uses. Contracts may not use the real thing.
// Every sum here stays inside 64 bits by design, so the wrapping forms never wrap;
// they only spare the contract the cost of checking. tests/exact.rs holds them to it.
use core::ops::{Add, Div, Mul, Neg, Sub};

#[derive(Clone, Copy)]
pub struct F(pub u64);
const SIGN: u64 = 1 << 63;
const FRAC: u64 = (1 << 52) - 1;
const INF: u64 = 0x7ff << 52;

/// A constant, worked out by the compiler. No decimal arithmetic reaches the contract.
macro_rules! c { ($v:expr) => {{ const V: u64 = f64::to_bits($v); $crate::f64s::F(V) }}; }
pub(crate) use c;

/// Rounds m * 2^(e - 1075) to the nearest double, ties to even.
/// `m` has its top bit at 62 and the lowest bit remembers anything lost.
#[inline]
fn pack(sign: u64, e: i32, m: u64) -> F {
    // m in [2^62, 2^63): ten spare bits below the 53 kept
    if e >= 0x7ff { return F(sign | INF); }
    let (e, m) = if e <= 0 {
        let s = (1 - e) as u32;
        let m = if s > 63 { (m != 0) as u64 } else { (m >> s) | ((m << (64 - s) != 0) as u64) };
        (0u64, m)
    } else { (e as u64, m) };
    let low = m & 1023;
    let mut r = m >> 10;
    if low > 512 || (low == 512 && r & 1 == 1) { r = r.wrapping_add(1); }
    // Adding rather than or-ing lets a round-up carry into the exponent.
    let base = if e == 0 { 0 } else { e.wrapping_sub(1) << 52 };
    F(sign | base.wrapping_add(r))
}
#[inline(always)]
fn split(b: u64) -> (i32, u64) {
    let e = ((b >> 52) & 0x7ff) as i32;
    if e == 0 { (1, b & FRAC) } else { (e, (b & FRAC) | (1 << 52)) }
}

impl Add for F {
    type Output = F;
    #[inline]
    fn add(self, o: F) -> F {
        let (mut a, mut b) = (self.0, o.0);
        if (a & !SIGN) < (b & !SIGN) { core::mem::swap(&mut a, &mut b); }
        if b << 1 == 0 { return if a << 1 == 0 { F(a & b) } else { F(a) }; }
        let (mut e, ma) = split(a);
        let (eb, mb) = split(b);
        let ma = ma << 9;
        let mb = mb << 9;
        let d = e.wrapping_sub(eb) as u32;
        let mb = if d == 0 { mb } else if d > 62 { 1 } else { mb.wrapping_shr(d) | ((mb.wrapping_shl(64u32.wrapping_sub(d)) != 0) as u64) };
        let sign = a & SIGN;
        let mut m = if (a ^ b) & SIGN == 0 { ma.wrapping_add(mb) } else { ma.wrapping_sub(mb) };
        if m == 0 { return F(0); }
        // Bring the top bit to 62.
        let z = (m.leading_zeros() as i32).wrapping_sub(1);
        m = m.wrapping_shl(z as u32);
        e = e.wrapping_add(1).wrapping_sub(z);
        pack(sign, e, m)
    }
}
impl Neg for F { type Output = F; #[inline(always)] fn neg(self) -> F { F(self.0 ^ SIGN) } }
impl Sub for F { type Output = F; #[inline(always)] fn sub(self, o: F) -> F { self + -o } }

#[inline(always)]
fn norm(b: u64) -> (i32, u64) {
    let (e, m) = split(b);
    if m >> 52 != 0 { (e, m) } else { let z = m.leading_zeros() as i32 - 11; (e - z, m << z) }
}
impl Mul for F {
    type Output = F;
    #[inline]
    fn mul(self, o: F) -> F {
        let sign = (self.0 ^ o.0) & SIGN;
        if self.0 << 1 == 0 || o.0 << 1 == 0 { return F(sign); }
        let (ea, a) = norm(self.0);
        let (eb, b) = norm(o.0);
        // 53 x 53 bits, in halves, keeping the top 64 and whether anything was below.
        let (a, b) = (a << 11, b << 11);
        let (a1, a0, b1, b0) = (a >> 32, a & 0xffff_ffff, b >> 32, b & 0xffff_ffff);
        let (p, q, r) = (a0.wrapping_mul(b0), a1.wrapping_mul(b0), a0.wrapping_mul(b1));
        let mid = (p >> 32).wrapping_add(q & 0xffff_ffff).wrapping_add(r & 0xffff_ffff);
        let hi = a1.wrapping_mul(b1).wrapping_add(q >> 32).wrapping_add(r >> 32).wrapping_add(mid >> 32);
        let lo = (mid << 32) | (p & 0xffff_ffff);
        let sticky = (lo != 0) as u64;
        let e = ea.wrapping_add(eb).wrapping_sub(1023);
        if hi >> 63 != 0 { pack(sign, e.wrapping_add(1), (hi >> 1) | (hi & 1) | sticky) } else { pack(sign, e, hi | sticky) }
    }
}
impl Div for F {
    type Output = F;
    #[inline]
    fn div(self, o: F) -> F {
        let sign = (self.0 ^ o.0) & SIGN;
        if o.0 << 1 == 0 { panic!() }
        if self.0 << 1 == 0 { return F(sign); }
        let (ea, a) = norm(self.0);
        let (eb, b) = norm(o.0);
        let (mut e, mut rem) = (ea - eb + 1023, a);
        if a < b { rem <<= 1; e -= 1; }
        // One whole bit, then eleven at a time.
        let mut q = 1u64;
        rem -= b;
        let mut i = 0;
        while i < 5 { rem <<= 11; let d = rem / b; q = (q << 11) | d; rem = rem.wrapping_sub(d.wrapping_mul(b)); i += 1; }
        // q has its top bit at 55
        pack(sign, e, (q << 7) | ((rem != 0) as u64))
    }
}
impl F {
    #[inline(always)] pub fn abs(self) -> F { F(self.0 & !SIGN) }
    #[inline(always)] fn key(self) -> i64 { let b = self.0 as i64; if b < 0 { (SIGN as i64).wrapping_sub(b) } else { b } }
    #[inline(always)] pub fn lt(self, o: F) -> bool { self.key() < o.key() }
    #[inline(always)] pub fn le(self, o: F) -> bool { self.key() <= o.key() }
    #[inline(always)] pub fn min(self, o: F) -> F { if o.lt(self) { o } else { self } }
    #[inline(always)] pub fn max(self, o: F) -> F { if self.lt(o) { o } else { self } }
    /// Whole number at or below, for anything that fits.
    #[inline]
    pub fn floor(self) -> i32 {
        let (e, m) = split(self.0);
        let s = 1075 - e;
        if s <= 0 { panic!() }
        let (w, rest) = if s > 63 { (0, m != 0) } else { ((m >> s) as i32, m & ((1u64 << s) - 1) != 0) };
        if self.0 & SIGN != 0 { -w - rest as i32 } else { w }
    }
    pub fn uint(v: u32) -> F { if v >> 31 == 0 { F::int(v as i32) } else { F((1054u64 << 52) | (((v as u64) << 21) & FRAC)) } }
    /// Square root of anything not below zero, one binary digit at a time.
    pub fn sqrt(self) -> F {
        if self.0 << 1 == 0 { return self; }
        if self.0 & SIGN != 0 { panic!() }
        let (e, m) = norm(self.0); let e = e - 1023;
        let mut m = if e & 1 != 0 { m << 2 } else { m << 1 };
        let (mut q, mut s, mut r) = (0u64, 0u64, 1u64 << 53);
        while r != 0 { let t = s.wrapping_add(r); if t <= m { s = t.wrapping_add(r); m = m.wrapping_sub(t); q = q.wrapping_add(r); } m <<= 1; r >>= 1; }
        // q has its top bit at 53: one spare bit, and it can never be an exact tie.
        F((((e >> 1).wrapping_add(1022) as u64) << 52).wrapping_add((q >> 1).wrapping_add(q & 1)))
    }
    #[inline]
    pub fn int(v: i32) -> F {
        if v == 0 { return F(0); }
        let a = v.unsigned_abs() as u64;
        let z = a.leading_zeros();
        F(((v < 0) as u64) << 63 | (((1086 - z) as u64) << 52) + ((a << (z - 11)) & FRAC))
    }
}
