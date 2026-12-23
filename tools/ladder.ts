// Finds a layout for every level that can be beaten, by having bots fly it:
//   node ladder.js <from> <to>   prints one letter per level
import { makeCity } from '../src/city';
import { hardness, ladderLevel } from '../src/ladder';
import { botJump, CREW } from '../src/race';
const [from, to] = process.argv.slice(2).map(Number);
let out = ''; const poor: string[] = [];
for (let n = from; n <= to; n++) {
  let pick = -1, best = -1, bestAt = 0; const hard = hardness(n) * 4;
  for (let bump = 0; bump < 36 && pick < 0; bump++) {
    const l = ladderLevel(n, bump), c = makeCity(l); let alive = 0, passed = 0;
    for (let k = 0; k < 10 && alive + 10 - k >= 7; k++) { const { end } = botJump(c, n * 100 + k, CREW[k % 3].skill(hard)); if (end.time !== null) { alive++; if (end.metres! <= l.goal) passed++; } }
    if (alive >= 7 && passed >= 3) pick = bump; if (passed * 2 + alive > best) { best = passed * 2 + alive; bestAt = bump; }
  }
  if (pick < 0) { pick = bestAt; poor.push(`${n}:${best}`); } out += pick.toString(36);
}
console.log(out); if (poor.length) console.error('poor', poor.join(' '));
