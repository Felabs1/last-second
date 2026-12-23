import { makeCity, moverAt } from './city';
import '@fontsource/kanit/latin-500.css';
import '@fontsource/kanit/latin-700.css';
import '@fontsource/kanit/latin-800-italic.css';
import '@fontsource/kanit/latin-900-italic.css';
import { boardOf, dangers, hardness, LAST, levelAt, lowGoal, numberOf, PASS, RACE_LEVELS, raceLevel, starsFor, titleOf, type Place } from './ladder';
import { DAILY, today } from './levels';
import * as mine from './progress';
import * as menu from './menu';
import { EXTRA, lesson, PULL_AT, struck, WENT_WRONG } from './coach';
import { ending, final as finalTime, makeBots, settle, standings, trim, type Ending, type Rival, type Standing } from './race';
import { onScreen, SUITS } from './rivals';
import { Sim, START_Y, TARGET_MAX, TICK, TRICKS, turned, type Input, type Recording } from './sim';
import { board, cleanName, flush, lastName, submit, write, type Board, type Row } from './scores';
import { Smooth } from './smooth';
import { makeEngine, makeWorld, SHARP } from './world';
import { Sound } from './audio';
import { Controls } from './input';
import { Outside } from './outside';
import * as friends from './friends';
import type { Tape } from '../server/races';
import { drawCode } from './code';
import { Film } from './film';
import { addMatches } from './matches';
import { complete, onMissing } from './load';
import { Vector3 } from '@babylonjs/core/Maths/math.vector';

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const canvas = $<HTMLCanvasElement>('view');
const engine = makeEngine(canvas), sound = new Sound();
const store = { get: (k: string) => { try { return Number(localStorage.getItem('ls.' + k)) || 0; } catch { return 0; } }, set: (k: string, v: number) => { try { localStorage.setItem('ls.' + k, String(v)); } catch { /* private mode */ } } };
const smooth = new Smooth(SHARP.length, store.get('sharp') - 1, k => { engine.setHardwareScalingLevel(1 / Math.min(devicePixelRatio || 1, SHARP[k])); store.set('sharp', k); }); // starts one step sharper than last time, in case the phone was only hot
let lv = mine.front(), day = today(); // the level you are on
const rules = (k: number) => levelAt(k, day), bestKey = (k: number) => menu.bestKey(k, day);
const outfit = () => ({ cloth: mine.worn('chute').cloth, suit: mine.worn('suit').file });
let city = makeCity(rules(lv)), world = makeWorld(engine, city, rules(lv), outfit()), dressed = JSON.stringify(outfit());
const calm = matchMedia('(prefers-reduced-motion: reduce)');

type Screen = 'door' | 'map' | 'locker' | 'help' | 'load' | 'ready' | 'fall' | 'land' | 'result' | 'board' | 'friend' | 'replay';
/** Screens with a picture behind them instead of the game. */
const COVERED = new Set<Screen>(['door', 'map', 'locker', 'help', 'load', 'board', 'friend']), touch = matchMedia('(pointer: coarse)').matches;
let screen: Screen = 'door';
let sim = new Sim(city), acc = 0, pullAt: number | null = null, pullSim: number | null = null, last = performance.now();
let slow = 1, focus = 0, clock = 0, since = 0, shake = 0, jumpT = 0, landT = 0;
const outside = new Outside();
let pitch = 0.5, roll = 0, fov = 1.1, back = 1.5, lean = 0, diveAmt = 0;
let bot: ((s: Sim) => { input: Input; pull: boolean }) | null = null;

// A race: the same jump, with rivals falling beside you. First one down alive wins.
let racing = false, rivals: Rival[] = [], counted = 0, spare = 0, news = '', newsAt = -9;
const setRacing = (on: boolean) => { racing = on; document.body.classList.toggle('racing', on); };

// A race against a friend: their recorded jump beside you, and one try.
let duel: { view: friends.View; secret: string; going: boolean; rec: Recording | null } | null = null;

// A finished race being watched again.
let reel: { tape: Tape & { real: boolean }; rivals: Rival[]; film: Film | null; me: 'a' | 'b' | null; back: () => void } | null = null;

let best = store.get(bestKey(lv)), streak = store.get('streak');

const landed = () => screen === 'result' || screen === 'friend' && sim.tick > 0; // the friend screen can open over a landing
const show = (s: Screen) => { sound.music(COVERED.has(s) && s !== 'load'); screen = s; since = 0; document.body.dataset.screen = s; };
const pop = (text: string) => $('pop').animate([{ opacity: 0, transform: 'scale(.7)' }, { opacity: 1, transform: 'scale(1)', offset: 0.18 }, { opacity: 1, offset: 0.6 }, { opacity: 0, transform: 'scale(1.12)' }], { duration: 750, easing: 'ease-out' }) && ($('pop').textContent = text);

const passed = (n: number) => n === DAILY || !!(mine.stars(n) & PASS);
/** Leaves whatever was going on and goes back to the first screen, with the level you are up to made ready behind it. */
function home() { leave(); enter(mine.front()); menu.home(today()); show('door'); void checkRaces(); }
function leave() { duel = reel = null; $('hud').hidden = false; daring = waiting = false; if (location.search || location.hash) history.replaceState(null, '', location.pathname); }
const openMap = (n?: number) => { leave(); menu.openMap(n); show('map'); };
/** Goes to a level, whether or not it is unlocked. */
function enter(k: number) {
  const newDay = k === DAILY && day !== today(), wear = JSON.stringify(outfit()); if (newDay) day = today();
  if (k !== lv || newDay || wear !== dressed || !complete(world.scene)) {
    lv = k; dressed = wear; world.scene.dispose();
    city = makeCity(rules(k)); world = makeWorld(engine, city, rules(k), outfit()); best = store.get(bestKey(k)); waiting = false; whenReady();
  }
  setRacing(false); rivals = []; if (world.hasCrew) world.crew().hide();
  sim = new Sim(city); acc = 0; focus = 0; shake = 0; outside.reset(); world.room(0, 0, 0); world.people([]); world.canopy.hide(); world.plane.setEnabled(true); world.plane.position.set(0, START_Y, -4);
}

