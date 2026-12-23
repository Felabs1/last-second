// Plays one whole friend race on the live test network: npm run race
import { readFileSync } from 'node:fs';
import { Races } from '../server/races';
import { open, payerFrom } from '../server/node';
import { Referee } from '../server/referee';
import { dare, jump, key, land, take } from '../tests/friend';

const judge = new Referee(readFileSync('contract/testnet-id.txt', 'utf8').trim(), payerFrom('data/payer.txt')), races = new Races(open(':memory:'), judge), t = Date.now(), since = () => `${((Date.now() - t) / 1000).toFixed(0)} s`;
const level = Number(process.argv[2] ?? 1), seed = Date.now() % 1000, d = dare(judge.domainOf(judge.contract), level, jump(level, 0, true, seed)), friend = key(), { code } = races.start(d.body);
races.accept(code, take(judge.domainOf(judge.contract), d.id, d.link, friend)); let v = races.answer(code, land(judge.domainOf(judge.contract), d.id, jump(level, 2, process.argv[3] !== 'crash', seed), friend)); console.log('The game says', v.winner, v.a.end, v.b!.end);
const wait = setInterval(() => { v = races.view(code); if (!v.checked && Date.now() - t < 120_000) return; clearInterval(wait); console.log(v.checked ? `The referee says ${v.winner} after ${since()}: ${v.proof}` : 'No word from the referee'); races.close(); process.exitCode = v.checked ? 0 : 1; }, 500);
