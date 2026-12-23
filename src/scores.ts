// Scoreboards. Every score is kept on this device, and sent to the shared board
// when there is one to reach. Offline scores wait and are sent later.
import type { Recording } from './sim';

export interface Row { name: string; points: number; metres: number }
export interface Board { rows: Row[]; shared: boolean; place?: number }
interface Waiting { board: string; name: string; rec: Recording }

export const cleanName = (s: string) => s.normalize('NFKC').replace(/[^\p{L}\p{N} ._-]/gu, '').replace(/\s+/g, ' ').trim().slice(0, 12);
export const read = <T,>(k: string, or: T): T => { try { return JSON.parse(localStorage.getItem('ls.' + k) ?? '') as T; } catch { return or; } };
export const write = (k: string, v: unknown) => { try { localStorage.setItem('ls.' + k, JSON.stringify(v)); } catch { /* private mode, or full */ } };

/** Puts a row in, keeping each name's best and the top ten. */
export function merge(rows: Row[], row: Row): Row[] {
  const same = rows.find(r => r.name.toLowerCase() === row.name.toLowerCase()); if (same && same.points >= row.points) return rows;
  return [...rows.filter(r => r !== same), row].sort((a, b) => b.points - a.points).slice(0, 10);
}
async function ask(path: string, body?: unknown): Promise<{ code: number; data: { rows: Row[]; place?: number } } | null> {
  try {
    const r = await fetch(path, { signal: AbortSignal.timeout(5000), ...(body ? { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) } : {}) });
    if (!r.headers.get('content-type')?.includes('application/json')) return null; // hosted without the scoreboard
    return { code: r.status, data: await r.json() };
  } catch { return null; }
}

export const lastName = () => read('name', '');
export async function board(id: string): Promise<Board> {
  const r = await ask('/api/scores/' + id); return r?.code === 200 ? { rows: r.data.rows, shared: true } : { rows: read('board.' + id, []), shared: false };
}
export async function submit(id: string, name: string, row: Row, rec: Recording): Promise<Board> {
  write('name', name); const rows = merge(read('board.' + id, [] as Row[]), row); write('board.' + id, rows);
  const r = await ask('/api/scores', { board: id, name, rec }); if (r?.code === 200) return { rows: r.data.rows, shared: true, place: r.data.place };
  if (!r || r.code === 429 || r.code >= 500) write('wait', [...read('wait', [] as Waiting[]), { board: id, name, rec }].slice(-10));
  return { rows, shared: false, place: rows.filter(x => x.points > row.points).length + 1 };
}
/** Send whatever was scored offline. */
export async function flush() {
  const list = read('wait', [] as Waiting[]); if (!list.length) return; write('wait', []);
  const left: Waiting[] = []; for (const w of list) { const r = await ask('/api/scores', w); if (!r || r.code === 429 || r.code >= 500) left.push(w); }
  if (left.length) write('wait', [...left, ...read('wait', [] as Waiting[])].slice(-10));
}