// Never drop anyone into a city that is still loading, or that did not all arrive.
let readyFor: unknown = null, waiting = false;
function whenReady() {
  const scene = world.scene; readyFor = null; $('trouble').hidden = true;
  onMissing(scene, () => {
    if (scene !== world.scene) return; const was = waiting; waiting = false; reel = null; $('trouble').hidden = false; const text = $('trouble').textContent!;
    if (duel?.going) { duel.going = false; dareScreen(duel.view, text); } else if (was && daring) void openFriends(text); else if (was) { menu.home(today()); show('door'); }
  });
  scene.executeWhenReady(() => { if (scene !== world.scene || !complete(scene)) return; readyFor = scene; if (waiting) { waiting = false; if (reel) rollFilm(); else jump(); } }, true);
}
/** What you are about to jump into, shown while it loads. */
function loading() { const l = rules(lv); $('loadName').textContent = lv === DAILY || l.name === titleOf(lv) ? titleOf(lv) : `${titleOf(lv)}, ${l.name}`; $('loadStars').hidden = lv === DAILY || racing; menu.starList($('loadStars'), l.goal, mine.stars(lv)); $('loadText').textContent = racing ? 'First one down wins.' : dangers(l); waiting = true; if (screen !== 'load') show('load'); }
const play = (k: number, race = false) => { leave(); enter(k); setRacing(race); jump(); };
function jump() {
  sound.start();
  if (!complete(world.scene)) { const r = racing; enter(lv); setRacing(r); }
  if (racing && !world.hasCrew) { world.crew(); whenReady(); }
  if (readyFor !== world.scene) { loading(); return; }
  if (duel?.going && !duel.rec) { loading(); waiting = false; void useTry(); return; } // only once everything has loaded
  sim = new Sim(city); acc = spare = 0; pullAt = pullSim = null; outside.reset(); world.room(0, 0, 0); world.people([]); slow = 1; focus = 0; jumpT = landT = 0; back = 2.1; shake = 0; pitch = 0.5; roll = 0;
  world.canopy.hide(); world.plane.setEnabled(true); world.plane.position.set(0, START_Y, -4); (document.activeElement as HTMLElement | null)?.blur();
  if (world.hasCrew) world.crew().hide(); if (!racing) { drop(); return; }
  rivals = duel?.rec ? [{ name: duel.view.a.name, suit: 0, rec: duel.rec, end: duel.view.a.end }] : makeBots(city, Math.floor(Math.random() * 1e6), lv === DAILY ? 2 : hardness(lv) * 4); world.crew().ready(city, rivals); news = ''; was.length = counted = 0; show('ready');
}
function drop() { controls.settle(); show('fall'); }
function press(at: number, how: 'touch' | 'mouse' | 'key') {
  if (screen === 'door') { if (how === 'key') play(mine.front()); }
  else if (screen === 'fall' && jumpT > 0.6 && how !== 'touch') pullAt ??= at;
  else if (screen === 'result' && since > 0.45 && !decided && !(daring && run)) { if (onward) next(); else jump(); }
}
const controls = new Controls(canvas, press);
let daring = false; // you set out to make a jump for a friend
let decided = false; // a friend race just ended here, so a stray click must not hurry it away
let onward = false; // this landing opened the next level
const next = () => play(lv + 1, racing);
const solo = () => { setRacing(false); jump(); };
const on = (id: string, does: () => void) => $(id).addEventListener('click', does);
document.querySelectorAll('.home').forEach(b => b.addEventListener('click', home));
on('jump', () => play(mine.front())); on('toMap', () => openMap()); on('toDaily', () => play(DAILY)); on('race', () => play(mine.front(), true)); on('rankCard', () => openLocker()); on('toLocker', () => openLocker()); on('toHelp', () => show('help'));
on('iplay', () => play(menu.pickedLevel())); on('ibots', () => play(menu.pickedLevel(), true)); on('iscores', () => void openBoard(boardOf(menu.pickedLevel(), day)));
on('again', () => { if (duel?.rec) { duel = null; setRacing(false); } decided = false; jump(); }); on('next', next); on('menu', () => lv === DAILY ? openMap() : openMap(lv)); on('skip', () => { mine.skip(lv); openMap(); });
const openLocker = () => { menu.locker(() => { /* put on before the next jump */ }); show('locker'); };
$('pull').addEventListener('pointerdown', e => { e.preventDefault(); if (screen === 'fall' && jumpT > 0.6) pullAt ??= e.timeStamp; });
const hush = (m: boolean) => { sound.mute(m); $('mute').setAttribute('aria-label', m ? 'Turn sound on' : 'Turn sound off'); $('mute').setAttribute('aria-pressed', String(m)); };
$('mute').addEventListener('click', () => { hush(!sound.muted); $('mute').blur(); try { localStorage.setItem('ls.hush', sound.muted ? '1' : ''); } catch { /* private window */ } });
try { hush(localStorage.getItem('ls.hush') === '1'); } catch { /* private window */ }
// Browsers keep a page silent until you touch it, so the menu music comes in with the first tap or key.
sound.start(); for (const e of ['pointerup', 'keydown'] as const) addEventListener(e, () => sound.start(), { capture: true });

let run: { board: string; rec: Recording; points: number; metres: number } | null = null; // the last good landing, ready for the scoreboard
let shown = DAILY; // whose scores are on screen
function showBoard(b: Board | null, id: string, me = '') {
  const n = numberOf(id)!, name = titleOf(n); shown = n; $('blevel').textContent = titleOf(n === DAILY ? Math.max(1, lv) : n); $('bday').setAttribute('aria-pressed', String(n === DAILY)); $('blevel').setAttribute('aria-pressed', String(n !== DAILY)); $('btitle').textContent = b?.place ? `You are number ${b.place}` : name; const list = $('rows'); list.replaceChildren();
  const row = (cells: string[], cls = '') => { const li = document.createElement('li'); li.className = cls; for (const c of cells) { const s = document.createElement('span'); s.textContent = c; li.append(s); } list.append(li); };
  if (!b) row(['Loading'], 'none'); else if (!b.rows.length) row(['Nobody yet. Be the first.'], 'none');
  b?.rows.forEach((r, k) => row([String(k + 1), r.name, r.points.toLocaleString(), r.metres.toFixed(1) + ' m'], me && r.name.toLowerCase() === me.toLowerCase() ? 'me' : ''));
  $('bnote').textContent = !b ? '' : (b.place ? name + '. ' : '') + (b.shared ? '' : 'Scores on this device only. They are shared once you are online.'); if (screen !== 'board') show('board');
}
async function openBoard(id: string) { showBoard(null, id); const b = await board(id); if (screen === 'board') showBoard(b, id, lastName()); }
on('scores', () => void openBoard(boardOf(DAILY, day = today()))); on('bday', () => void openBoard(boardOf(DAILY, day))); on('blevel', () => { if (shown === DAILY) void openBoard(boardOf(Math.max(1, lv), day)); });
on('bjump', () => { if (mine.unlocked(shown)) play(shown); else openMap(shown); });
on('save', () => { if (lastName()) void saveScore(lastName()); else { $('sign').hidden = false; $('save').hidden = true; $('name').focus(); } });
$('sign').addEventListener('submit', e => { e.preventDefault(); const box = $<HTMLInputElement>('name'), name = cleanName(box.value); if (!name) { box.focus(); return; } box.blur(); void saveScore(name); });
async function saveScore(name: string) {
  const good = run; if (!good) return; run = null; $('sign').hidden = $('save').hidden = true; const row: Row = { name, points: good.points, metres: good.metres }; showBoard(null, good.board);
  const b = await submit(good.board, name, row, good.rec); if (screen === 'board') showBoard(b, good.board, name);
}

