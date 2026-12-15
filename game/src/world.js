import { makeRng } from './random.js';

export const MAP_W = 38;
export const MAP_H = 18;

export const REGION_NAMES = [
  'Trailhead Pines', 'Rope Bridge Gorge', 'Frozen Tarn',
  'Lantern Caves', 'The High Saddle', 'Scree Fields',
  'Wolf Hollow', 'Mirror Glacier', 'Summit Shrine',
];

// One quest per seed. The clue stones always tell the truth about the gear.
export const QUESTS = [
  {
    id: 'relic', title: 'Recover the Sun Relic',
    goal: 'Reach the Summit Shrine (region 9), take the Sun Relic, and bring it home.',
    requiredGear: 'rope', targetChar: '&', targetName: 'Sun Relic',
    clue: 'Clue stone: "The relic hangs over a drop. Bring ROPE, or do not reach for it."',
  },
  {
    id: 'curse', title: 'Break the Summit Curse',
    goal: 'Reach the Summit Shrine (region 9), shatter the curse, and return home.',
    requiredGear: 'sun mirror', targetChar: 'S', targetName: 'Cursed Shrine',
    clue: 'Clue stone: "The curse fears its own face. Bring a SUN MIRROR to the shrine."',
  },
  {
    id: 'beast', title: 'Drive Out the Summit Beast',
    goal: 'Reach the Summit Shrine (region 9), drive out the beast, and return home.',
    requiredGear: 'iron spikes', targetChar: 'B', targetName: 'Summit Beast',
    clue: 'Clue stone: "The beast charges downhill. Plant IRON SPIKES and let it come."',
  },
];

// Gear that opens hazards (gating) plus quest gear.
export const GEAR_INFO = {
  'rope':        { char: 'r', opens: '%', use: 'cross chasms %' },
  'crampons':    { char: 'c', opens: '*', use: 'walk on ice *' },
  'lantern':     { char: 'l', opens: ':', use: 'enter dark caves :' },
  'iron spikes': { char: 'i', opens: null, use: 'stop charging beasts' },
  'sun mirror':  { char: 'm', opens: null, use: 'turn back wraiths and curses' },
  'rations':     { char: 'f', opens: null, use: 'bribe monsters [3]' },
};

export const HAZARDS = {
  '%': { gear: 'rope', name: 'a chasm', hint: 'You need ROPE to cross the chasm %.' },
  '*': { gear: 'crampons', name: 'black ice', hint: 'You need CRAMPONS to cross the ice *.' },
  ':': { gear: 'lantern', name: 'a pitch-dark cave', hint: 'You need a LANTERN to enter the dark cave :.' },
};

const MONSTER_KINDS = [
  { kind: 'cave troll', char: 'M', counter: 'lantern', power: 4 },
  { kind: 'pass wolf', char: 'w', counter: 'iron spikes', power: 3 },
  { kind: 'frost wraith', char: 'W', counter: 'sun mirror', power: 4 },
  { kind: 'relic guard', char: 'G', counter: 'rope', power: 5 },
  { kind: 'scree goblin', char: 'g', counter: 'rations', power: 2 },
];

function blankRegion(rng, idx) {
  const tiles = [];
  for (let y = 0; y < MAP_H; y++) {
    const row = [];
    for (let x = 0; x < MAP_W; x++) {
      const edge = x === 0 || y === 0 || x === MAP_W - 1 || y === MAP_H - 1;
      row.push(edge ? (rng.chance(0.65) ? '^' : '#') : '.');
    }
    tiles.push(row);
  }
  // Scatter pines, rock teeth and boulders (sparse, so routes stay open).
  for (let y = 2; y < MAP_H - 2; y++) {
    for (let x = 2; x < MAP_W - 2; x++) {
      const r = rng.next();
      if (r < 0.055) tiles[y][x] = 'T';
      else if (r < 0.085) tiles[y][x] = '^';
      else if (r < 0.105) tiles[y][x] = '#';
    }
  }
  // A river in some regions, always with a bridge '='.
  if (idx % 3 === 1 || idx === 4) {
    const rx = rng.range(12, MAP_W - 13);
    const bridgeY = rng.range(4, MAP_H - 5);
    for (let y = 1; y < MAP_H - 1; y++) tiles[y][rx] = y === bridgeY ? '=' : '~';
    for (let x = 1; x < MAP_W - 1; x++) if (tiles[bridgeY][x] === '~') tiles[bridgeY][x] = '=';
    tiles[bridgeY][rx] = '=';
  }
  // Hazard patches: chasm %, ice *, dark cave : — each gated by gear.
  const hazard = ['%', '*', ':', '%', '*', ':', '%', '*', ':'][idx];
  const hx = rng.range(8, MAP_W - 12), hy = rng.range(4, MAP_H - 7);
  for (let y = hy; y < hy + 3; y++)
    for (let x = hx; x < hx + 5; x++)
      if (tiles[y][x] === '.') tiles[y][x] = hazard;
  // Carve a cross of clear paths so doors and centre always connect.
  const cy = Math.floor(MAP_H / 2), cx = Math.floor(MAP_W / 2);
  for (let x = 1; x < MAP_W - 1; x++) if ('T^#~'.includes(tiles[cy][x])) tiles[cy][x] = '.';
  for (let y = 1; y < MAP_H - 1; y++) if ('T^#~'.includes(tiles[y][cx])) tiles[y][cx] = '.';
  return tiles;
}

function freeSpot(rng, tiles, taken) {
  for (let tries = 0; tries < 200; tries++) {
    const x = rng.range(2, MAP_W - 3), y = rng.range(2, MAP_H - 3);
    if (tiles[y][x] !== '.') continue;
    if (taken.some(t => t.x === x && t.y === y)) continue;
    return { x, y };
  }
  return { x: 3, y: 3 };
}

