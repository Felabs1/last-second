//! The jump, exactly as src/sim.ts plays it, keeping only what decides a race.
use crate::f64s::{c, F};
use crate::rock::{Kind, Rock, Tower};
use alloc::vec::Vec;

const TICK: F = F(f64::to_bits(1.0 / 120.0));
pub struct Path { x: F, z: F, range: F, period: F, phase: F, along_x: bool }
/// A level: everything you can hit, sorted into squares of 42 metres.
pub struct Level<'a> { d: &'a [u8], off: i32, n: i32, winds: usize, n_winds: usize, movers: usize, n_helis: usize, n_movers: usize, boxes: usize, starts: usize, lists: usize, pub rock: Kind }
#[inline(always)] fn f(d: &[u8], at: usize) -> F { F(u64::from_le_bytes(d[at..at + 8].try_into().unwrap())) }
#[inline(always)] fn u(d: &[u8], at: usize) -> usize { u16::from_le_bytes([d[at], d[at + 1]]) as usize }
impl<'a> Level<'a> {
    pub fn new(d: &'a [u8]) -> Self {
        let (n, nb, nl, nw, nh, ns) = (u(d, 2), u(d, 4), u(d, 6), u(d, 8), u(d, 10), u(d, 12));
        let winds = 16 + 56;
        let movers = winds + nw * 32;
        let boxes = movers + (nh + ns) * 80;
        let starts = boxes + nb * 48;
        let lists = starts + (n * n + 1) * 2;
        // After the boxes comes the rock: nothing for a city, the seed and width of a canyon, or the towers in the sea.
        let end = lists + nl * 2; let g = |k: usize| f(d, end + k * 8);
        let rock = match u(d, 14) {
            0 => { assert!(d.len() == end); Kind::None }
            1 => { assert!(d.len() == end + 16); Kind::Canyon { seed: g(0).floor(), narrow: g(1) } }
            2 => { assert!((d.len() - end) % 64 == 0); Kind::Sea { towers: (0..(d.len() - end) / 64).map(|k| Tower::new(core::array::from_fn(|q| g(k * 8 + q)))).collect() } }
            _ => panic!(),
        };
        Level { d, off: u(d, 0) as i32, n: n as i32, winds, n_winds: nw, movers, n_helis: nh, n_movers: nh + ns, boxes, starts, lists, rock }
    }
    fn path(&self, at: usize) -> Path { let g = |k: usize| f(self.d, at + k * 8); Path { x: g(0), z: g(2), range: g(3), period: g(4), phase: g(5), along_x: g(6).0 != 0 } }
}
/// Where something flying back and forth is.
fn mover(h: &Path, t: F) -> (F, F) {
    let p = t / h.period + h.phase;
    let q = p - F::int(p.floor());
    let tri = if q.lt(c!(0.5)) { q * c!(4.0) - c!(1.0) } else { c!(3.0) - q * c!(4.0) };
    let o = tri * h.range;
    if h.along_x { (h.x + o, h.z + F(0)) } else { (h.x + F(0), h.z + o) }
}
/// A box close by. The first six are a little larger than the box, for ruling it out cheaply.
struct Near { x0: F, x1: F, y0: F, y1: F, z0: F, z1: F, x: F, y: F, z: F, hx: F, hy: F, hz: F, top: F, low: F, wide: F, deep: F }
#[derive(PartialEq, Clone, Copy)]
pub enum Phase { Falling, Opening, Open, Crashed }
pub struct Sim<'a> {
    l: &'a Level<'a>,
    pub x: F, pub y: F, pub z: F, vx: F, vy: F, vz: F, t: F,
    pub tick: u32, pub phase: Phase, pub height: F, pub on_roof: bool, pub landed: bool, pub land_t: F, pub ring: u32,
    trick: u8, trick_t: F, open_t: F, open_v: F,
    cell: (i32, i32), cell_x: (F, F), cell_z: (F, F), near: Vec<Near>, rock: Rock<'a>,
}
#[derive(Clone, Copy)]
pub struct Input { pub sx: F, pub sz: F, pub dive: bool, pub trick: u8 }

