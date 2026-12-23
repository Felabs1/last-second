// The screens around the game: home, the level map and the locker.
import { boardOf, count, dangers, GEAR, LAST, lowGoal, levelAt, nextGear, nextRank, owned, placeOfStage, rank, STAGE, stageName, stageOf, titleOf, type Gear } from './ladder';
import * as mine from './progress';

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const make = <K extends keyof HTMLElementTagNameMap>(tag: K, cls = '', text = '') => { const e = document.createElement(tag); if (cls) e.className = cls; if (text) e.textContent = text; return e; };
const art = (g: Gear) => `ui/${g.kind}_${g.name.toLowerCase()}.webp`;
export const gearName = (g: Gear) => `${g.name} ${g.kind === 'chute' ? 'parachute' : 'suit'}`;
export function gearPicture(g: Gear) { const i = make('img'); i.src = art(g); i.alt = ''; return i; }
/** Three stars, lit or not. */
export function starRow(got: number) { const s = make('span', 'stars'); for (const bit of [1, 2, 4]) s.append(make('i', got & bit ? 'on' : '')); s.setAttribute('role', 'img'); s.setAttribute('aria-label', `${count(got)} of 3 stars`); return s; }

/** How close the next reward is. */
export function toward(box: HTMLElement) {
  const done = mine.cleared(), g = nextGear(done); box.replaceChildren(); box.hidden = !g; if (!g) return;
  const from = GEAR.filter(q => owned(q, done)).reduce((m, q) => Math.max(m, q.stage * STAGE), 0), to = g.stage * STAGE, left = to - done;
  const bar = make('div', 'bar'), fill = make('i'); fill.style.width = `${Math.max(4, (done - from) / (to - from) * 100)}%`; bar.append(fill);
  const words = make('div'); words.append(make('span', '', `Clear ${left} more ${left === 1 ? 'level' : 'levels'} to win the ${gearName(g).toLowerCase()}`), bar); box.append(gearPicture(g), words);
}

export function home(day: number) {
  const n = mine.front(), done = mine.cleared(), streak = mine.run(day);
  $('jumpN').textContent = done ? `Level ${n}` : 'Your first jump'; $('rankName').textContent = rank(done); $('rankStars').textContent = String(mine.total()); toward($('toward'));
  $('dailyText').textContent = mine.dailyDone(day) ? `Done. ${streak > 1 ? `${streak} days in a row.` : 'Come back tomorrow.'}` : streak ? `${streak} ${streak === 1 ? 'day' : 'days'} in a row. Keep it going.` : 'New every day, same for everyone.';
}

