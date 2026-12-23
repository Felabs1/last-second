// Everything under /api/, wherever it runs.
import { reply } from './http';
import { handleRaces, type Races } from './races';
import { handle, type Scores } from './scores';

export class Api {
  constructor(private scores: Scores, readonly races: Races | null) {}
  /** `who` is the address it came from, so that nobody can ask too much. */
  async handle(req: Request, who: string): Promise<Response> {
    try { return await (new URL(req.url).pathname.startsWith('/api/races') ? handleRaces(this.races, req, who) : handle(this.scores, req, who)); } catch (e) { console.error(e); return reply(500, { error: 'Something broke' }); }
  }
  close() { this.scores.close(); this.races?.close(); }
}