function finish() {
  onward = decided = false; run = null; for (const id of ['goal', 'detail']) $(id).textContent = ''; for (const id of ['won', 'gift', 'toward2', 'proof', 'skip', 'sign']) $(id).hidden = true;
  const l = rules(lv), ok = sim.phase === 'open' && !sim.onRoof, h = sim.height ?? 0, mineToClimb = lv !== DAILY && mine.unlocked(lv);
  if (ok) {
    streak++; const was = best, record = !best || h < best; if (record) { best = h; store.set(bestKey(lv), best); } if (lv === DAILY) mine.playedDaily(day);
    $('verdict').textContent = h < 2 ? 'Unbelievable.' : h < 5 ? 'Way too close.' : h < 15 || mineToClimb && h <= lowGoal(l.goal) ? 'That was brave.' : mineToClimb && h <= l.goal ? 'You made it.' : h < 50 ? 'You can go lower.' : 'Far too early.';
    $('metres').textContent = h.toFixed(1) + ' m';
    const points = sim.points(); run = { board: boardOf(lv, day), rec: structuredClone(sim.rec), points, metres: h };
    $('detail').textContent = [`${points.toLocaleString()} points${sim.ring ? `, ${['', 'on target x1.5', 'close to the middle x2', 'bullseye x3'][sim.ring]}` : ''}.`, record && was ? `New best, ${(was - h).toFixed(1)} m lower.` : '', streak > 2 ? `${streak} safe landings in a row.` : ''].filter(Boolean).join(' ');
    if (mineToClimb) {
      const got = starsFor(l.goal, h, sim.ring), prize = mine.earn(lv, got); onward = !!(got & PASS) && lv < LAST;
      if (!racing) { menu.starList($('won'), l.goal, got); $('won').hidden = false; [...$('won').children].forEach((c, k) => { if (got & 1 << k) { (c as HTMLElement).style.setProperty('--wait', `${0.25 + k * 0.28}s`); setTimeout(() => { if (screen === 'result') sound.coin(3 + k * 4); }, 330 + k * 280); } }); }
      if (!got) { $('verdict').textContent = 'Safe, but too early.'; $('goal').textContent = `Open below ${l.goal} m to pass this level.`; mine.fail(lv); }
      if (prize.gear.length) { const g = prize.gear[0], text = document.createElement('span'), put = document.createElement('button'); text.textContent = `You won the ${menu.gearName(g).toLowerCase()}!`; put.type = 'button'; put.className = 'pill'; put.textContent = 'Wear it'; put.addEventListener('click', () => { mine.wear(g); put.textContent = 'Wearing it'; put.disabled = true; }); $('gift').replaceChildren(menu.gearPicture(g), text, put); $('gift').hidden = false; }
      else if (prize.opened && !racing) menu.toward($('toward2'));
    }
  } else {
    const lost = streak; streak = 0; mine.fail(lv); const w = WENT_WRONG[struck(sim, city)];
    $('verdict').textContent = sim.onRoof ? city.land ? 'Only the canyon floor counts.' : city.isles ? 'Only the sea and the deck count.' : 'Only the street counts.' : w.title;
    $('metres').textContent = sim.onRoof ? city.land ? 'Desert' : city.isles ? 'Rock top' : 'Rooftop' : 'Splat';
    $('goal').textContent = sim.onRoof ? 'Stay in the gap until you are past the tops, then open.' : w.tip; if (lost > 2) $('detail').textContent = `That ends ${lost} safe landings in a row.`;
  }
  $('finish').hidden = !racing; if (racing) { if (duel?.rec) duelResult(duel); else raceResult(ending(sim)); }
  const practice = duel && !duel.rec ? duel : null; if (duel) onward = false;
  $('dare').hidden = !practice && !(daring && run); $('dareText').textContent = practice ? `Race ${practice.view.a.name}` : 'Make the link'; 
  $('save').hidden = !run || racing || !!practice || daring; $<HTMLInputElement>('name').value = lastName();
  $('skip').hidden = !mine.maySkip(lv) || !!duel || daring; if (daring) onward = false;
  $('againText').textContent = practice ? 'Practise again' : racing && !decided ? 'Race again' : ok ? 'Jump again' : 'Try again'; $('next').hidden = !onward; $('again').classList.toggle('quiet', onward || !!practice || decided || daring && !!run); if (daring && !run) $('goal').textContent = 'Land alive to get a link for your friend.';
  store.set('streak', streak); show('result');
}

const NTH = ['', '1st', '2nd', '3rd', '4th'];
function raceResult(end: Ending) {
  const table = standings(end, rivals), me = table.find(r => r.you)!, alive = me.end.time !== null; if (alive && me.place === 1) store.set('wins', store.get('wins') + 1);
  $('metres').textContent = alive ? NTH[me.place] : 'Out'; const wins = store.get('wins');
  const first = Math.min(...table.map(r => r.end.time ?? Infinity)), top = table[0], stolen = top.end.time !== null && top.end.time > first; // somebody else touched down before the winner
  $('verdict').textContent = !alive ? $('verdict').textContent : me.place === 1 ? stolen ? 'You stole it on the target!' : 'You won the race!' : stolen && me.end.time === first ? `${top.name} stole it on the target.` : me.end.metres! > 40 ? 'You opened too early.' : !me.end.off ? 'Hit the target to save time.' : 'Open lower, dive longer.';
  $('detail').textContent = me.place === 1 && alive && wins > 1 ? `That is ${wins} races won.` : '';
  times('finish', table);
}
/** Who opened where, and how fast they were down. */
function times(list: string, table: Standing[]) {
  const line = (cells: string[], cls: string) => { const li = document.createElement('li'); li.className = cls; for (const c of cells) { const q = document.createElement('span'); q.textContent = c; li.append(q); } return li; };
  $(list).replaceChildren(line(['', '', 'Opened', 'Target', 'Time'], 'head'), ...table.map(r => line(r.end.time === null ? ['', r.name, '', '', 'Out'] : [String(r.place), r.name, `${r.end.metres!.toFixed(1)} m`, r.end.off ? `−${r.end.off} s` : '', `${finalTime(r.end).toFixed(2)} s`], r.you ? 'me' : '')));
}

