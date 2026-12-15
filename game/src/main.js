import { generateWorld, changeThePass, HAZARDS, GEAR_INFO, MAP_W, MAP_H } from './world.js';
import { makeRng } from './random.js';
import { draw } from './render.js';

const canvas = document.getElementById('game');
const statusEl = document.getElementById('status');
const ctx = canvas.getContext('2d');

const params = new URLSearchParams(location.search);
const shot = params.get('shot');
let seed = parseInt(params.get('seed') || '', 10);
if (!Number.isFinite(seed)) seed = Math.floor(Math.random() * 90000) + 1;

let state;
let rng;

function log(msg) {
  state.log.push(msg);
  if (state.log.length > 30) state.log.shift();
  if (statusEl) statusEl.textContent = msg;
}

function newGame(newSeed) {
  seed = newSeed;
  rng = makeRng(seed * 7919 + 13);
  const world = generateWorld(seed);
  state = {
    seed, world, region: 0,
    player: { x: 3, y: Math.floor(MAP_H / 2) },
    hp: 20, maxHp: 20, rations: 3, gear: [], turn: 0,
    clueKnown: false, questDone: false, encounter: null,
    phase: 'play', log: [], deathCause: '', fleeCooldown: 0, lastPos: null,
  };
  log(`The mountain calls. Quest: ${world.quest.title}.`);
  log('Cross 9 regions to the Summit Shrine. Doors are +.');
  log('Find a clue stone (?) — it names the gear you need.');
}

function region() { return state.world.regions[state.region]; }
function tileAt(x, y) {
  if (x < 0 || y < 0 || x >= MAP_W || y >= MAP_H) return '^';
  return region().tiles[y][x];
}
function monsterAt(x, y) {
  return region().monsters.find(m => m.alive && m.x === x && m.y === y) || null;
}
function hurt(dmg, cause) {
  state.hp -= dmg;
  if (state.hp <= 0) {
    state.hp = 0;
    state.phase = 'dead';
    state.deathCause = cause;
    log('You fall. The pass goes quiet.');
  }
}

function completeQuest() {
  state.questDone = true;
  changeThePass(state.world, seed);
  log(`${state.world.quest.title} — DONE!`);
  log('THE PASS HAS CHANGED: landslides, storm, new monsters.');
  log('Now get home to region 1 and stand on H.');
}

function tryMove(dx, dy) {
  if (state.phase !== 'play' || state.encounter) return;
  const nx = state.player.x + dx, ny = state.player.y + dy;
  const tile = tileAt(nx, ny);
  const monster = monsterAt(nx, ny);
  if (monster) { startEncounter(monster); return; }

  // Quest target in region 9.
  if (state.region === 8 && !state.questDone &&
      nx === state.world.target.x && ny === state.world.target.y) {
    const need = state.world.quest.requiredGear;
    if (state.gear.includes(need)) {
      state.player = { x: nx, y: ny };
      state.turn++;
      completeQuest();
    } else {
      log(`The ${state.world.target.name} repels you — you need ${need.toUpperCase()}.`);
      log(state.world.quest.clue);
      state.clueKnown = true;
      hurt(2, `The ${state.world.target.name} struck you down.`);
    }
    render();
    return;
  }

  if (HAZARDS[tile]) {
    const hz = HAZARDS[tile];
    if (!state.gear.includes(hz.gear)) {
      log(`${hz.hint} Find it in an earlier region.`);
      render();
      return;
    }
    log(`Your ${hz.gear} carries you over ${hz.name}.`);
  } else if ('^#T~X'.includes(tile)) {
    log(tile === '~' ? 'Too deep — find a bridge =.' :
        tile === 'X' ? 'Landslide rubble X. The old road is buried.' :
        tile === 'T' ? 'Pines T block the way.' : 'Rock blocks the way.');
    render();
    return;
  }

  state.lastPos = { ...state.player };
  state.player = { x: nx, y: ny };
  state.turn++;
  if (state.fleeCooldown > 0) state.fleeCooldown--;

  // Door to a neighbouring region: arrive just inside the matching door.
  if (tile === '+') {
    const doors = region().doors;
    const dir = Object.keys(doors).find(d => doors[d].x === nx && doors[d].y === ny);
    if (dir) {
      const to = doors[dir].to;
      const opposite = { east: 'west', west: 'east', north: 'south', south: 'north' }[dir];
      state.region = to;
      const entry = region().doors[opposite];
      if (entry) {
        const inward = { west: [1, 0], east: [-1, 0], north: [0, 1], south: [0, -1] }[opposite];
        state.player = { x: entry.x + inward[0], y: entry.y + inward[1] };
      }
      log(`Region ${to + 1}/9 — ${region().name}.`);
      if (state.world.passChanged) log('Storm howls. Sight is short. Keep moving home.');
    }
  }

  // Pick up gear by walking over it.
  const itemIdx = region().items.findIndex(i => i.x === state.player.x && i.y === state.player.y);
  if (itemIdx >= 0) {
    const [item] = region().items.splice(itemIdx, 1);
    if (item.gear === 'rations') {
      state.rations += 2;
      log('Picked up rations (+2). Bribe monsters with [3].');
    } else if (!state.gear.includes(item.gear)) {
      state.gear.push(item.gear);
      log(`Gear taken: ${item.gear} — ${GEAR_INFO[item.gear].use}.`);
      if (item.gear === state.world.quest.requiredGear)
        log(`That is the gear the clue named for: ${state.world.quest.title}.`);
    }
  }
  // Clue stones.
  if (region().stones.some(s => s.x === state.player.x && s.y === state.player.y)) {
    state.clueKnown = true;
    log(state.world.quest.clue);
  }
  // Home again?
  if (state.questDone && state.region === 0 && tileAt(state.player.x, state.player.y) === 'H') {
    state.phase = 'won';
    log('Home. The mountain lets you go — this time.');
    render();
    return;
  }
  monstersTurn();
  checkAdjacency();
  render();
}

