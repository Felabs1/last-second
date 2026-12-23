//! The canyon and the sea towers, grown from the same formulas as src/canyon.ts and src/isles.ts.
//! Only answers that change a jump are worked out in full: most of the time you are nowhere near the rock.
use crate::f64s::{c, F};
use alloc::vec::Vec;

const RIM: F = F(f64::to_bits(560.0));
const REACH: F = F(f64::to_bits(480.0));
const O: F = F(0);
const ONE: F = F(f64::to_bits(1.0));

fn soft(t: F) -> F { t * t * (c!(3.0) - c!(2.0) * t) }
fn clamp(v: F, a: F, b: F) -> F { if v.lt(a) { a } else if b.lt(v) { b } else { v } }
fn dice(a: i32, b: i32, seed: i32) -> F {
    let h = a.wrapping_mul(374761393) ^ b.wrapping_mul(668265263) ^ seed.wrapping_mul(1274126177);
    let h = ((h ^ ((h as u32) >> 13) as i32).wrapping_mul(1103515245)) as u32;
    F::uint(h ^ (h >> 16)) / c!(2147483647.5) - ONE
}
/// The corners of the squares of noise used last, one for each use. You stay in the same ones for many ticks.
struct Noise { kept: [(i32, i32, i32, [F; 4]); 14] }
impl Noise {
    fn at(&mut self, slot: usize, x: F, y: F, seed: i32) -> F {
        let (i, j) = (x.floor(), y.floor());
        let (u, v) = (soft(x - F::int(i)), soft(y - F::int(j)));
        let k = &mut self.kept[slot];
        if k.0 != i || k.1 != j || k.2 != seed { *k = (i, j, seed, [dice(i, j, seed), dice(i + 1, j, seed), dice(i, j + 1, seed), dice(i + 1, j + 1, seed)]); }
        let [a, b, c, d] = k.3;
        a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v
    }
}