// ---- Friends ----
/** One screen for everything about friend races. Whatever is left out is hidden. */
function panel(o: { title: string; text?: string; note?: string; name?: boolean; link?: string; view?: friends.View; me?: 'a' | 'b'; how?: boolean; why?: boolean; wide?: boolean; place?: Place; go?: [string, () => void]; also?: [string, () => void] }) {
  $('ftitle').textContent = o.title; $('ftext').textContent = o.text ?? ''; $('fnote').textContent = o.note ?? ''; $('fsign').hidden = !o.name; $('fhow').hidden = !o.how; $('fwhy').hidden = !o.why; $('fplaces').hidden = !o.place; for (const b of $('fplaces').querySelectorAll('button')) b.setAttribute('aria-pressed', String(b.dataset.place === o.place)); $('friend').classList.toggle('wide', !!o.wide); if (o.name) $<HTMLInputElement>('fname').value ||= lastName();
  $('qr').hidden = !o.link; if (o.link) drawCode($('qr'), o.link); const v = o.view, end = v?.b?.end; $('frows').hidden = !v;
  if (v) times('frows', [{ name: o.me === 'a' ? 'You' : v.a.name, end: v.a.end, you: o.me === 'a', place: end && finalTime(end) < finalTime(v.a.end) ? 2 : 1 }, ...(end ? [{ name: o.me === 'b' ? 'You' : v.b!.name, end, you: o.me === 'b', place: finalTime(end) < finalTime(v.a.end) ? 1 : finalTime(end) > finalTime(v.a.end) ? 2 : 1 }] : [])].sort((p, q) => p.place - q.place));
  proof('fproof', v ?? null); for (const [id, b] of [['fgo', o.go], ['falso', o.also]] as const) { const el = $<HTMLButtonElement>(id); el.hidden = !b; el.disabled = false; if (b) { el.textContent = b[0]; el.onclick = b[1]; } }
  if (screen !== 'friend') show('friend');
}
/** The referee's word, once it is in. */
function proof(id: string, v: friends.View | null, trouble = '') {
  const p = $(id), failed = !!v?.failed; p.hidden = !v || v.state !== 'over' || !v.b; if (p.hidden) return; if (failed) trouble = 'The referee could not judge this one, so this is only what the game saw. Race again to settle it.';
  const done = v!.checked, title = document.createElement('b'), text = document.createElement('span'); p.classList.toggle('done', done); p.classList.toggle('stuck', !!trouble);
  title.textContent = failed ? 'Not confirmed' : trouble ? 'Not checked yet' : done ? 'Confirmed on Stellar' : 'The referee is replaying both jumps';
  text.textContent = trouble || (!done ? 'It runs on Stellar. This takes a few seconds.' : v!.b!.end ? 'The referee replayed both jumps. Nobody can fake a time, not even us.' : 'The time ran out, so the referee closed the race.');
  p.replaceChildren(document.createElement('i'), title, text);
  if (v!.proof) {
    const a = document.createElement('a'), w = document.createElement('button'), row = document.createElement('div'); a.href = v!.proof; a.target = '_blank'; a.rel = 'noopener'; a.textContent = 'See the proof'; w.type = 'button'; w.textContent = 'Watch the race'; a.className = w.className = 'pill'; row.className = 'row';
    const me = friends.mine(v!.code)?.me ?? null; w.onclick = () => void watchRace(v!.code, me, () => { leave(); outcome(v!, me ?? 'b'); }); if (v!.b!.end) row.append(w); row.append(a); p.append(row);
  }
}
let watching = 0;
/** Looks again every few seconds while the same thing is on screen. */
function watch(code: string, seen: (v: friends.View) => boolean) {
  const me = ++watching, at = screen; const again = (wait: number) => setTimeout(async () => { if (me !== watching || screen !== at) return; const r = document.hidden ? null : await friends.look(code); if (me !== watching || screen !== at) return; if (!r?.ok || !seen(r.data)) again(r?.ok ? 3000 : 6000); }, wait); again(2500);
}
const WHY: Record<string, string> = { offline: 'Could not reach the game. Check your connection, then try again.', taken: 'Somebody else already took this dare.', used: 'You have used your one try.', late: 'This dare has run out.', link: 'Part of the link is missing. Ask for it again.', yourself: 'This is your own dare. Send it to a friend.', 'No such race': 'This link does not lead to a race.' };
const why = (w: string) => WHY[w] ?? 'That did not work. Try again.';

/** After a landing: make it a race, and hand over the link. */
async function makeDare() {
  const good = run, level = RACE_LEVELS.indexOf(lv); if (!good || level < 0) return; daring = false;
  if (!lastName()) { panel({ title: 'Race a friend', text: 'What is your name? It is shown with the race, to anyone who watches it.', name: true, go: ['Make the link', () => { const n = cleanName($<HTMLInputElement>('fname').value); if (!n) { $('fname').focus(); return; } write('name', n); void makeDare(); }] }); $('fname').focus(); return; }
  panel({ title: 'Making your link' }); const r = await friends.dare(level, lastName(), good.rec); if (screen !== 'friend') return;
  if (r.ok) invite(r.data); else panel({ title: 'No link yet', text: why(r.why), go: ['Try again', () => void makeDare()] });
}
function invite(v: friends.View) {
  const m = friends.mine(v.code)!, url = friends.link(m), here = /^(localhost$|127\.|\[::1\])|\.localhost$/.test(location.hostname);
  if (v.state !== 'open') { outcome(v, 'a'); return; }
  const copy = async () => { try { await navigator.clipboard.writeText(url); $('fnote').textContent = 'Copied.'; } catch { prompt('Copy this link', url); } }, share = async () => { try { await navigator.share({ title: 'Last Second', text: `${v.a.name} dares you to beat this jump. You get one try.`, url }); } catch { /* they changed their mind */ } }, can = 'share' in navigator;
  panel({ title: 'Send this to one friend', text: `They get one try to beat your ${finalTime(v.a.end).toFixed(2)} s, any time in the next ${left(v.closes)}.`, link: url, go: can ? ['Share', () => void share()] : ['Copy link', () => void copy()], also: can ? ['Copy link', () => void copy()] : undefined, note: here ? 'The game is not online yet, so this link only opens on this computer.' : '' });
  watch(v.code, n => { if (n.state === 'open') return false; outcome(n, 'a'); return true; });
}
const left = (until: number) => { const m = Math.max(1, Math.round((until - Date.now()) / 60000)); return m >= 90 ? `${Math.round(m / 60)} hours` : `${m} minute${m > 1 ? 's' : ''}`; };
const where = (v: { level: number }) => { const n = RACE_LEVELS[v.level]; return `${titleOf(n)}, ${rules(n).name}`; };
/** How a race stands or ended. */
function outcome(v: friends.View, me: 'a' | 'b') {
  if (v.state === 'over') friends.update(v.code, { seen: true, over: v.checked || !v.b });
  panel({ title: friends.story(v, me), text: v.state === 'jumping' ? me === 'a' ? 'The result will show here.' : `If you do not land within ${left(v.closes)}, ${v.a.name} wins.` : where(v), view: v, me, go: v.state === 'over' && mine.unlocked(RACE_LEVELS[v.level]) ? ['Jump here', () => play(RACE_LEVELS[v.level])] : undefined });
  if (v.state === 'jumping' || v.state === 'over' && v.b && !v.checked && !v.failed) watch(v.code, n => { if (n.state === v.state && n.checked === v.checked && n.failed === v.failed) return false; outcome(n, me); return true; });
}

/** What you see when a friend's link brings you here. */
function dareScreen(v: friends.View, trouble = '') {
  const l = rules(RACE_LEVELS[v.level]), who = v.a.name; setRacing(false);
  panel({ title: `${who} dares you`, text: `Get down faster on ${l.name}. You get one try, and a referee on Stellar decides who won.`, view: v, me: 'b', name: true, how: true, note: trouble, go: [`Race ${who}`, () => { const n = cleanName($<HTMLInputElement>('fname').value); if (!n) { $('fname').focus(); return; } write('name', n); goRace(); }], also: ['Practise', solo] });
}
function goRace() {
  if (!duel) return; if (!lastName()) { dareScreen(duel.view); $('fname').focus(); return; } duel.going = true; if (screen !== 'friend') dareScreen(duel.view); setRacing(true); jump();
}
let asking = false;
async function useTry() {
  const d = duel; if (!d || asking) return; asking = true; const r = await friends.accept(d.view.code, d.secret, lastName(), d.view.id, d.view.domain); asking = false; if (duel !== d) return;
  if (r.ok) { d.rec = r.data.rec; d.view = r.data; jump(); return; }
  d.going = false; setRacing(false); if (r.why === 'offline') dareScreen(d.view, why(r.why)); else { duel = null; panel({ title: why(r.why) }); }
}
function duelResult(d: NonNullable<typeof duel>) {
  const full = structuredClone(sim.rec), s = settle(city, full), code = d.view.code, them = d.view.a.name; decided = true; raceResult(s.end); if (s.end.time !== null && finalTime(s.end) === finalTime(d.view.a.end)) $('verdict').textContent = `You and ${them} tied.`;
  const wait: friends.View = { ...d.view, state: 'over', b: { name: lastName(), end: s.end }, checked: false }; proof('proof', wait);
  const seen = (v: friends.View) => { if (!v.b?.end) return false; proof('proof', v); if (v.checked) friends.update(code, { over: true }); const won = v.winner === 'b', here = finalTime(s.end) < finalTime(d.view.a.end); if (v.checked && v.winner !== 'tie' && won !== here) $('verdict').textContent = won ? 'The referee gave it to you.' : `The referee gave it to ${them}.`; return v.checked || v.failed; };
  void friends.answer(code, d.view.id, trim(full, s.ticks), d.view.domain).then(r => { if (screen !== 'result' || duel !== d) return; if (r.ok) seen(r.data); if (r.ok || r.why === 'offline') watch(code, seen); if (!r.ok) proof('proof', wait, r.why === 'offline' ? 'No connection. Your jump is saved, and is sent as soon as you are back.' : why(r.why)); });
}

