import { rng } from './city';

// Easy to hard. Every number that makes a level harder lives here.
type RGB = [number, number, number];
export interface Level {
  name: string; hint: string;
  goal: number;      // land with this many metres or fewer to open the next level
  seed: number;
  gap: number;       // half the width of the shaft
  bars: number;      // walkways to dodge
  cover: number;     // how far past the middle each walkway reaches
  moving: number;    // how many of them slide
  crane: boolean; helis: number;
  wind: number;      // strongest side wind, metres per second
  target: [range: number, period: number]; // how far and how fast the landing target slides
  // Weather and time of day
  haze: RGB; sunCol: RGB; sunDir: RGB; sun: number; sky: number; cloud: number; night: number;
  place?: 'canyon' | 'sea'; // somewhere other than a city; gap is then half the way between the rocks
  fog?: number;      // thicker air than usual out in the canyon or at sea
  photo: string; skyTint: RGB; // which sky photo, and how to colour it
}
export const LEVELS: Level[] = [
  { name: 'First Jump', hint: 'Follow the yellow rings.', goal: 40, seed: 11, gap: 17, bars: 2, cover: 0, moving: 0, crane: false, helis: 0, wind: 0, target: [0, 9], haze: [0.74, 0.83, 0.92], sunCol: [1, 0.95, 0.86], sunDir: [-0.5, -1.05, 0.36], sun: 10, sky: 1.05, cloud: 0.5, night: 0, photo: 'wide_street_01', skyTint: [1.15, 1.1, 1.05] },
  { name: 'Downtown', hint: 'More walkways, less room.', goal: 20, seed: 23, gap: 14, bars: 4, cover: 1, moving: 0, crane: true, helis: 0, wind: 2, target: [4, 10], haze: [0.82, 0.84, 0.84], sunCol: [1, 0.9, 0.74], sunDir: [-0.62, -0.66, 0.42], sun: 10, sky: 1, cloud: 0.62, night: 0, photo: 'furry_clouds', skyTint: [1.1, 1.05, 1] },
  { name: 'Rush Hour', hint: 'Mind the helicopter.', goal: 10, seed: 1, gap: 11, bars: 5, cover: 2, moving: 0, crane: true, helis: 3, wind: 3, target: [5, 9], haze: [0.84, 0.69, 0.62], sunCol: [1, 0.7, 0.4], sunDir: [-0.72, -0.48, 0.5], sun: 10, sky: 0.95, cloud: 0.6, night: 0.2, photo: 'the_sky_is_on_fire', skyTint: [1.3, 1, 0.8] },
  { name: 'Moving Parts', hint: 'Some walkways slide.', goal: 6, seed: 37, gap: 10.5, bars: 6, cover: 2, moving: 3, crane: true, helis: 3, wind: 3.5, target: [5, 7], haze: [0.56, 0.61, 0.66], sunCol: [0.8, 0.86, 0.95], sunDir: [0.4, -0.85, 0.34], sun: 1.6, sky: 1.05, cloud: 0.95, night: 0.35, photo: 'furry_clouds', skyTint: [0.6, 0.62, 0.66] },
  { name: 'Last Second', hint: 'Nobody will blame you.', goal: 3, seed: 58, gap: 9.5, bars: 7, cover: 2, moving: 4, crane: true, helis: 3, wind: 2.5, target: [5, 5.5], haze: [0.6, 0.38, 0.42], sunCol: [1, 0.5, 0.36], sunDir: [0.66, -0.42, 0.62], sun: 1.9, sky: 0.8, cloud: 0.55, night: 1, photo: 'sunset_jhbcentral', skyTint: [0.55, 0.42, 0.5] },
];

export const CANYON: Level = { name: 'Red Canyon', hint: 'The walls bend. Follow the rings down.', place: 'canyon', goal: 20, seed: 7, gap: 17, bars: 7, cover: 1, moving: 0, crane: false, helis: 1, wind: 2, target: [6, 9], haze: [0.8, 0.72, 0.64], sunCol: [1, 0.93, 0.82], sunDir: [-0.1, -1, 0.34], sun: 10, sky: 1.05, cloud: 0.35, night: 0, photo: 'goegap', skyTint: [1.05, 1, 0.98] };
export const CANYONS: Level[] = [
  { ...CANYON, name: 'Dry River', hint: 'A wide canyon. Follow the rings.', goal: 40, seed: 3, gap: 21, bars: 3, cover: 0, helis: 0, wind: 0, target: [0, 9], haze: [0.8, 0.78, 0.74] },
  CANYON,
  { ...CANYON, name: 'Echo Gorge', hint: 'A helicopter is down there with you.', goal: 10, seed: 2, gap: 15, bars: 7, helis: 2, wind: 3, target: [6, 8], haze: [0.86, 0.6, 0.44], sunCol: [1, 0.7, 0.42], sunDir: [-0.2, -0.8, 0.5], sky: 0.95, cloud: 0.5, night: 0.15, photo: 'the_sky_is_on_fire', skyTint: [1.25, 1, 0.85] },
  { ...CANYON, name: 'Dust Storm', hint: 'You see each bridge late.', goal: 6, seed: 8, gap: 15, bars: 7, cover: 1, helis: 3, wind: 4, target: [6, 7], haze: [0.66, 0.49, 0.34], sunCol: [1, 0.78, 0.52], sun: 3.4, sky: 0.9, cloud: 0.8, night: 0.2, fog: 0.0011, photo: 'furry_clouds', skyTint: [1.05, 0.78, 0.54] },
  { ...CANYON, name: 'Night Crack', hint: 'Narrow, dark and full of rope.', goal: 3, seed: 3, gap: 13, bars: 8, cover: 1, helis: 3, wind: 3, target: [6, 6], haze: [0.2, 0.22, 0.34], sunCol: [0.62, 0.74, 1], sunDir: [-0.12, -1, 0.3], sun: 2.6, sky: 0.7, cloud: 0.4, night: 0.8, photo: 'sunset_jhbcentral', skyTint: [0.3, 0.34, 0.55] },
];