/// `wide` and `calm_wide`: no part of the face is further out than this. The second holds on the smooth side.
/// `turn`, `calm_turn` and `drop`: the most the face can move in or out for each radian round it and each metre down it.
/// `i` and `j`: the first and last squares of 42 metres it can matter in, with six metres to spare.
/// They follow from the formula in `radius`: noise stays within 1 and never climbs faster than 3 for each step of 1.
pub struct Tower { x: F, z: F, r: F, wall: F, cap: F, k: i32, rough: F, calm: F, top: F, wide: F, calm_wide: F, turn: F, calm_turn: F, drop: F, i: (i32, i32), j: (i32, i32) }
impl Tower {
    pub fn new(v: [F; 8]) -> Self {
        let [x, z, r, wall, cap, k, rough, calm] = v; let q = r * rough; let wide = r * c!(1.05) + c!(2.05) * q + c!(2.3);
        let squares = |v: F| (((v - wide - c!(48.0)) / c!(42.0)).floor(), ((v + wide + c!(6.0)) / c!(42.0)).floor());
        Tower { i: squares(x), j: squares(z), wide, x, z, r, wall, cap, k: k.floor(), rough, calm, top: wall + cap * c!(1.42) + c!(6.0),
            calm_wide: r * c!(1.05) + c!(0.5125) * q + c!(2.3),
            turn: q * c!(19.6) + c!(57.5), calm_turn: q * c!(4.3) + c!(57.5), drop: r * c!(0.34) / wall + q * c!(0.041) + c!(0.46) }
    }
}
/// How far you may move from a spot before a tower could matter: a share of the way across and a share of the way down.
#[derive(Clone, Copy)]
struct Free { x: F, y: F, z: F, across: F, down: F }
impl Free {
    const NOT: Free = Free { x: O, y: O, z: O, across: O, down: O };
    fn still(&self, x: F, y: F, z: F) -> bool {
        O.lt(self.across) && ((x - self.x).abs() / self.across + (z - self.z).abs() / self.across + (y - self.y).abs() / self.down).lt(ONE)
    }
}
/// One spot, and how near a face has to be (`m`) to count.
struct Look { x: F, y: F, z: F, m: F }
impl Look {
    fn start(&self) -> Free { Free { x: self.x, y: self.y, z: self.z, across: c!(40.0), down: c!(400.0) } }
    /// The way from the middle and the face there, if the tower may count. Otherwise tightens `free`.
    fn at(&self, n: &mut Noise, t: &Tower, level: F, free: &mut Free) -> Option<(F, F, F, F)> {
        let (dx, dz) = (self.x - t.x, self.z - t.z);
        let (xx, dd) = (dx * dx, dx * dx + dz * dz);
        let d = dd.sqrt(); let d = if d.0 << 1 == 0 { c!(1e-6) } else { d };
        let tenth = d * c!(0.1);
        let side = O.lt(dx * t.calm);
        let clear = d - self.m - if side && (dd * c!(0.52)).lt(xx) { t.calm_wide } else { t.wide };
        if c!(1.0).lt(clear) { free.across = free.across.min(clear).min(tenth); return None; }
        let (c, s) = (dx / d, dz / d);
        let face = radius(n, t, c, s, level);
        let slack = d - face - self.m;
        if slack.le(O) { free.across = O; return Some((dx, dz, d, face)); }
        // Not yet. The face may come nearer as you go round it or down it, but only so fast.
        let slack = slack.min(c!(10.0));
        let turn = if side && c!(0.85).lt(c.abs()) { t.calm_turn } else { t.turn };
        free.across = free.across.min(slack / (c!(1.01) + turn / (d * c!(0.9)))).min(tenth);
        free.down = free.down.min(slack / if self.y.lt(c!(30.0)) { t.drop + c!(0.77) } else { t.drop });
        None
    }
}
fn radius(n: &mut Noise, t: &Tower, c: F, s: F, y: F) -> F {
    let y = clamp(y, O, t.wall); let w = y / t.wall;
    let q = t.rough * (ONE - c!(0.75) * clamp(c * t.calm * c!(1.6), O, ONE));
    let lean = c!(1.05) - c!(0.17) * w * w + q * c!(0.45) * n.at(0, y / c!(70.0) + c * c!(0.8), s * c!(0.8) + c!(4.4), t.k + 5);
    let flutes = q * n.at(1, c * c!(1.5) + c!(7.3), s * c!(1.5) + c!(3.1), t.k + 1) + q * c!(0.6) * n.at(2, c * c!(3.6) + c!(5.7), s * c!(3.6) + y / c!(85.0), t.k + 2);
    let ledges = c!(1.5) * n.at(3, c * c!(5.0) + s * c!(2.0) + c!(9.1), y / c!(21.0), t.k + 3) + c!(0.7) * n.at(4, c * c!(11.0) + c!(2.2), s * c!(11.0) + y / c!(9.0), t.k + 4);
    let notch = c!(4.2) * clamp(ONE - (y - c!(2.4)).abs() / c!(5.5), O, ONE);
    t.r * (lean + flutes) + ledges - notch
}
fn hump(n: &mut Noise, t: &Tower, x: F, z: F) -> F { t.cap * (ONE + c!(0.42) * n.at(5, x / c!(15.0), z / c!(15.0), t.k + 6)) }

/// The four corners of the piece of wall beside you, both sides, and the most either sticks out.
struct Piece { i: i32, j: i32, left: [F; 4], right: [F; 4], lo: F, hi: F, y0: F, y1: F, z0: F, z1: F }
pub enum Kind { None, Canyon { seed: i32, narrow: F }, Sea { towers: Vec<Tower> } }
pub struct Rock<'a> { kind: &'a Kind, noise: Noise, piece: Piece, close: Vec<&'a Tower>, free: [Free; 3], corners: [(i32, i32, F, F); 8] }
impl<'a> Rock<'a> {
    pub fn new(kind: &'a Kind) -> Self {
        Rock { kind, noise: Noise { kept: [(i32::MAX, 0, 0, [O; 4]); 14] }, piece: Piece { i: i32::MAX, j: 0, left: [O; 4], right: [O; 4], lo: O, hi: O, y0: O, y1: O, z0: O, z1: O }, close: Vec::new(), free: [Free::NOT; 3], corners: [(i32::MAX, 0, O, O); 8] }
    }
    /// Called whenever you enter another square of 42 metres.
    pub fn enter(&mut self, i: i32, j: i32) {
        if let Kind::Sea { towers } = self.kind {
            self.free = [Free::NOT; 3];
            self.close.clear(); self.close.extend(towers.iter().filter(|t| t.i.0 <= i && i <= t.i.1 && t.j.0 <= j && j <= t.j.1));
        }
    }
    /// Whether opening above rock always counts as landing on it.
    pub fn strict(&self) -> bool { matches!(self.kind, Kind::Canyon { .. }) }