/** Opens a race from a link or from the list. */
async function openRace(code: string, secret: string) {
  panel({ title: 'Finding your race' }); const r = await friends.look(code, 3); if (screen !== 'friend') return; const m = friends.mine(code);
  if (!r.ok) { panel({ title: why(r.why), go: r.why === 'offline' ? ['Try again', () => void openRace(code, secret)] : undefined }); return; }
  const v = r.data; if (m?.me === 'a') { invite(v); return; } if (v.state !== 'open') { if (m?.tried) outcome(v, 'b'); else panel({ title: friends.story(v, 'b', false) }); return; }
  if (!secret) { panel({ title: why('link') }); return; } if (!m) friends.remember({ code, secret, me: 'b', seen: true, over: false });
  duel = { view: v, secret, going: false, rec: null }; enter(RACE_LEVELS[v.level]); dareScreen(v);
}
let racePlace: Place = 'city';
let example = 'last'; // the race to watch from here: your own latest, or anybody's if you have none
/** Where a friend race starts: what to do, and the races you already have. */
async function openFriends(trouble = '', place: Place = racePlace) {
  racePlace = place; leave(); const k = raceLevel(mine.front(), place), l = rules(k); enter(k); daring = true;
  const main = () => panel({ title: 'Race a friend', place, text: `First you jump: ${l.name}, level ${k}. Land alive and you get a link. Your friend gets one try to get down faster.`, note: trouble, why: true, go: ['Jump', solo] });
  const offer = (code: string, proof: string) => { example = code; $<HTMLAnchorElement>('fopen').href = proof; $('fwatch').textContent = code === 'last' ? 'Watch a finished race' : 'Watch your last race'; $('fseen').hidden = false; };
  $('fseen').hidden = true; example = 'last'; main(); void friends.rules().then(r => { if (r?.proof && example === 'last') offer('last', r.proof); }); const list = friends.races().slice(0, 4); if (!list.length) return;
  const got = await Promise.all(list.map(async m => ({ m, r: await friends.look(m.code) }))); if (screen !== 'friend' || !daring || duel || $('ftitle').textContent !== 'Race a friend') return;
  const ours = got.find(({ r }) => r.ok && r.data.checked && r.data.proof && r.data.b?.end)?.r; if (ours?.ok) offer(ours.data.code, ours.data.proof!);
  const lines = got.flatMap(({ m, r }) => { if (!r.ok) return []; const li = document.createElement('li'), b = document.createElement('button'), yours = m.me === 'b' && r.data.state === 'open'; li.className = 'one' + (yours || r.data.state === 'over' && !m.seen ? ' new' : ''); b.type = 'button'; b.textContent = friends.story(r.data, m.me, !!m.tried); b.onclick = () => { daring = false; void openRace(m.code, m.secret); }; li.append(b); return [li]; });
  $('frows').hidden = !lines.length; $('frows').replaceChildren(...lines);
}

// ---- Watching a race again ----
/** Every finished race there is. Press one to watch it. */
async function openRaces() {
  const name = 'All races', list = $('frows'), box = $('friend').querySelector('.glass')!; leave(); panel({ title: name, text: 'Getting the list.', wide: true }); list.replaceChildren(); let last: number | undefined;
  const more = async () => {
    const r = await friends.past(last); if (screen !== 'friend' || $('ftitle').textContent !== name) return; const at = box.scrollTop, go: [string, () => void] = [r.ok ? 'Show more' : 'Try again', () => { $<HTMLButtonElement>('fgo').disabled = true; void more(); }];
    if (r.ok) { addMatches(list, r.data.races, where, p => !!friends.mine(p.code), p => void watchRace(p.code, null, () => void openRaces())); last = r.data.races.at(-1)?.made ?? last; }
    panel({ title: name, wide: true, text: list.childElementCount ? 'Press a race to watch it.' : r.ok ? 'Nobody has finished a race yet. Yours could be the first.' : '', note: r.ok ? '' : why(r.why), go: !r.ok || r.data.more ? go : undefined }); list.hidden = !list.childElementCount; box.scrollTop = at;
  };
  await more();
}
let asked = 0;
/** Fetches both jumps, from Stellar itself if it can, and plays them side by side. */
async function watchRace(code: string, me: 'a' | 'b' | null, back: () => void) {
  sound.start(); leave(); $('loadName').textContent = 'Getting the race'; $('loadStars').hidden = true; $('loadText').textContent = 'Reading both jumps from Stellar.'; show('load'); const ask = ++asked;
  const r = await friends.tape(code); if (screen !== 'load' || ask !== asked) return; if (!r.ok) { back(); panel({ title: 'Could not get that race', text: why(r.why), go: ['Try again', () => void watchRace(code, me, back)] }); return; }
  const t = r.data; me ??= friends.mine(t.code)?.me ?? null; enter(RACE_LEVELS[t.level]); reel = { tape: t, me, back, film: null, rivals: ([t.a, t.b]).map((j, k) => ({ name: j.name, suit: k, rec: j.rec, end: settle(city, j.rec).end })) };
  if (!world.hasCrew) { world.crew(); whenReady(); } if (readyFor === world.scene) rollFilm(); else waiting = true;
}
function rollFilm() {
  const r = reel!; r.film = new Film(world, city, r.rivals); $('black').style.opacity = $('edge').style.opacity = $('gust').style.opacity = '0'; for (const id of ['pts', 'below']) $(id).textContent = ''; $('alt').style.color = ''; for (const id of ['alt', 'spd']) $(id).style.transform = '';
  const [a, b] = r.rivals.map(q => finalTime(q.end)), w = r.tape.winner, by = Math.abs(a - b), who = r.rivals[w === 'b' ? 1 : 0].name, lost = r.rivals[w === 'b' ? 0 : 1].name;
  $('fmtitle').textContent = !w || w === 'tie' ? 'A dead heat.' : Number.isFinite(by) ? `${who} won by ${by.toFixed(2)} s.` : `${lost} did not make it. ${who} won.`;
  times('fmrows', standings(r.rivals[0].end, [r.rivals[1]]).map(q => ({ ...q, name: q.you ? r.rivals[0].name : q.name, you: q.you ? r.me === 'a' : r.me === 'b' })));
  const from = $('fmfrom'), link = (text: string, tx: string) => { const l = document.createElement('a'); l.href = `https://stellar.expert/explorer/testnet/tx/${tx}`; l.target = '_blank'; l.rel = 'noopener'; l.textContent = text; return l; };
  from.replaceChildren(r.tape.real ? 'Every move here was read from Stellar: ' : 'Stellar could not be reached, so this is our own copy.'); if (r.tape.real) from.append(link('first jump', r.tape.txs![0]), ', ', link('second jump', r.tape.txs![1]), '.');
  $('fmend').hidden = true; $('fmwho').hidden = false; show('replay');
}
function reelFrame(real: number) {
  const { film, rivals } = reel!, f = film!, heard = f.update(real), s = f.sim(), falling = s.phase === 'falling';
  for (const e of heard) if (e.type === 'pull') sound.crack(); else if (e.type === 'crash' && e.who === f.who) sound.splat(); else if (e.type === 'land' && f.sim(e.who).ring) sound.target(f.sim(e.who).ring);
  const name = `Watch ${rivals[f.other].name}`; if ($('fmwho').textContent !== name) $('fmwho').textContent = name; if (f.over && $('fmend').hidden) { $('fmend').hidden = false; $('fmwho').hidden = true; }
  $('altN').textContent = s.y < 20 ? Math.max(0, s.y - 1).toFixed(1) : String(Math.round(s.y)); $('spdN').textContent = String(Math.round(Math.max(0, -s.vy) * 3.6)); $('hud').hidden = f.over;
  sound.update(falling ? -s.vy * 0.8 : s.phase === 'open' && !s.landed ? 6 : 0, 0, 0, 0, 0, 0); world.scene.render();
  tags.forEach((t, k) => { const p = k < 2 && !f.over ? onScreen(world.camera.getDirection(Vector3.Up()).scale(1.5).add(f.at(k)), world.scene) : null; t.hidden = !p; if (!p) return; const gap = Math.round(Math.abs(f.sim(k).y - s.y)); const trick = f.sim(k).trick; t.textContent = rivals[k].name + (trick ? `: ${TRICKS[trick].name}!` : gap > 12 ? ` ${gap} m` : ''); t.style.transform = `translate(${p.x * innerWidth}px, ${p.y * innerHeight}px) translate(-50%, -100%)`; });
}
$('fmback').addEventListener('click', () => reel?.back()); $('fmagain').addEventListener('click', () => { if (reel) rollFilm(); }); $('fmwho').addEventListener('click', () => reel?.film?.follow(reel.film.other)); $('fraces').addEventListener('click', () => void openRaces()); $('fwatch').addEventListener('click', () => void watchRace(example, null, () => void openFriends()));
addEventListener('keydown', e => { if (e.code === 'Escape' && screen === 'replay') reel?.back(); });

