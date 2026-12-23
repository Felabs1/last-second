// The list of finished races: one card each, like a sports result, under the day it was raced.
import type { Past } from '../server/races';
import { final, type Ending } from './race';
import { SUITS } from './rivals';

const make = (tag: string, cls: string, text = '') => { const e = document.createElement(tag); e.className = cls; e.textContent = text; return e; };
const midnight = (t: number) => new Date(t).setHours(0, 0, 0, 0);
export function dayName(at: number, now = Date.now()) {
  const ago = Math.round((midnight(now) - midnight(at)) / 864e5); if (ago <= 0) return 'Today'; if (ago === 1) return 'Yesterday';
  return new Date(at).toLocaleDateString(undefined, { day: 'numeric', month: 'long', ...(new Date(at).getFullYear() !== new Date(now).getFullYear() && { year: 'numeric' }) });
}
/** What decided it, in a few words. */
export function margin(p: Past) { if (p.winner === 'tie') return 'Dead heat'; const by = Math.abs(final(p.a.end) - final(p.b.end)); return Number.isFinite(by) ? `Won by ${by.toFixed(2)} s` : 'Won by staying alive'; }

function side(name: string, end: Ending, suit: number, won: boolean) {
  const s = make('span', 'side' + (won ? ' won' : '')), face = document.createElement('img'); face.src = `/ui/suit_${SUITS[suit].file}.webp`; face.alt = ''; face.loading = 'lazy'; face.style.background = SUITS[suit].ink;
  s.append(face, make('b', '', name), make('span', 'time', end.time === null ? 'Crashed' : `${final(end).toFixed(2)} s`)); return s;
}
/** Winner on top, in the colours they wear in the replay. */
function card(p: Past, where: string, mine: boolean, watch: () => void) {
  const li = make('li', 'match' + (mine ? ' mine' : '')), b = document.createElement('button'), top = make('span', 'top'), tie = p.winner === 'tie', sides = [side(p.a.name, p.a.end, 0, !tie && p.winner !== 'b'), side(p.b.name, p.b.end, 1, p.winner === 'b')]; if (p.winner === 'b') sides.reverse();
  top.append(make('span', '', where)); if (mine) top.append(make('em', '', 'Your race')); b.type = 'button'; b.onclick = watch; b.append(top, ...sides, make('span', 'margin', margin(p)), make('i', 'play')); b.setAttribute('aria-label', `Watch ${p.a.name} against ${p.b.name}. ${where}. ${margin(p)}.`); li.append(b); return li;
}
/** Adds these races to the end of the list. A day already begun carries on. */
export function addMatches(list: HTMLElement, races: Past[], where: (p: Past) => string, mine: (p: Past) => boolean, watch: (p: Past) => void) {
  let day = [...list.querySelectorAll('.day')].at(-1)?.textContent;
  for (const p of races) { const d = dayName(p.made); if (d !== day) list.append(make('li', 'day', day = d)); list.append(card(p, where(p), mine(p), () => watch(p))); }
}
