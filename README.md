# Last Second

Jump out of a plane, dive through a city, a desert canyon or rock towers in the sea, and pull your parachute as late as you dare. Runs in the browser on phones and PCs.

**Play it: https://lastsecond.felabs.dev**

**Status: playable.** Yellow rings mark the way through; anything solid kills you. You can race the computer, and dare a friend with a link: a smart contract on Stellar replays both jumps and names the winner. Not in yet: offline install.

## See the Stellar part in three minutes
You do not need a friend, a wallet or an account.

1. Open https://lastsecond.felabs.dev, press **Race a friend**, jump, and land alive.
2. Press **Make the link**, and open that link in a private window, or in another browser. It has to be a different browser, because you cannot race yourself.
3. Press **Race**, and jump. A few seconds after you land, the result says **Confirmed on Stellar**.
4. Press **Watch the race** to see both jumps again. The game reads them from the two Stellar transactions, not from our server.
5. Press **See the proof** to open the transaction itself.

Only want to look? Press **Race a friend**, then **Watch a finished race** (once you have raced, it shows your own). **All races** lists every finished race, to watch any of them. A finished race is also [here](https://stellar.expert/explorer/testnet/tx/4aee85b8787f8aeb6f8b53e80d63d1aed0e35077993d75733bde3054d56f1353).

A race is the one place in the game where somebody else has to trust your result, so that is what Stellar is used for: a contract replays both jumps, move by move, and names the winner. More under "The referee on Stellar". Levels, stars and scoreboards do not use it.

## How to run
Needs Node 22.13 or later.

    npm install
    npm run dev

Open http://localhost:5173. To play on a phone on the same Wi-Fi, open the "Network" address the command prints.

`npm test` checks the physics, traffic, scoreboard and friend races.

For the finished version, with the shared scoreboard and friend races:

    npm run build
    npm start

It runs on port 8080 (change with `PORT`) and keeps scores in `data/scores.db` (change with `SCORES`) and races in `races.db` beside it (`RACES`).

### Putting it online

It runs on Cloudflare's free plan: `wrangler.jsonc` has the address and the contract. Sign in once with `npx wrangler login`, then:

    npm run online

Scores and races live in one Durable Object with its own SQLite database, and its alarm carries on with Stellar when nobody is looking. `npx wrangler dev` runs the same thing on your computer. `npm run check -- https://lastsecond.felabs.dev` plays a whole friend race there and waits for the referee.

Friend races need nothing set up: on first use the server makes itself a free account on Stellar's test network, in `data/payer.txt`, and pays the fees from it. `PAYER_SECRET` uses another account, `REFEREE` another contract, `STELLAR_RPC` another way in.

## Controls
| | Phone | PC |
|---|---|---|
| Steer | Drag | Mouse, WASD or arrows |
| Dive | Hold a second finger | Shift |
| Tricks | Flick a second finger: left or right to spin, up or down to flip | Q, E to spin, R, F to flip |
| Pull | PULL button | Space or click |

## Levels
One climb from level 1 to level 1000. Every ten levels are a stage, in the city, the canyon or the sea by turns, and each stage is a little harder than the last.

Each level has three stars: open your parachute below the height it asks for (this one opens the next level), open it twice as low, and land on the target. After six misses you may skip a level. Finishing stages wins new parachutes and suits for the locker. There is nothing to buy.

`src/ladder.ts` sets how the climb gets harder. The layouts are generated, and `npm test` has bots land every one of the 1000 low enough to pass. The first jump is guided, and every crash comes with a tip.

**City:** towers, walkways and helicopters. Only the street counts as a landing.

**Canyon:** bending walls, rock arches and rope bridges, with a river at the bottom. Only the canyon floor counts.

**Sea:** giant rock pillars in the sea, joined by arches and rope bridges. Only the sea and the floating deck count.

**Daily Jump:** a new place, weather and wind every day, taking turns between city, canyon and sea, the same for everyone. It changes at midnight UTC.

## Racing
Press Race the computer on the first screen, or on any level you have opened. You jump with three computer rivals, and the fastest one down alive wins, so dive long and open late. Landing on the target takes 3, 2 or 1 seconds off your time, if you opened below 36 m. They fly the same physics as you, see late, aim wide and can crash. A rival is only a list of recorded moves (`src/race.ts`).

### Racing a friend
Press Race a friend. Pick the city, the canyon or the sea. You jump first; land alive and press Make the link. You get a link and a code to scan. Whoever opens it first gets one try, falling next to your recorded jump, within a day. The same seconds come off for the target. Quitting halfway loses. Nobody needs a wallet, an account or coins.

## Scoring
- Open lower, skim walls and collect rings for more points.
- Tricks pay more when you chain different ones within two seconds, and double when you skim a wall during one.
- Land on the target for x1.5, x2 or x3. It slides about from level 2 on, and only counts if you opened below 36 m.
- Wind blows in layers. The arrow shows which way it will push you.

Players send their recorded moves, not their score. The server plays the jump again and works out the score itself. Without a connection, scores stay on the device and are sent later.

## Code
- `src/ladder.ts`: the 1000 levels, stars, ranks and rewards. `src/bumps.ts`: which layout each level uses
- `src/levels.ts`: the fifteen hand-made levels, and the daily jump
- `src/progress.ts`: what you have cleared and won. `src/menu.ts`: home, map and locker. `src/coach.ts`: the first jump and the crash tips
- `src/city.ts`: the city as numbers, shared by physics and graphics
- `src/sim.ts`: the jump itself; the same moves always give the same result
- `src/canyon.ts`, `src/isles.ts`: the canyon and the sea towers as numbers, shared by physics and graphics
- `src/world.ts`: Babylon.js graphics: light, sky, plane, target
- `src/streets.ts`, `src/rocks.ts`, `src/sea.ts`: what the city, the canyon and the sea look like
- `src/aircraft.ts`: the plane and the helicopters
- `src/spans.ts`: rock arches and rope bridges
- `src/surfaces.ts`, `src/sky.ts`, `src/props.ts`: materials, photographed skies and street models
- `src/jumper.ts`, `src/outside.ts`: the jumper's body and arms, and the view from outside when a jump ends
- `src/race.ts`, `src/rivals.ts`: how bots fly and who wins, and what the rivals look like
- `src/duel.ts`: how a jump is packed and signed, shared by the game and the server
- `src/friends.ts`, `src/code.ts`: friend races on this device, and the code to scan
- `server/races.ts`, `server/referee.ts`: friend races on the server, and sending them to Stellar
- `src/parachute.ts`: the parachute, from opening to lying on the ground
- `src/cars.ts`: traffic that follows, stops at lights and brakes for you
- `server/node.ts`, `server/cloudflare.ts`: the same server on your own computer and on Cloudflare
- `src/scores.ts`, `server/scores.ts`: scoreboards on the device and on the server
- `src/crowd.ts`: the people walking in the streets
- `src/ledger.ts`: reads a finished race out of Stellar's public history, and refuses it unless both jumps belong to that race
- `src/film.ts`: the camera for watching a race again
- `src/matches.ts`: the All races list, one result card per race
- `src/audio.ts`, `src/input.ts`, `src/main.ts`: sound, controls, game loop
- `src/shapes.ts`: builds the city's geometry
- `public/city/`: the prepared textures and models the game loads
- `tools/people.sh`, `tools/character.py`: turn the Mixamo downloads into `public/people` (needs Blender)
- `tools/suits.py`: recolours the jumper's suit for the rivals
- `tools/cars.sh`, `tools/car.py`: turn the downloaded cars into `public/cars` (needs Blender)
- `tools/ladder.ts`: has bots try layouts for every level and picks ones that can be beaten
- `tools/art.sh`, `tools/hero.py`, `tools/art.py`: render the menu pictures from the game's own jumper, parachute and places
- `tools/music.py`: writes the menu music, `public/audio/menu.mp3`, from nothing but maths
- `tools/canyon.sh`: prepares the canyon's rock, ground, boulders and sky
- `tools/aircraft.sh`, `tools/aircraft.py`: prepare the plane, helicopters and boat
- `tools/sea.sh`, `tools/tree.py`: prepare the sea towers' rock, planks, trees, buoy and sky
- `tools/prepare.py`: makes those files from the original downloads (kept out of the repo)

Characters and their movements are from [Mixamo](https://www.mixamo.com). Building fronts are from [ambientCG](https://ambientcg.com); skies, ground and street models are from [Poly Haven](https://polyhaven.com).

The plane is [Short SC 7 Skyvan](https://sketchfab.com/3d-models/short-sc-7-skyvan-17940eeeac844548aa54b6bad0b5d2e1) by helijah, repainted, with its cabin fitted out for skydiving. The helicopters are [Elicopter SMURD Romania](https://sketchfab.com/3d-models/elicopter-smurd-romania-d505c4eba9ef46c1b8725d1977bd0263) by solid3DDD and [HELICOPTER](https://sketchfab.com/3d-models/helicopter-c33f1be4708b422e8750d9b1db9894bf) by pranav27. The boats are [Longtail boat](https://sketchfab.com/3d-models/longtail-boat-35038e5b626b4609984f75e4cb978f7d) by jorandp. All from Sketchfab ([CC Attribution](https://creativecommons.org/licenses/by/4.0/)), simplified for the game.

Cars are by [Daniel Zhabotinsky](https://sketchfab.com/DanielZhabotinsky) on Sketchfab ([CC Attribution](https://creativecommons.org/licenses/by/4.0/)), simplified for the game: [Illinois '90 Taxi #1 - Low poly model](https://sketchfab.com/3d-models/illinois-90-taxi-1-low-poly-model-72d91f4bce814818b3cd1f2de60f8ef2), [Illinois '90 - Low poly model](https://sketchfab.com/3d-models/illinois-90-low-poly-model-d604871eee5b4181bb298163b0b675b7), [Kiri '10 - Low poly model](https://sketchfab.com/3d-models/kiri-10-low-poly-model-7fd6e15785fa4aa9bfd6e31eb7c97ba6), [Ace '11 - Low Poly model](https://sketchfab.com/3d-models/ace-11-low-poly-model-055ff8a21b8d4d279debca089e2fafcd), [Shvan '92 - Low poly model](https://sketchfab.com/3d-models/shvan-92-low-poly-model-09d718c9cf72401b8534d265a06a803f), [LCT 3000 '07- Low poly model](https://sketchfab.com/3d-models/lct-3000-07-low-poly-model-3be03b6a43aa41898c9ca806b8787052).

## The referee on Stellar
`contract/` is a Stellar smart contract that replays jumps from their recorded moves and decides who won. It gets the same result as the game to the last digit. Contracts may not use decimal arithmetic, so `src/f64s.rs` does it with whole numbers. The rock of the canyon and the sea towers is not stored: `src/rock.rs` grows it from the level's seed, with the same formula the game uses. The dearest test jump takes 357 million of the 400 million steps Stellar allows.

On the test network: [`CCZEFRUHS4VH4L2SAIYZRHFJ6DB5PO7RUJVEA4XREPX5H3VN52LSZLDR`](https://stellar.expert/explorer/testnet/contract/CCZEFRUHS4VH4L2SAIYZRHFJ6DB5PO7RUJVEA4XREPX5H3VN52LSZLDR). It judged [this city race](https://stellar.expert/explorer/testnet/tx/9ac3e1accf40e50e9a9618c272e11c0de8ec734790795af77230c5abbd7caf62), [this canyon race](https://stellar.expert/explorer/testnet/tx/c4aa53623d9fdd2fe316d4cf467cc442d870e79eb4ba9348ed93dab220346513) and [this sea race](https://stellar.expert/explorer/testnet/tx/4c6160cc511c2ef38e996fe78a87ad0147c3cebf97f03f58980ca1479843d04c), played by our test program on the live site. Two earlier versions judged the races before it, and still hold them: `CDPXVFZGBHB2ICH6AEZJY6PMZ4WGISSRWHDOF6TXI6QRPCAPWCBT4EBM`, which could run out of steps on a perfectly straight jump, and `CAQPDUPN27H5GA6W3LVYQCCOOSEYCH626RGWPRTLH7ZIEVZASM476W7D`, which knew only the city. A race stays with the version it began with.

How a race goes:
1. `start`: the first player signs their jump. The contract replays it and refuses it unless they got down alive.
2. `accept`: the link holds a secret that never goes to the server. It signs the friend in, and then the place is taken.
3. `answer`: the friend signs their jump. The contract replays it and stores the winner for good.

- Each device makes its own hidden key. Players sign with it; the server only carries the messages and pays the fees, so it cannot fake or change a jump.
- **Watching a race again:** your browser fetches the two transactions from Stellar's public history, takes the moves out, and checks them against the race's id, which is a fingerprint of the first jump. Then it plays them with the same physics. If Stellar cannot be reached it shows the server's copy, and says so.
- Names stay on our server. Stellar only sees keys, moves and results.
- The game shows its own result at once, and the referee's word follows some seconds later. If they ever differed, the referee's counts.
- A level can never be changed once it is in the contract. If `src/city.ts`, `src/canyon.ts`, `src/isles.ts` or a race level in `src/levels.ts` changes, `npm test` or `cargo test` fails until the contract is set up again.

Working on it:
- `contract/deploy.sh` builds it and sets it up from nothing. Run it again after the test network is wiped. Needs Rust and stellar-cli 30.
- `npm run race` plays one whole race on the live network and prints the proof.
- `cd contract && cargo test --release` checks 1,260 jumps in all three places against the game and against Stellar's limit, whole races and every kind of cheating we thought of. `python3 live.py` sends single jumps to the live contract, and needs the key that `deploy.sh` makes.
- `tools/jumps.ts` writes the recorded jumps those tests compare against.

Known limits: it runs on the test network only. Friend races use fifteen levels, five in each place; the others are not in the contract. The first player may pick their best jump. The referee proves a jump follows the rules, not that a person made the moves. One try is per link, so a friend can practise the level first.
