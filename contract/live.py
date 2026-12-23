# Has the referee on the test network judge recorded jumps, and compares with what the game said.
import json, re, struct, subprocess, sys, time, tempfile, urllib.request
from concurrent.futures import ThreadPoolExecutor
ID = open('testnet-id.txt').read().strip(); RPC = 'https://soroban-testnet.stellar.org'
jumps, lv = [], -1
for line in open('data/jumps.txt').read().split('\n'):
    if line.startswith('L '): lv += 1
    else: jumps.append((lv, line.split(' ')[1:]))
num = lambda h: struct.unpack('>d', bytes.fromhex(h.zfill(16)))[0]
def judge(j, send):
    lv, p = j; t = time.time()
    with tempfile.NamedTemporaryFile() as f:
        f.write(bytes.fromhex(p[1])); f.flush()
        r = subprocess.run(['stellar', 'contract', 'invoke', '--id', ID, '--source', 'last-second-referee', '--network', 'testnet', '--send', 'yes' if send else 'no', '--', 'judge', '--level', str(lv), '--moves-file-path', f.name, '--pull_tick', p[2], '--pull', str(int(p[3], 16))], capture_output=True, text=True, stdin=subprocess.DEVNULL)
    took = time.time() - t; m = re.search(r'\{.*\}', r.stdout, re.S)
    if not m: return None, took, r.stderr[-300:]
    v = json.loads(m.group()); h = lambda k: int(p[k], 16)
    same = (int(v['ticks']), v['alive'], v['landed'], v['roof'], int(v['ring'])) == (int(p[4]), p[5] == '1', p[6] == '1', p[7] == '1', int(p[8])) and [int(v[k]) for k in ('time', 'height', 'x', 'y', 'z')] == [h(k) for k in (9, 10, 11, 12, 13)]
    tx = re.search(r'tx/([0-9a-f]{64})', r.stderr); return same, took, tx and tx.group(1)
how = lambda p: 'crashed' if p[5] == '0' else 'roof' if p[7] == '1' else f'landed {num(p[9]):.2f} s, ring {p[8]}, opened {num(p[10]):.1f} m'
pick = [next(j for j in jumps if j[0] == l and j[1][0] == 'Dex') for l in range(15)] + [next(j for j in jumps if j[1][5] == '0'), next(j for j in jumps if j[1][7] == '1' and int(j[1][4]) < 5000)]
for j in pick:
    same, took, tx = judge(j, True); print('SENT level', j[0] + 1, j[1][0], how(j[1]), '| same' if same else '| DIFFERENT', f'| {took:.0f} s |', tx, flush=True)
rest = [j for j in jumps if int(j[1][4]) < 5000 and j not in pick][::9]
with ThreadPoolExecutor(4) as ex: got = list(ex.map(lambda j: judge(j, False), rest))
print('dry runs on the live network:', len(got), 'same:', sum(g[0] is True for g in got), [g[2] for g in got if g[0] is not True][:2])