/** Marks the button when a race of yours has ended since you last looked. */
async function checkRaces() {
  const list = friends.races(), label = () => { const n = friends.races().filter(r => !r.seen).length; $('friendText').textContent = n ? `${n} ${n === 1 ? 'race has' : 'races have'} a result.` : 'Send a link. They get one try to beat you.'; $('friends').classList.toggle('news', !!n); }; label(); const there = await friends.rules(); $<HTMLButtonElement>('friends').disabled = !there; if (!there) $('friendText').textContent = 'Needs a connection.';
  for (const m of list.filter(r => !r.over && r.me === 'a').slice(0, 5)) { const r = await friends.look(m.code); if (r.ok && r.data.state === 'over') { friends.update(m.code, { over: true, seen: false }); label(); } }
}
async function begin() {
  const from = friends.fromLink(); if (from) await openRace(from.code, from.secret); else void checkRaces(); void friends.flushRaces();
}
setInterval(() => { if (screen === 'door' && !document.hidden && friends.races().some(r => !r.over && r.me === 'a')) void checkRaces(); }, 20000);
$('friends').addEventListener('click', () => void openFriends()); for (const b of $('fplaces').querySelectorAll('button')) b.addEventListener('click', () => void openFriends('', b.dataset.place as Place)); $('dare').addEventListener('click', () => { if (duel && !duel.rec) goRace(); else void makeDare(); }); $('fback').addEventListener('click', home); $('fsign').addEventListener('submit', e => { e.preventDefault(); $('fgo').click(); });

/** Your place right now, what just happened, and a name over everybody you can see. */
const tags = SUITS.map(c => { const t = document.createElement('span'); t.style.color = c.ink; t.hidden = true; $('tags').append(t); return t; }), was: string[] = [];
function closest(bodies: { playback: { sim: Sim } | null }[]) {
  if (sim.phase !== 'falling') return ''; let best = 1e9, text = '';
  bodies.forEach((b, k) => { if (!b.playback) return; const s = b.playback.sim, d = sim.y - s.y; if (s.phase === 'crashed' || s.landed || Math.abs(d) >= best) return; best = Math.abs(d); text = best < 1 ? `Level with ${rivals[k].name}` : `${rivals[k].name} ${Math.round(best)} m ${d > 0 ? 'ahead' : 'behind'}`; });
  return text;
}
function raceHud() {
  const on = racing && (screen === 'fall' || screen === 'land' || screen === 'ready'), bodies = on ? world.crew().bodies : [];
  const used: { x: number; y: number }[] = [];
  tags.forEach((t, k) => {
    const b = bodies[k], s = b?.playback?.sim; if (!s) { t.hidden = true; return; }
    const state = s.phase === 'crashed' ? 'out' : s.landed ? 'down' : ''; if (state && state !== was[k]) { news = `${rivals[k].name} is ${state}!${state === 'down' && s.ring ? ` −${s.ring} s` : ''}`; newsAt = clock; } was[k] = state;
    const far = Math.round(sim.y - s.y), p = onScreen(b.at.add(new Vector3(0, 1.3, 0)), world.scene); t.hidden = !p || state === 'out'; if (t.hidden) return;
    t.textContent = rivals[k].name + (Math.abs(far) > 12 ? ` ${Math.abs(far)} m` : ''); const at = { x: p!.x * innerWidth, y: p!.y * innerHeight }; for (const u of used) if (Math.abs(u.x - at.x) < 80 && Math.abs(u.y - at.y) < 20) at.y = u.y - 20; used.push(at);
    t.style.transform = `translate(${at.x}px, ${at.y}px) translate(-50%, -100%)`;
  });
  if (!on || screen === 'ready') return;
  const key = (s: Sim) => s.phase === 'crashed' ? 1e6 : s.landed ? s.landT - s.ring - 1e6 : s.y, mine = key(sim), others = bodies.flatMap(b => b.playback ? [key(b.playback.sim)] : []), ahead = others.filter(v => v < mine).length;
  $('rankN').textContent = sim.phase === 'crashed' ? 'Out' : NTH[ahead + 1]; $('news').textContent = clock - newsAt < 2.5 ? news : closest(bodies);
}

const RING = ['', 'On target! x1.5', 'So close! x2', 'Bullseye! x3'];
const buzz = (ms: number) => { try { navigator.vibrate?.(ms); } catch { /* not supported */ } };
const ease = (a: number, b: number, k: number, dt: number) => a + (b - a) * (1 - Math.exp(-k * dt));

