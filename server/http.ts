// The few things every request needs.
export const reply = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store' } });

/** Counts requests by address, starting again each minute. */
export function limiter(perMinute: number) {
  const seen = new Map<string, number>(); let minute = 0;
  return (who: string) => { const m = Math.floor(Date.now() / 60000); if (m !== minute) { minute = m; seen.clear(); } const n = (seen.get(who) ?? 0) + 1; seen.set(who, n); return n > perMinute; };
}

/** The JSON object in a request, or the answer that says it was no good. */
export async function body(req: Request, max = 200_000): Promise<Record<string, unknown> | Response> {
  const parts: Uint8Array[] = [], from = req.body?.getReader(); let size = 0;
  for (let c; from && !(c = await from.read()).done;) { size += c.value.length; if (size > max) { void from.cancel(); return reply(413, { error: 'Too large' }); } parts.push(c.value); }
  const all = new Uint8Array(size); let at = 0; for (const p of parts) { all.set(p, at); at += p.length; }
  try { const v = JSON.parse(new TextDecoder().decode(all)); if (v && typeof v === 'object') return v; } catch { /* answered below */ }
  return reply(400, { error: 'Not JSON' });
}