impl<'a> Sim<'a> {
    pub fn new(l: &'a Level<'a>) -> Self {
        let o = F(0);
        Sim { l, x: o, y: c!(820.0), z: c!(-4.0), vx: o, vy: o, vz: c!(5.0), t: o, tick: 0, phase: Phase::Falling, height: o, on_roof: false, landed: false, land_t: o, ring: 0, trick: 0, trick_t: o, open_t: o, open_v: o, cell: (i32::MAX, 0), cell_x: (o, o), cell_z: (o, o), near: Vec::new(), rock: Rock::new(&l.rock) }
    }
    pub fn step(&mut self, i: &Input, pull: Option<F>) {
        if self.phase == Phase::Crashed { return; }
        if i.trick != 0 && self.trick == 0 && self.phase == Phase::Falling && c!(2.1).lt(self.t) { self.trick = i.trick; self.trick_t = F(0); }
        match pull {
            Some(p) if self.phase == Phase::Falling => {
                let p = p.min(c!(1.0)).max(F(0));
                self.advance(TICK * p, i, i.dive);
                if self.phase == Phase::Falling { self.phase = Phase::Opening; self.trick = 0; self.open_t = F(0); self.open_v = self.vy; }
                self.advance(TICK * (c!(1.0) - p), i, false);
            }
            _ => self.advance(TICK, i, i.dive),
        }
        self.tick += 1;
    }
    fn advance(&mut self, dt: F, i: &Input, dive: bool) {
        if dt.le(F(0)) || self.phase == Phase::Crashed { return; }
        match self.phase {
            Phase::Opening => {
                let left = c!(0.35) - self.open_t;
                let d = dt.min(left);
                let a = (c!(-6.0) - self.open_v) / c!(0.35);
                self.y = self.y + (self.vy * d + c!(0.5) * a * d * d);
                self.vy = self.vy + a * d;
                self.open_t = self.open_t + d;
                self.travel(d, i.sx * c!(8.0), i.sz * c!(8.0), c!(3.0));
                self.collide();
                if self.phase == Phase::Crashed { return; }
                if left.le(dt) {
                    self.phase = Phase::Open; self.height = self.y;
                    let roof = self.below();
                    self.on_roof = c!(0.5).lt(roof) && (self.rock.strict() || (self.y - roof).lt(c!(40.0)));
                    self.advance(dt - d, i, false);
                }
            }
            Phase::Open => {
                self.vy = c!(-6.0);
                let floor = self.below() + c!(1.0);
                self.y = floor.max(self.y + self.vy * dt);
                if floor.lt(self.y) { self.glide(dt, i.sx * c!(8.0), i.sz * c!(8.0)); } else if !self.landed { self.touch_down(floor); }
            }
            _ => {
                let ratio = self.vy / if dive { c!(78.0) } else { c!(55.0) };
                self.vy = self.vy + c!(25.0).min(c!(-9.81) + c!(9.81) * ratio * ratio) * dt;
                self.y = self.y + self.vy * dt;
                let grip = c!(1.0).min(c!(0.35) + -self.vy / c!(45.0));
                let reach = match (dive, self.trick != 0) { (true, false) => c!(17.0), (true, true) => c!(8.5), (false, false) => c!(25.0), _ => c!(12.5) };
                let (wx, wz) = self.wind();
                self.travel(dt, i.sx * reach + wx, i.sz * reach + wz, c!(1.9) * grip);
                self.collide();
                if self.phase == Phase::Falling && self.trick != 0 {
                    self.trick_t = self.trick_t + dt;
                    if (if self.trick < 3 { c!(0.7) } else { c!(0.95) }).le(self.trick_t) { self.trick = 0; }
                }
            }
        }
    }
    fn wind(&self) -> (F, F) {
        for k in 0..self.l.n_winds {
            let at = self.l.winds + k * 32;
            if self.y.le(f(self.l.d, at)) && f(self.l.d, at + 8).lt(self.y) { return (f(self.l.d, at + 16), f(self.l.d, at + 24)); }
        }
        (F(0), F(0))
    }
    fn touch_down(&mut self, floor: F) {
        self.landed = true; self.land_t = self.t;
        if floor.lt(c!(1.5)) && !self.on_roof && self.height.le(c!(36.0)) {
            let (px, pz) = mover(&self.l.path(16), self.t);
            let (dx, dz) = (self.x - px, self.z - pz);
            let d = dx * dx + dz * dz;
            // The first squares whose root is not below 2.5, 5 and 8.
            self.ring = if d.lt(ROOT[0]) { 3 } else if d.lt(ROOT[1]) { 2 } else if d.lt(ROOT[2]) { 1 } else { 0 };
        }
    }
    fn travel(&mut self, dt: F, tx: F, tz: F, k: F) {
        self.vx = self.vx + (tx - self.vx) * k * dt;
        self.vz = self.vz + (tz - self.vz) * k * dt;
        self.x = self.x + self.vx * dt;
        self.z = self.z + self.vz * dt;
        self.t = self.t + dt;
    }
    fn glide(&mut self, dt: F, tx: F, tz: F) {
        let (x, z) = (self.x, self.z);
        self.look();
        let was = self.inside(x, z);
        self.travel(dt, tx, tz, c!(2.0));
        self.look();
        if !was && self.inside(self.x, self.z) {
            if !self.inside(self.x, z) { self.z = z; self.vz = F(0); }
            else if !self.inside(x, self.z) { self.x = x; self.vx = F(0); }
            else { self.x = x; self.z = z; self.vx = F(0); self.vz = F(0); }
        }
        self.look();
        let (hx, hz) = self.rock.hold(self.x, self.y, self.z, dt);
        if hx.0 != self.x.0 { self.x = hx; self.vx = F(0); }
        if hz.0 != self.z.0 { self.z = hz; self.vz = F(0); }
    }
    fn inside(&self, px: F, pz: F) -> bool {
        self.near.iter().any(|b| b.x0.lt(px) && px.lt(b.x1) && b.z0.lt(pz) && pz.lt(b.z1) && self.y.lt(b.top) && b.low.lt(self.y)
            && (px - b.x).abs().lt(b.wide) && (pz - b.z).abs().lt(b.deep))
    }
    /// Finds the square you are in. Only divides when you may have left the last one.
    fn look(&mut self) {
        if self.cell.0 != i32::MAX && self.cell_x.0.le(self.x) && self.x.lt(self.cell_x.1) && self.cell_z.0.le(self.z) && self.z.lt(self.cell_z.1) { return; }
        let (i, j) = ((self.x / c!(42.0)).floor(), (self.z / c!(42.0)).floor());
        if self.cell == (i, j) { return; } // on the line between two squares, where people who fly straight stay all the way down
        // Keep clear of the very edge, where the division itself decides.
        let inner = |k: i32| (F::int(k * 42) + c!(0.001), F::int(k * 42 + 42) - c!(0.001));
        self.cell = (i, j); self.cell_x = inner(i); self.cell_z = inner(j);
        let l = self.l; let (a, b) = (i + l.off, j + l.off);
        self.near.clear(); self.rock.enter(i, j);
        if a < 0 || b < 0 || a >= l.n || b >= l.n { return; }
        let k = l.starts + ((a * l.n + b) * 2) as usize;
        for m in u(l.d, k)..u(l.d, k + 2) {
            let at = l.boxes + u(l.d, l.lists + m * 2) * 48;
            let g = |k: usize| f(l.d, at + k * 8);
            let (x, y, z, hx, hy, hz) = (g(0), g(1), g(2), g(3), g(4), g(5));
            let m = c!(1.5);
            self.near.push(Near { x0: x - hx - m, x1: x + hx + m, y0: y - hy - m, y1: y + hy + m, z0: z - hz - m, z1: z + hz + m, x, y, z, hx, hy, hz, top: y + hy, low: y - hy - c!(2.0), wide: hx + c!(1.2), deep: hz + c!(1.2) });
        }
    }
    fn hit(&self, bx: F, bz: F, hx: F, dy: F, hz: F) -> bool {
        let dx = (self.x - bx).abs() - hx; if c!(0.6).le(dx) { return false; }
        let dz = (self.z - bz).abs() - hz; if c!(0.6).le(dz) { return false; }
        let (dx, dy, dz) = (dx.max(F(0)), dy.max(F(0)), dz.max(F(0)));
        (dx * dx + dy * dy + dz * dz).lt(ROOT[3])
    }
    fn collide(&mut self) {
        if self.y.le(c!(0.6)) { self.y = c!(0.6); self.phase = Phase::Crashed; return; }
        self.look();
        let l = self.l; let g = |at: usize, k: usize| f(l.d, at + k * 8);
        for b in &self.near {
            if b.y1.lt(self.y) || self.y.lt(b.y0) || self.x.lt(b.x0) || b.x1.lt(self.x) || self.z.lt(b.z0) || b.z1.lt(self.z) { continue; }
            let dy = (self.y - b.y).abs() - b.hy; if c!(0.6).le(dy) { continue; }
            if self.hit(b.x, b.z, b.hx, dy, b.hz) { self.phase = Phase::Crashed; return; }
        }
        for k in 0..l.n_movers {
            let at = l.movers + k * 80;
            let gone = (self.y - g(at, 1)).abs(); if k >= l.n_helis && c!(30.0).lt(gone) { continue; }
            let dy = gone - g(at, 8); if c!(0.6).le(dy) { continue; }
            let (px, pz) = mover(&l.path(at), self.t);
            if self.hit(px, pz, g(at, 7), dy, g(at, 9)) { self.phase = Phase::Crashed; return; }
        }
        if self.rock.hits(self.x, self.y, self.z) { self.phase = Phase::Crashed; }
    }
    fn below(&mut self) -> F {
        self.look();
        let mut top = self.rock.under(self.x, self.y, self.z);
        for b in &self.near {
            if b.top.le(self.y) && top.lt(b.top) && b.x0.lt(self.x) && self.x.lt(b.x1) && b.z0.lt(self.z) && self.z.lt(b.z1) && (self.x - b.x).abs().le(b.hx) && (self.z - b.z).abs().le(b.hz) { top = b.top; }
        }
        top
    }
}
include!("roots.rs");