function frame(now: number) {
  const real = Math.min(0.05, Math.max(0, (now - last) / 1000)), prev = last; last = now;
  if (!real) return;
  if (!document.hidden && (screen === 'fall' && jumpT > 1.5 || screen === 'replay' && reel?.film)) smooth.frame(now - prev);
  clock += real; since += real;
  if (screen === 'replay') { reelFrame(real); return; }
  const speed = -sim.vy;

  const wasY = sim.y;
  if (screen === 'fall' || screen === 'land') {
    jumpT += real;
    // Full speed almost to the end. Only the final heartbeat stretches.
    const tti = sim.phase === 'falling' ? sim.y / Math.max(speed, 20) : 9;
    const wantFocus = sim.phase === 'falling' ? Math.min(1, Math.max(0, (0.62 - tti) / 0.2)) : sim.phase === 'opening' ? focus : 0;
    focus = ease(focus, wantFocus, sim.phase === 'open' ? 5 : 12, real);
    const learn = teaching() ? lesson(sim, city, jumpT, touch) : null; pace = ease(pace, learn?.time ?? 1, 6, real); slow = (1 - focus * 0.5) * pace; if (learn && sim.phase === 'falling' && sim.y < PULL_AT) slow = Math.min(slow, 0.45);
    const dts = real * slow; const auto = bot?.(sim), input = auto?.input ?? controls.read();
    if (sim.phase === 'open') { const a = world.camera.rotation.y, { sx, sz } = input; input.sx = sx * Math.cos(a) + sz * Math.sin(a); input.sz = sz * Math.cos(a) - sx * Math.sin(a); } // under the parachute, steer the way you are looking
    if (auto?.pull) pullAt ??= now;
    const from = acc; acc += dts;
    // Place the pull at its exact moment within the frame, in simulation time.
    if (pullAt !== null && pullSim === null) pullSim = from + Math.min(1, Math.max(0, (pullAt - prev) / Math.max(1, now - prev))) * dts;
    let done = 0, used = pullSim === null;
    while (acc >= TICK) {
      let frac: number | null = null;
      if (!used && pullSim! < done + TICK) { frac = (pullSim! - done) / TICK; used = true; }
      sim.step(input, frac); if (racing) world.crew().step(); acc -= TICK; done += TICK;
    }
    if (pullSim !== null && !used) pullSim -= done;
    if (sim.trick) controls.done(); if (sim.landed) landT += real;
    if (sim.phase === 'falling') for (const b of city.boxes) if (b.kind !== 'tower' && b.y < wasY && b.y >= sim.y) {
      const d = Math.hypot(Math.max(0, Math.abs(sim.x - b.x) - b.hx), Math.max(0, Math.abs(sim.z - b.z) - b.hz));
      if (d < 16) thud(d);
    }
    if (sim.phase === 'falling') for (const m of city.sliders) if (m.y < wasY && m.y >= sim.y) { const p = moverAt(m, sim.t); thud(Math.hypot(Math.max(0, Math.abs(sim.x - p.x) - m.hx), Math.max(0, Math.abs(sim.z - p.z) - m.hz))); }
    lean = ease(lean, input.sx, 7, real); diveAmt = ease(diveAmt, input.dive && sim.phase === 'falling' ? 1 : 0, 6, real);
    for (const e of sim.events.splice(0)) {
      if (e.type === 'coin') sound.coin(sim.coins);
      else if (e.type === 'near') { sound.near(); buzz(12); shake = Math.max(shake, 0.6); pop(['Close!', 'Too close!', 'Insane!', 'Are you mad?'][Math.min(3, sim.nearCount - 1)]); }
      else if (e.type === 'trick') { sound.trick(e.combo); buzz(18); pop(`${e.name}${e.close ? ' past a wall' : ''}${e.combo > 1 ? `, combo x${e.combo}` : ''}! +${e.gain}`); }
      else if (e.type === 'open') { if (sim.height! <= TARGET_MAX && !sim.onRoof) pop('Steer to the target'); }
      else if (e.type === 'land') { if (e.ring) { pop(racing ? `${RING[e.ring].split('!')[0]}! −${e.ring} s` : RING[e.ring]); sound.target(e.ring); buzz(80); } }
      else if (e.type === 'pull') { sound.crack(); buzz(60); shake = 2.4; show('land'); }
      else if (e.type === 'crash') { sound.splat(); buzz(220); show('land'); }
    }
    if (screen === 'land' && (sim.phase === 'crashed' ? since > 1.5 : since > 2.2 && (landT > 0.9 || sim.height !== null && sim.height > TARGET_MAX))) finish();
  } else if (screen === 'ready') {
    const n = Math.floor(since / 0.75); if (n >= counted) { counted = n + 1; sound.count(n === 3); pop(['3', '2', '1', 'Go!'][n]); if (n === 3) drop(); }
  } else if (landed()) {
    if (sim.phase === 'open') sim.step({ sx: 0, sz: 0, dive: false });
    if (racing) for (spare += real; spare >= TICK; spare -= TICK) world.crew().step(); // let the others finish behind the score
  }

  if (COVERED.has(screen) && readyFor === world.scene) { sound.update(0, 0, 0, 0, 0, 0); return; } // nothing to see behind the pictures
  draw(real);
  world.scene.render(); raceHud(); coach();
}

let pace = 1;
const teaching = () => !racing && !duel && lv === 1 && !mine.cleared();
/** What to do next, while you are still learning. */
function coach() {
  const flying = screen === 'fall' || screen === 'land', l = flying && teaching() ? lesson(sim, city, jumpT, touch) : null, tip = !l && flying && !racing && !duel && sim.phase === 'falling' && jumpT > 1.6 && jumpT < 5.4 && !passed(lv) ? EXTRA[lv] : undefined;
  const say = l?.say || (tip ? touch ? tip.touch : tip.mouse : ''); if ($('say').textContent !== say) $('say').textContent = say; $('coach').classList.toggle('on', !!say);
  $('way').hidden = l?.way === undefined; if (l?.way !== undefined) $('way').style.transform = `rotate(${l.way}rad)`; document.body.classList.toggle('pullnow', !!l?.pull);
  const goal = lv === DAILY || racing ? 0 : rules(lv).goal, y = sim.y, show = flying && goal && sim.phase === 'falling'; $('below').textContent = show ? y < lowGoal(goal) ? 'Pull!' : `Open below ${goal} m` : ''; $('below').classList.toggle('now', !!show && y < goal + 11);
}

const thud = (d: number) => { const v = 1 - d / 20; if (v < 0.2) return; sound.pass(v); shake = Math.max(shake, v * 1.3); buzz(18); };