// ---- The map: one stage of ten levels at a time
const SPOT = [[12, 86], [36, 80], [62, 88], [87, 78], [78, 52], [52, 56], [26, 48], [11, 24], [42, 17], [80, 20]];
let stage = 0, picked = 1;
export function openMap(n = mine.front()) { picked = n; stage = stageOf(n); map(); }
export const pickedLevel = () => picked;
function map() {
  const place = placeOfStage(stage), first = stage * STAGE + 1, done = mine.cleared(); $('map').dataset.place = place;
  $('sname').textContent = stageName(stage); $('sinfo').textContent = `Levels ${first} to ${first + STAGE - 1}`;
  $('sstars').textContent = String(Array.from({ length: STAGE }, (_, k) => count(mine.stars(first + k))).reduce((a, b) => a + b, 0));
  $<HTMLButtonElement>('mprev').disabled = stage === 0; $<HTMLButtonElement>('mnext').disabled = stage === LAST / STAGE - 1; $('mhere').hidden = stage === stageOf(mine.front());
  const line = SPOT.map(([x, y], k) => { if (!k) return `M${x} ${y}`; const [a, b] = SPOT[k - 1], turn = Math.abs(y - b) > 20; return turn ? `C${a + (x > 50 ? 12 : -14)} ${b - 8} ${x + (x > 50 ? 12 : -12)} ${y + 8} ${x} ${y}` : `Q${(a + x) / 2} ${(b + y) / 2 + (k % 2 ? 5 : -5)} ${x} ${y}`; });
  $('trail').setAttribute('d', line.join(' ')); const flown = Math.min(STAGE, Math.max(0, done - first + 2)); $('flown').setAttribute('d', flown > 1 ? line.slice(0, flown).join(' ') : '');
  $('nodes').replaceChildren(...SPOT.map(([x, y], k) => {
    const n = first + k, b = make('button', 'node', String(n)), open = mine.unlocked(n), got = mine.stars(n); b.type = 'button'; b.style.left = x + '%'; b.style.top = y + '%';
    b.classList.toggle('locked', !open); b.classList.toggle('here', n === mine.front()); b.classList.toggle('last', k === STAGE - 1); b.setAttribute('aria-pressed', String(n === picked));
    b.setAttribute('aria-label', `Level ${n}, ${open ? `${count(got)} of 3 stars` : 'locked'}`); if (open) b.append(starRow(got)); b.addEventListener('click', () => { picked = n; map(); $('nodes').querySelectorAll('button')[k].focus({ preventScroll: true }); }); return b;
  }));
  const prize = GEAR.filter(g => g.stage === stage + 1); $('prize').hidden = !prize.length; $('prize').replaceChildren(...prize.flatMap(g => [gearPicture(g), make('span', '', `${owned(g, done) ? 'You won' : 'Finish this stage to win'} the ${gearName(g).toLowerCase()}`)]));
  info();
}
/** Shows a level's three stars and what each one takes. */
export function starList(list: HTMLElement, goal: number, got: number) {
  list.replaceChildren(...[[1, `Open below ${goal} m`], [2, `Open below ${lowGoal(goal)} m`], [4, 'Land on the target']].map(([bit, text]) => { const li = make('li', got & Number(bit) ? 'on' : ''); li.append(make('i'), make('span', '', String(text))); return li; }));
}
function info() {
  const l = levelAt(picked, 0), open = mine.unlocked(picked), best = Number(localStorage.getItem('ls.' + bestKey(picked, 0))) || 0;
  $('iname').textContent = titleOf(picked); $('inick').textContent = l.name === titleOf(picked) ? '' : l.name; starList($('istars'), l.goal, mine.stars(picked));
  $('itext').textContent = open ? dangers(l) : `Clear level ${mine.front()} first.`; $('ibest').textContent = best ? `Your best is ${best.toFixed(1)} m.` : '';
  for (const id of ['iplay', 'ibots']) $<HTMLButtonElement>(id).disabled = !open;
}
export const bestKey = (n: number, day: number) => 'best.' + boardOf(n, day).replace(/^l(?=\d$)/, '');
$('mprev').addEventListener('click', () => { stage--; picked = Math.min(stage * STAGE + STAGE, Math.max(stage * STAGE + 1, mine.front())); map(); });
$('mnext').addEventListener('click', () => { stage++; picked = Math.min(stage * STAGE + STAGE, Math.max(stage * STAGE + 1, mine.front())); map(); });
$('mhere').addEventListener('click', () => openMap());

// ---- The locker
export function locker(changed: () => void) {
  const done = mine.cleared(), up = nextRank(done); $('lrank').textContent = up ? `${rank(done)}. ${up[1]} at level ${up[0]}.` : `${rank(done)}. Nobody is above you.`;
  for (const kind of ['chute', 'suit'] as const) $(kind + 's').replaceChildren(...GEAR.filter(g => g.kind === kind).map(g => {
    const b = make('button', 'gear'), have = owned(g, done), on = mine.worn(kind).id === g.id; b.type = 'button'; b.disabled = !have; b.setAttribute('aria-pressed', String(on)); b.setAttribute('aria-label', `${gearName(g)}${have ? '' : `, finish level ${g.stage * STAGE} to win it`}`);
    b.append(gearPicture(g), make('span', '', have ? on ? 'Wearing' : g.name : `Level ${g.stage * STAGE}`)); b.addEventListener('click', () => { mine.wear(g); changed(); locker(changed); }); return b;
  }));
}