/// Plays recorded moves: five bytes each, being ticks since the last, two directions, and dive and trick.
pub fn replay<'a>(l: &'a Level<'a>, moves: &[u8], pull_tick: u32, pull: F) -> Sim<'a> { play(l, moves, pull_tick, pull, false) }

/// How a jump counts in a race: whether they got down alive, when, and the seconds the target takes off. Same as `settle` in src/race.ts.
pub struct Finish { pub down: bool, pub time: F, pub off: u32, pub height: F }
pub fn finish(l: &Level, moves: &[u8], pull_tick: u32, pull: F) -> Finish {
    let s = play(l, moves, pull_tick, pull, true);
    if s.phase != Phase::Open || s.on_roof { return Finish { down: false, time: F(0), off: 0, height: F(0) }; }
    // Too high for the target: the rest is a straight ride down, so there is no need to play it.
    let time = if s.landed { s.land_t } else { s.t + (s.y - c!(1.0)).max(F(0)) / c!(6.0) };
    Finish { down: true, time, off: s.ring, height: s.height }
}
fn play<'a>(l: &'a Level<'a>, moves: &[u8], pull_tick: u32, pull: F, race: bool) -> Sim<'a> {
    assert!(moves.len() % 5 == 0);
    let mut s = Sim::new(l); let mut i = Input { sx: F(0), sz: F(0), dive: false, trick: 0 };
    let mut at = 0; let mut next = if moves.is_empty() { u32::MAX } else { u(moves, 0) as u32 };
    while s.tick < 7200 && s.phase != Phase::Crashed && !s.landed && !(race && s.phase == Phase::Open && c!(36.0).lt(s.height)) {
        while next <= s.tick {
            let side = |v: u8| F::int((v as i8).max(-127) as i32) / c!(127.0);
            i = Input { sx: side(moves[at + 2]), sz: side(moves[at + 3]), dive: moves[at + 4] & 1 == 1, trick: (moves[at + 4] >> 1).min(4) };
            at += 5; next = if at < moves.len() { next + u(moves, at) as u32 } else { u32::MAX };
        }
        let p = if s.tick == pull_tick { Some(pull) } else { None };
        s.step(&i, p);
    }
    s
}