export const SEA: Level = { name: 'Sea Towers', hint: 'Land on the floating deck, or get wet.', place: 'sea', goal: 20, seed: 21, gap: 19, bars: 6, cover: 1, moving: 0, crane: false, helis: 1, wind: 2.5, target: [7, 11], haze: [0.7, 0.82, 0.9], sunCol: [1, 0.96, 0.88], sunDir: [-0.42, -1, 0.5], sun: 10, sky: 1.05, cloud: 0.3, night: 0, photo: 'kloofendal_48d', skyTint: [1.05, 1.05, 1.05] };
export const SEAS: Level[] = [
  { ...SEA, name: 'Calm Water', hint: 'Plenty of room. Follow the rings.', goal: 40, seed: 4, gap: 24, bars: 3, cover: 0, helis: 0, wind: 0, target: [0, 9] },
  SEA,
  { ...SEA, name: 'Golden Hour', hint: 'Mind the helicopter between the rocks.', goal: 10, seed: 9, gap: 17, bars: 6, helis: 2, wind: 3, target: [7, 9], haze: [0.88, 0.68, 0.54], sunCol: [1, 0.72, 0.42], sunDir: [-0.6, -0.55, 0.5], sky: 0.95, cloud: 0.5, night: 0.15, photo: 'the_sky_is_on_fire', skyTint: [1.25, 1, 0.85] },
  { ...SEA, name: 'Storm Front', hint: 'Strong wind. Steer against it.', goal: 6, seed: 15, gap: 17, bars: 6, cover: 2, helis: 3, wind: 4.5, target: [7, 7.5], haze: [0.46, 0.52, 0.56], sunCol: [0.8, 0.88, 0.96], sun: 1.6, sky: 0.95, cloud: 0.95, night: 0.3, fog: 0.0008, photo: 'furry_clouds', skyTint: [0.5, 0.55, 0.6] },
  { ...SEA, name: 'Full Moon', hint: 'Black water. Trust the rings.', goal: 3, seed: 1, gap: 16, bars: 7, cover: 1, helis: 3, wind: 3, target: [7, 6], haze: [0.16, 0.21, 0.33], sunCol: [0.62, 0.74, 1], sun: 2.6, sky: 0.7, cloud: 0.4, night: 0.8, photo: 'sunset_jhbcentral', skyTint: [0.26, 0.32, 0.55] },
];

/** The hand-made levels of each place, easy to hard. Where they sit on the climb is in ladder.ts. */
export const PLACES = [{ name: 'City', levels: LEVELS }, { name: 'Canyon', levels: CANYONS }, { name: 'Sea', levels: SEAS }];
/** The levels friends can race on, numbered as in the referee contract on Stellar: five of each place. */
export const RACES: Level[] = PLACES.flatMap(p => p.levels);
export const DAILY = -1;

/** Days since 1970, in world time, so everybody gets the same jump on the same day. */
export const today = (ms = Date.now()) => Math.floor(ms / 86400000);
/** A new city, weather and wind every day. The same day always gives the same one. */
export function dailyLevel(day: number): Level {
  if (day % 3 === 0) { const r = rng(day * 7919 + 5); return { ...CANYON, name: 'Daily Jump', goal: 0, hint: 'A new canyon today.', seed: 5000 + day, gap: 17.5 + r() * 2.5, bars: 6 + Math.floor(r() * 2), wind: 1 + r() * 1.5, target: [4 + r() * 4, 6 + r() * 4] }; }
  if (day % 3 === 2) { const r = rng(day * 7919 + 5); return { ...SEA, name: 'Daily Jump', goal: 0, hint: 'New towers in the sea today.', seed: 5000 + day, gap: 18.5 + r() * 2.5, bars: 5 + Math.floor(r() * 2), wind: 1 + r() * 2, target: [5 + r() * 4, 8 + r() * 4] }; }
  const r = rng(day * 7919 + 5), look = LEVELS[Math.floor(r() * LEVELS.length)], moving = Math.floor(r() * 3);
  const wind = 1.5 + Math.floor(r() * 4) * 0.8, gap = 11.5 + r() * 3.5, bars = 4 + Math.floor(r() * 3);
  return { ...look, name: 'Daily Jump', hint: wind > 3.5 ? 'Strong winds today.' : moving > 1 ? 'Walkways are sliding today.' : bars > 5 ? 'A crowded sky today.' : 'One city a day. Same for everyone.', goal: 0, seed: 5000 + day, gap, bars, cover: r() < 0.5 ? 1 : 2, moving, crane: r() < 0.8, helis: 3, wind, target: [3 + r() * 3, 6 + r() * 4] };
}