    /// Where the rock begins on the left and on the right.
    fn shape(&mut self, y: F, z: F) -> (F, F) {
        let Kind::Canyon { seed, narrow } = self.kind else { return (O, O) }; let (seed, n) = (*seed, &mut self.noise);
        let far = clamp((z.abs() - c!(50.0)) / c!(250.0), O, ONE);
        let lower = clamp((RIM - y) / c!(90.0), O, ONE);
        let mut middle = if lower.0 == 0 { O } else { c!(15.0) * n.at(6, y / c!(92.0), c!(0.5), seed) * lower };
        if O.lt(far) { middle = middle + (c!(70.0) * n.at(7, z / c!(260.0), c!(3.5), seed + 1) + c!(22.0) * n.at(8, z / c!(90.0), c!(7.5), seed + 2)) * soft(far); }
        let t = y / RIM;
        let layer = clamp(n.at(9, y / c!(10.0), z / c!(190.0), seed + 9) * c!(1.6) + c!(0.5), O, ONE);
        let wide = *narrow + c!(13.0) * t * t + c!(7.0) * clamp(ONE - y / c!(60.0), O, ONE);
        let base = wide + c!(3.0) * layer; let lip = c!(3.0) * clamp((y - RIM + c!(14.0)) / c!(14.0), O, ONE);
        let (y1, z1, y2, z2) = (y / c!(74.0), z / c!(46.0), y / c!(19.0), z / c!(13.0));
        let mut out = |s: usize, k: i32| base + c!(4.5) * n.at(10 + s, y1, z1, k) + c!(1.8) * n.at(11 + s, y2, z2, k + 1) + lip;
        let (left, right) = (out(0, seed + 60), out(2, seed + 40));
        (middle - left, middle + right)
    }
    /// One corner of the wall, both sides, kept because the pieces beside and below share it.
    fn corner(&mut self, j: i32, i: i32) -> (F, F) {
        let at = ((i & 3) | (j & 1) << 2) as usize; let k = self.corners[at]; if k.0 == i && k.1 == j { return (k.2, k.3); }
        let (l, r) = self.shape(F::int(j * 4), F::int(i * 6) - REACH); self.corners[at] = (i, j, l, r); (l, r)
    }
    /// Where the rock begins on both sides, or nothing if it is further than `m` from you either way.
    fn edges(&mut self, x: F, y: F, z: F, m: F) -> Option<(F, F)> {
        // Still beside the same piece, and well clear of it: nothing to work out.
        let p = &self.piece; if p.y0.le(y) && y.lt(p.y1) && p.z0.lt(z) && z.lt(p.z1) && (p.lo + m).lt(x) && x.lt(p.hi - m) { return None; }
        if (REACH - c!(0.01)).le(z.abs()) { return Some(self.shape(y, z)); }
        let (a, b) = (clamp(y / c!(4.0), O, c!(139.999)), (z + REACH) / c!(6.0));
        let (j, i) = (a.floor(), b.floor());
        if self.piece.i != i || self.piece.j != j {
            let q = [self.corner(j, i), self.corner(j, i + 1), self.corner(j + 1, i), self.corner(j + 1, i + 1)];
            let (left, right) = (q.map(|p| p.0), q.map(|p| p.1));
            let (y0, z0) = (F::int(j * 4), F::int(i * 6) - REACH);
            self.piece = Piece { i, j, left, right, y0, y1: y0 + c!(4.0), z0: z0 + c!(0.001), z1: z0 + c!(5.999), lo: left[0].max(left[1]).max(left[2]).max(left[3]), hi: right[0].min(right[1]).min(right[2]).min(right[3]) };
        }
        let p = &self.piece; if m.lt(x - p.lo) && m.lt(p.hi - x) { return None; }
        let (u, v) = (b - F::int(i), a - F::int(j)); let (u1, v1) = (ONE - u, ONE - v);
        let mix = |g: &[F; 4]| (g[0] * u1 + g[1] * u) * v1 + (g[2] * u1 + g[3] * u) * v;
        Some((mix(&p.left), mix(&p.right)))
    }
    /// Height of the desert outside the slot.
    fn desert(&mut self, x: F, z: F, l: F, r: F) -> F {
        let Kind::Canyon { seed, .. } = self.kind else { return O };
        let out = (l - x).max(x - r); if out.le(O) { return RIM; }
        let n = &mut self.noise;
        RIM + (c!(7.0) * n.at(0, x / c!(90.0), z / c!(90.0), seed + 20) + c!(2.5) * n.at(1, x / c!(24.0), z / c!(24.0), seed + 21)) * soft(clamp((out - c!(8.0)) / c!(70.0), O, ONE))
    }
    /// Whether any rock is closer than your own size.
    pub fn hits(&mut self, x: F, y: F, z: F) -> bool {
        const BODY: F = F(f64::to_bits(0.6));
        match self.kind {
            Kind::None => false,
            Kind::Canyon { .. } => {
                if c!(572.0).lt(y) { return false; }
                let Some((l, r)) = self.edges(x, y.min(RIM), z, ONE) else { return false };
                let d = (x - l).min(r - x);
                if y.lt(RIM) { return (d * c!(0.85)).lt(BODY); }
                if O.lt(d) { (d * d + (y - RIM) * (y - RIM)).sqrt().lt(BODY) } else { (y - self.desert(x, z, l, r)).lt(BODY) }
            }
            Kind::Sea { .. } => {
                if self.free[0].still(x, y, z) { return false; }
                // Nothing further than this from the face can touch you, whether beside the wall or over the round top.
                let look = Look { x, y, z, m: c!(0.76) }; let mut free = look.start();
                for t in &self.close {
                    if t.top.lt(y) { free.down = free.down.min(y - t.top); continue; }
                    let Some((_, _, d, face)) = look.at(&mut self.noise, t, y, &mut free) else { continue };
                    let room = if y.le(t.wall) { (d - face) * c!(0.9) } else {
                        let cap = hump(&mut self.noise, t, x, z); let (h, f) = ((y - t.wall) / cap, d / face);
                        ((f * f + h * h).sqrt() - ONE) * (if h.lt(f) { face } else { cap }) * c!(0.8)
                    };
                    if room.lt(BODY) { return true; }
                }
                self.free[0] = free;
                false
            }
        }
    }
    /// Height of the rock you would stand on, or 0.
    pub fn under(&mut self, x: F, y: F, z: F) -> F {
        match self.kind {
            Kind::None => O,
            Kind::Canyon { .. } => {
                if y.le(RIM - c!(8.0)) { return O; }
                let Some((l, r)) = self.edges(x, RIM, z, ONE) else { return O };
                if x.lt(l) || r.lt(x) { self.desert(x, z, l, r) } else { O }
            }
            Kind::Sea { .. } => {
                if self.free[1].still(x, y, z) { return O; }
                let look = Look { x, y, z, m: O }; let (mut free, mut best) = (look.start(), O);
                for t in &self.close {
                    let Some((_, _, d, face)) = look.at(&mut self.noise, t, t.wall, &mut free) else { continue };
                    let f = d / face;
                    if f.lt(ONE) { best = best.max(t.wall + hump(&mut self.noise, t, x, z) * (ONE - f * f).sqrt()); }
                }
                self.free[1] = free;
                if (best - c!(8.0)).lt(y) { best } else { O }
            }
        }
    }
    /// Where the rock lets a parachute be, given where it wants to go.
    pub fn hold(&mut self, mut x: F, y: F, mut z: F, dt: F) -> (F, F) {
        match self.kind {
            Kind::None => {}
            Kind::Canyon { .. } => if y.lt(RIM) { if let Some((l, r)) = self.edges(x, y, z, c!(3.6)) {
                let (lo, hi) = (l + c!(3.5), r - c!(3.5));
                if x.lt(lo) { x = lo.min(x + c!(6.0) * dt); } else if hi.lt(x) { x = hi.max(x - c!(6.0) * dt); }
            } },
            Kind::Sea { .. } => {
                if self.free[2].still(x, y, z) { return (x, z); }
                let mut free = Look { x, y, z, m: O }.start();
                for t in &self.close {
                    if t.wall.lt(y) { free.down = free.down.min(y - t.wall); continue; }
                    let Some((dx, dz, d, face)) = (Look { x, y, z, m: c!(3.5) }).at(&mut self.noise, t, y, &mut free) else { continue };
                    let want = face + c!(3.5);
                    if d.lt(want) { let to = want.min(d + c!(14.0) * dt); x = t.x + dx / d * to; z = t.z + dz / d * to; }
                }
                self.free[2] = free;
            }
        }
        (x, z)
    }
}