function monstersTurn() {
  for (const m of region().monsters) {
    if (!m.alive) continue;
    const dist = Math.abs(m.x - state.player.x) + Math.abs(m.y - state.player.y);
    if (dist > 7 && !m.pursuing) continue;
    if (dist <= 1) continue;
    // Step toward the player (greedy), avoiding rock/water/other monsters.
    const steps = [[Math.sign(state.player.x - m.x), 0], [0, Math.sign(state.player.y - m.y)]]
      .filter(([a, b]) => a || b);
    if (rng.chance(0.5)) steps.reverse();
    for (const [dx, dy] of steps) {
      const nx = m.x + dx, ny = m.y + dy;
      const t = tileAt(nx, ny);
      if ('^#T~X+%*:'.includes(t)) continue;
      if (monsterAt(nx, ny)) continue;
      if (nx === state.player.x && ny === state.player.y) continue;
      m.x = nx; m.y = ny;
      break;
    }
  }
}

function checkAdjacency() {
  if (state.encounter || state.phase !== 'play' || state.fleeCooldown > 0) return;
  const m = region().monsters.find(mo => mo.alive &&
    Math.abs(mo.x - state.player.x) + Math.abs(mo.y - state.player.y) <= 1);
  if (m) startEncounter(m);
}

function startEncounter(m) {
  state.encounter = m;
  log(`A ${m.kind} blocks the trail! Choose [1]-[4].`);
  render();
}

function endEncounter() {
  state.encounter = null;
  if (state.phase === 'play') { monstersTurn(); checkAdjacency(); }
  render();
}

function encounterChoice(n) {
  const m = state.encounter;
  if (!m) return;
  state.turn++;
  if (n === 1) {
    // Fight: real risk, real loot.
    const dmg = Math.max(1, m.power + rng.range(-1, 2));
    const killChance = 0.55 + (state.gear.includes(m.counter) ? 0.25 : 0);
    if (rng.chance(killChance)) {
      m.alive = false;
      state.rations += 1;
      const heal = rng.range(0, 3);
      state.hp = Math.min(state.maxHp, state.hp + heal);
      hurt(Math.max(0, dmg - 2), `The ${m.kind} killed you as it fell.`);
      log(`You fight the ${m.kind} and win! Loot: +1 rations${heal ? `, +${heal} HP (hot meal)` : ''}.`);
      state.encounter = null;
    } else {
      hurt(dmg, `The ${m.kind} tore you down on the trail.`);
      log(`The ${m.kind} wounds you for ${dmg} HP. Fight again, or choose smarter.`);
      if (state.phase !== 'play') state.encounter = null;
    }
    render();
    return;
  }
  if (n === 2) {
    // Flee: fall back two tiles; it pursues from now on.
    m.pursuing = true;
    state.fleeCooldown = 2;
    const awayX = Math.sign(state.player.x - m.x) || 1;
    const awayY = Math.sign(state.player.y - m.y);
    for (let i = 0; i < 2; i++) {
      const nx = state.player.x + awayX, ny = state.player.y + awayY;
      if (!'^#T~X+%*:'.includes(tileAt(nx, ny)) && !monsterAt(nx, ny)) state.player = { x: nx, y: ny };
    }
    state.encounter = null;
    log(`You flee the ${m.kind} — but it has your scent and pursues.`);
    monstersTurn();
    render();
    return;
  }
  if (n === 3) {
    // Bribe: spend rations, walk away untouched.
    if (state.rations <= 0) {
      log('No rations left to bribe with! Fight, flee, or use gear.');
      render();
      return;
    }
    state.rations -= 1;
    m.alive = false;
    state.encounter = null;
    log(`You bribe the ${m.kind} with rations. It eats. You pass, unhurt.`);
    render();
    return;
  }
  if (n === 4) {
    // Use gear: the right counter wins without a scratch; wrong gear hurts.
    if (state.gear.includes(m.counter)) {
      m.alive = false;
      state.encounter = null;
      log(`Your ${m.counter} turns the ${m.kind} aside. No wound taken.`);
    } else {
      hurt(2, `The ${m.kind} punished your useless gear.`);
      log(`Your gear does not help — a ${m.kind} fears ${m.counter.toUpperCase()}. It hits you for 2 HP.`);
      if (state.phase !== 'play') state.encounter = null;
    }
    render();
  }
}