export function generateWorld(seed) {
  const rng = makeRng(seed * 2654435761 + 97);
  const quest = QUESTS[Math.abs(seed) % QUESTS.length];
  const regions = [];

  for (let idx = 0; idx < 9; idx++) {
    const gx = idx % 3, gy = Math.floor(idx / 3);
    const tiles = blankRegion(rng, idx);
    const cy = Math.floor(MAP_H / 2), cx = Math.floor(MAP_W / 2);
    const doors = {}; // direction -> {x,y,to}
    if (gx < 2) { tiles[cy][MAP_W - 1] = '+'; doors.east = { x: MAP_W - 1, y: cy, to: idx + 1 }; }
    if (gx > 0) { tiles[cy][0] = '+'; doors.west = { x: 0, y: cy, to: idx - 1 }; }
    if (gy < 2) { tiles[MAP_H - 1][cx] = '+'; doors.south = { x: cx, y: MAP_H - 1, to: idx + 3 }; }
    if (gy > 0) { tiles[0][cx] = '+'; doors.north = { x: cx, y: 0, to: idx - 3 }; }
    regions.push({ idx, name: REGION_NAMES[idx], tiles, doors, monsters: [], items: [], stones: [] });
  }

  const place = (regionIdx, make) => {
    const reg = regions[regionIdx];
    const taken = [...reg.items, ...reg.monsters, ...reg.stones];
    const spot = freeSpot(rng, reg.tiles, taken);
    const obj = make(spot);
    return obj;
  };

  // Gear placement: gating gear early, quest gear before the summit.
  const gearPlan = [
    [0, 'rations'], [1, 'rope'], [1, 'rations'], [2, 'crampons'],
    [3, 'lantern'], [4, 'rations'], [5, 'iron spikes'], [7, 'sun mirror'],
    [6, 'rations'], [2, 'rations'],
  ];
  // Guarantee the quest's required gear is reachable by region 5 at the latest.
  if (!gearPlan.some(([, g]) => g === quest.requiredGear)) gearPlan.push([4, quest.requiredGear]);
  else {
    const i = gearPlan.findIndex(([, g]) => g === quest.requiredGear);
    if (gearPlan[i][0] > 4) gearPlan[i][0] = 4;
  }
  for (const [ri, gear] of gearPlan) {
    regions[ri].items.push(place(ri, s => ({ ...s, gear, char: GEAR_INFO[gear].char })));
  }

  // Clue stones in regions 1, 4 and 7 (1-based) — all tell the same true clue.
  for (const ri of [0, 3, 6]) {
    regions[ri].stones.push(place(ri, s => ({ ...s, char: '?', text: quest.clue })));
  }

  // Monsters: none camping the trailhead, more near the summit.
  for (let idx = 1; idx < 9; idx++) {
    const count = idx === 8 ? 2 : rng.range(1, 3);
    for (let i = 0; i < count; i++) {
      const kind = MONSTER_KINDS[rng.range(0, MONSTER_KINDS.length - 1)];
      regions[idx].monsters.push(place(idx, s => ({
        ...s, ...kind, hp: rng.range(4, 8), alive: true, pursuing: false,
      })));
    }
  }
  // A guardian beside the quest target, countered by the quest gear.
  const summit = regions[8];
  summit.tiles[3][MAP_W - 5] = '.';
  const target = { x: MAP_W - 5, y: 3, char: quest.targetChar, name: quest.targetName };
  summit.monsters.push({
    x: MAP_W - 7, y: 3, kind: quest.id === 'beast' ? 'summit beast' : quest.id === 'curse' ? 'curse wraith' : 'relic guard',
    char: quest.id === 'beast' ? 'B' : 'G', counter: quest.requiredGear, power: 6, hp: 9, alive: true, pursuing: false,
  });

  // Home tile in region 1: return here after the quest to win.
  regions[0].tiles[Math.floor(MAP_H / 2)][2] = 'H';

  return { seed, quest, regions, target, passChanged: false, storm: false, blockedDoors: [] };
}

// The return journey: the pass is NOT the place you climbed.
export function changeThePass(world, seed) {
  const rng = makeRng(seed * 40503 + 12345);
  world.passChanged = true;
  world.storm = true;
  // Landslides: rockfall 'X' seals the old centre paths in several regions,
  // and two doors are buried outright (other grid routes remain open).
  for (const ri of [4, 5, 7]) {
    const reg = world.regions[ri];
    const cy = Math.floor(MAP_H / 2);
    for (let x = 10; x < 16; x++) if (reg.tiles[cy][x] === '.') reg.tiles[cy][x] = 'X';
    for (let i = 0; i < 14; i++) {
      const x = rng.range(3, MAP_W - 4), y = rng.range(2, MAP_H - 3);
      if (reg.tiles[y][x] === '.') reg.tiles[y][x] = 'X';
    }
  }
  const bury = (ri, dir) => {
    const reg = world.regions[ri];
    const d = reg.doors[dir];
    if (d) { reg.tiles[d.y][d.x] = 'X'; world.blockedDoors.push(`${ri + 1}:${dir}`); delete reg.doors[dir]; }
  };
  bury(5, 'west'); bury(4, 'east'); // region 6 <-> 5 route is gone; go around
  // Fresh monsters move into the storm.
  for (const ri of [2, 4, 6, 7]) {
    const reg = world.regions[ri];
    const taken = [...reg.items, ...reg.monsters];
    const spot = freeSpot(rng, reg.tiles, taken);
    const kind = MONSTER_KINDS[rng.range(0, MONSTER_KINDS.length - 1)];
    reg.monsters.push({ ...spot, ...kind, hp: 7, alive: true, pursuing: true, fresh: true });
  }
  return world;
}