function draw(dt: number) {
  const { camera, jumper, canopy, plane, shadow } = world;
  const door = screen === 'door' || screen === 'ready' || screen === 'friend' && !sim.tick, falling = sim.phase === 'falling', speed = Math.max(0, -sim.vy), s = speed / 55, k = calm.matches ? 0.25 : 1;
  const lag = falling ? acc : 0; const x = sim.x + sim.vx * lag, z = sim.z + sim.vz * lag, y = Math.max(0.5, sim.y + sim.vy * lag);
  shake = ease(shake, 0, 5, dt);
  const wall = falling ? Math.max(0, 1 - sim.closest / 9) : 0;
  const amp = (falling && !door ? s * s * 0.0062 + wall * 0.009 : 0) + shake * 0.012;
  const n = (f: number, p: number) => Math.sin(clock * f + p) * 0.6 + Math.sin(clock * f * 1.73 + p * 2.1) * 0.4;

  const portrait = innerHeight > innerWidth;
  const eyesUp = racing && !door ? Math.min(1, Math.max(0, (y - 680) / 70)) : 0; // a race begins side by side, so look at each other first
  const wantPitch = door ? 0.42 : falling ? 1.27 + diveAmt * 0.26 - eyesUp * (0.92 + diveAmt * 0.24) : sim.phase === 'opening' ? 0.2 : sim.phase === 'open' ? (screen === 'land' && since < 1.2 ? -0.5 : 0.05) : pitch;
  pitch = ease(pitch, wantPitch, door ? 3 : falling ? 2.6 : 5, dt);
  roll = ease(roll, falling ? -lean * 0.42 * k : Math.sin(clock * 1.3) * 0.03 * k, 5, dt);
  fov = ease(fov, (portrait ? 1.28 : 1.02) + (falling && !door ? (Math.min(1.3, s * s) * 0.36 + diveAmt * 0.14 - focus * 0.12) * k : 0), 4, dt);
  camera.fov = fov; back = door ? (screen === 'ready' ? ease(back, 2.9, 4, dt) : 2.1) : ease(back, 0, 5, dt);
  camera.position.set(x + n(47, 1) * amp * 4 * k, y + (door ? n(9, 3) * 0.012 * k : 0), z - back + n(41, 5) * amp * 4 * k);
  // Out of the door you go over once: ground, tail of the plane, sky, ground again.
  const tum = !door && falling && !calm.matches && jumpT < 2.1 ? jumpT / 2.1 : 1, spin = tum < 1 ? (tum * tum * (3 - 2 * tum) - 1) * Math.PI * 2 : 0;
  camera.rotation.set(pitch + spin + n(53, 2) * amp * k, n(37, 4) * amp * k, roll + n(43, 6) * amp * k);

  if (!door && plane.isEnabled()) { plane.position.z -= Math.min(48, 9 * jumpT * jumpT) * dt; plane.position.y += 1.5 * dt; if (plane.position.z < -700) plane.setEnabled(false); }
  // Tricks turn you all the way round, and leave you looking down again.
  if (falling && sim.trick && !calm.matches) { const a = turned(sim); camera.rotation.y += a.yaw; camera.rotation.x += a.pitch; }
  // Hands out in the wind; swept back in a dive; up to the lines when it opens.
  const spread = portrait ? 0.17 : 0.36, up = !falling;
  if (tum === 1 && (falling || sim.phase === 'opening') && !door && back < 0.7) jumper.eyes(); else if (falling || door) jumper.hide();
  jumper.hands.forEach((h, i) => {
    const side = i ? 1 : -1, flap = falling && !door ? Math.min(1.2, s) * (1 - focus * 0.75) : 0.05;
    h.position.set(side * (up ? 0.2 : spread + diveAmt * 0.1) + n(61, i * 3) * 0.008 * flap * k, (up ? 0.2 : -0.2 + side * lean * 0.06 - diveAmt * 0.12) + n(57, i * 5 + 1) * 0.011 * flap * k, (up ? 0.36 : 0.42 - diveAmt * 0.2) + n(49, i * 2) * 0.006 * flap * k);
  });

  if (sim.phase === 'opening') canopy.update({ x, y: y - 0.25, z: z - 0.1, tilt: 0.42, roll: roll * 1.5 + n(20, 0) * 0.05 * k, open: Math.min(0.22, 0.04 + since * 0.5), sink: 0, floor: 0, awayX: 0, awayZ: 1, t: clock });
  outside.update(sim, city, world, dt, landed()); $('black').style.opacity = String(outside.black);
  if (racing && world.hasCrew) world.crew().draw(dt, landed() ? 0 : acc, camera.position, door, (cx, cz) => world.carAt(cx, cz));
  const floor = sim.surfaceBelow(), up2 = y - floor; shadow.position.set(x, floor + 0.22, z);
  shadow.scaling.setAll(1.05 + up2 * 0.012); shadow.material!.alpha = door ? 0 : Math.max(0, 0.55 - up2 / 260);

  const gust = falling && !door ? sim.wind() : null;
  world.live(clock); world.setMovers(sim.t || clock * 0.3); world.setCoins(sim.taken, clock); world.wind(x, y, z, falling && !door ? speed : 0, diveAmt > 0.5, gust ?? undefined);
  const soon = falling && !door ? city.winds.find(w => y < w.top + 70 && y > w.bottom) : undefined; $('gust').style.opacity = soon ? (soon === gust ? '1' : '.6') : '0'; if (soon) $('arrow').style.transform = `rotate(${Math.atan2(soon.x, soon.z)}rad)`;
  $('edge').style.opacity = String(Math.min(1, focus * 0.6 + diveAmt * 0.3 + (falling && !door ? Math.max(0, 1 - y / 450) * 0.45 : 0)));
  if (screen === 'fall' || screen === 'land') {
    $('altN').textContent = y < 20 ? Math.max(0, y).toFixed(1) : String(Math.round(y)); const f = falling ? Math.max(0, 1 - y / 330) : 0; $('alt').style.transform = `scale(${1 + f * 0.55})`; $('spd').style.transform = $('below').style.transform = $('pts').style.transform = $('gust').style.transform = `translateY(${f * 0.55 * $('alt').offsetHeight}px)`; $('alt').style.color = `rgb(255 ${255 - f * 175 | 0} ${255 - f * 215 | 0})`;
    $('spdN').textContent = String(Math.round(speed * 3.6));
    const p = Math.round(sim.skim + sim.coins * 25 + sim.style); $('pts').textContent = p ? `+${p}` : '';
  }
  sound.update(falling && !door ? speed : sim.phase === 'open' ? 7 : 0, wall, focus, door ? 1 : Math.max(0, 1 - jumpT / 1.6), falling && !door ? y : 0, gust ? 1 : 0);
}

document.addEventListener('visibilitychange', () => { sound.pause(document.hidden); last = performance.now(); });
addEventListener('resize', () => engine.resize());
menu.home(day); show('door'); whenReady(); void flush(); void begin(); addEventListener('online', () => { void flush(); void friends.flushRaces(); if (screen === 'door' && !complete(world.scene)) home(); });
engine.runRenderLoop(() => frame(performance.now()));

if (import.meta.env.DEV) Object.assign(window, { game: { get rivals() { return rivals; }, get crew() { return world.crew(); }, race: () => { setRacing(true); jump(); }, get sim() { return sim; }, get screen() { return screen; }, get focus() { return focus; }, engine, get scene() { return world.scene; }, get city() { return city; }, get level() { return lv; }, get ready() { return readyFor === world.scene; }, play, enter, openMap, home, sound, jump, setBot: (b: typeof bot) => { bot = b; }, frame: (ms: number) => frame(last + ms), stop: () => engine.stopRenderLoop(), go: () => { last = performance.now(); engine.runRenderLoop(() => frame(performance.now())); } } });