// --- Deterministic screenshot states (no input needed) ---
function applyShot(mode) {
  if (mode === 'start') {
    state.clueKnown = true;
    log('Clue stone read. The summit waits in region 9.');
  } else if (mode === 'play') {
    state.region = 4;
    state.clueKnown = true;
    state.gear = ['rope', 'crampons', state.world.quest.requiredGear]
      .filter((g, i, a) => a.indexOf(g) === i);
    state.hp = 15; state.rations = 2; state.turn = 64;
    const reg = region();
    state.player = { x: 16, y: 9 };
    reg.tiles[9][16] = '.'; reg.tiles[9][17] = '.';
    let m = reg.monsters.find(mo => mo.alive);
    if (!m) {
      m = { x: 17, y: 9, kind: 'pass wolf', char: 'w', counter: 'iron spikes', power: 3, hp: 6, alive: true, pursuing: false };
      reg.monsters.push(m);
    }
    m.x = 17; m.y = 9; m.alive = true;
    log('Gear taken: rope — cross chasms %.');
    log(`A ${m.kind} blocks the trail! Choose [1]-[4].`);
    state.encounter = m;
  } else if (mode === 'return') {
    state.gear = ['rope', 'crampons', 'lantern', state.world.quest.requiredGear]
      .filter((g, i, a) => a.indexOf(g) === i);
    state.clueKnown = true;
    state.hp = 12; state.rations = 1; state.turn = 148;
    state.questDone = true;
    changeThePass(state.world, seed);
    state.region = 5;
    state.player = { x: 18, y: 8 };
    region().tiles[8][18] = '.';
    log(`${state.world.quest.title} — DONE!`);
    log('THE PASS HAS CHANGED: landslides bury the old road.');
    log('Storm cuts your sight. New monsters hunt. Get home to H.');
  } else if (mode === 'end') {
    state.gear = ['rope', 'crampons', 'lantern', state.world.quest.requiredGear]
      .filter((g, i, a) => a.indexOf(g) === i);
    state.clueKnown = true;
    state.questDone = true;
    state.hp = 11; state.turn = 203;
    state.phase = 'won';
    log('Home. The mountain lets you go — this time.');
  }
}

function render() {
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  const W = window.innerWidth, H = window.innerHeight;
  if (canvas.width !== W * dpr || canvas.height !== H * dpr) {
    canvas.width = W * dpr; canvas.height = H * dpr;
  }
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  draw(ctx, state, W, H);
}

const KEYS = {
  ArrowUp: [0, -1], ArrowDown: [0, 1], ArrowLeft: [-1, 0], ArrowRight: [1, 0],
  w: [0, -1], s: [0, 1], a: [-1, 0], d: [1, 0],
  W: [0, -1], S: [0, 1], A: [-1, 0], D: [1, 0],
};

window.addEventListener('keydown', (e) => {
  if (e.key === 'r' || e.key === 'R') { newGame(seed); if (shot) applyShot(shot); render(); return; }
  if (e.key === 'n' || e.key === 'N') { newGame(seed + 1); render(); return; }
  if (state.encounter && ['1', '2', '3', '4'].includes(e.key)) {
    encounterChoice(parseInt(e.key, 10));
    return;
  }
  const move = KEYS[e.key];
  if (move) { e.preventDefault(); tryMove(move[0], move[1]); }
});
window.addEventListener('resize', render);

newGame(seed);
if (shot) applyShot(shot);
render();
