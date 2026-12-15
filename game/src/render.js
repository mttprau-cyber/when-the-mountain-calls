import { MAP_W, MAP_H } from './world.js';

const TILE_COLORS = {
  '^': '#9fb4d8', '#': '#7d8aa5', '.': '#3d4a3a', 'T': '#3fae5a',
  '~': '#3a9bd8', '=': '#c98f4e', '+': '#ffd94d', '%': '#e06c4d',
  '*': '#bfe9ff', ':': '#8a6fd8', 'X': '#e04d4d', 'H': '#ffd94d',
};

function wrap(ctx, text, maxWidth) {
  const words = String(text).split(' ');
  const lines = [];
  let line = '';
  for (const w of words) {
    const test = line ? line + ' ' + w : w;
    if (ctx.measureText(test).width > maxWidth && line) { lines.push(line); line = w; }
    else line = test;
  }
  if (line) lines.push(line);
  return lines;
}

export function draw(ctx, state, W, H) {
  ctx.fillStyle = '#070b12';
  ctx.fillRect(0, 0, W, H);

  if (state.phase === 'won' || state.phase === 'dead') return drawOutcome(ctx, state, W, H);

  const panelW = Math.max(360, Math.floor(W * 0.36));
  const mapW = W - panelW;
  const reg = state.world.regions[state.region];
  const tileW = mapW / MAP_W;
  const tileH = (H - 56) / MAP_H;
  const fontPx = Math.max(15, Math.floor(Math.min(tileW * 1.5, tileH * 0.92)));

  // Title strip over the map.
  ctx.fillStyle = '#0d1626';
  ctx.fillRect(0, 0, mapW, 52);
  ctx.fillStyle = '#ffd94d';
  ctx.font = 'bold 24px ui-monospace, Menlo, Consolas, monospace';
  ctx.textBaseline = 'middle';
  ctx.fillText('WHEN THE MOUNTAIN CALLS', 16, 27);
  const titleW = ctx.measureText('WHEN THE MOUNTAIN CALLS').width;
  ctx.fillStyle = state.world.passChanged ? '#ff7a5c' : '#9fb4d8';
  ctx.font = 'bold 17px ui-monospace, Menlo, Consolas, monospace';
  const banner = state.world.passChanged
    ? 'THE PASS HAS CHANGED — get home!'
    : `Region ${state.region + 1}/9 · ${reg.name}`;
  if (16 + titleW + 26 + ctx.measureText(banner).width < mapW)
    ctx.fillText(banner, 16 + titleW + 26, 27);

  // Map tiles (storm shrinks sight on the way home).
  ctx.font = `bold ${fontPx}px ui-monospace, Menlo, Consolas, monospace`;
  ctx.textAlign = 'center';
  const sight = state.world.storm ? 9 : 99;
  for (let y = 0; y < MAP_H; y++) {
    for (let x = 0; x < MAP_W; x++) {
      const dist = Math.abs(x - state.player.x) + Math.abs(y - state.player.y);
      if (dist > sight) {
        ctx.fillStyle = '#16202f';
        ctx.fillText('·', x * tileW + tileW / 2, 56 + y * tileH + tileH / 2);
        continue;
      }
      const ch = reg.tiles[y][x];
      ctx.fillStyle = TILE_COLORS[ch] || '#d8e2f0';
      ctx.fillText(ch, x * tileW + tileW / 2, 56 + y * tileH + tileH / 2);
    }
  }
  const drawEntity = (x, y, ch, color) => {
    if (Math.abs(x - state.player.x) + Math.abs(y - state.player.y) > sight) return;
    ctx.fillStyle = color;
    ctx.fillText(ch, x * tileW + tileW / 2, 56 + y * tileH + tileH / 2);
  };
  for (const s of reg.stones) drawEntity(s.x, s.y, '?', '#ffe98a');
  for (const it of reg.items) drawEntity(it.x, it.y, it.char, '#7dffb0');
  if (state.region === 8 && !state.questDone)
    drawEntity(state.world.target.x, state.world.target.y, state.world.target.char, '#ffd94d');
  for (const m of reg.monsters) if (m.alive) drawEntity(m.x, m.y, m.char, '#ff5c5c');
  // Player.
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(state.player.x * tileW + 1, 56 + state.player.y * tileH + 1, tileW - 2, tileH - 2);
  ctx.fillStyle = '#070b12';
  ctx.fillText('@', state.player.x * tileW + tileW / 2, 56 + state.player.y * tileH + tileH / 2);
  ctx.textAlign = 'left';

  drawPanel(ctx, state, mapW, panelW, H);
}

function drawPanel(ctx, state, x0, panelW, H) {
  const reg = state.world.regions[state.region];
  ctx.fillStyle = '#0d1626';
  ctx.fillRect(x0, 0, panelW, H);
  ctx.strokeStyle = '#2c4a73';
  ctx.lineWidth = 2;
  ctx.strokeRect(x0 + 1, 1, panelW - 2, H - 2);

  let y = 34;
  const x = x0 + 18;
  const maxW = panelW - 36;
  const line = (text, color = '#e8f0ff', size = 17, bold = false, gap = 21) => {
    ctx.fillStyle = color;
    ctx.font = `${bold ? 'bold ' : ''}${size}px ui-monospace, Menlo, Consolas, monospace`;
    for (const l of wrap(ctx, text, maxW)) { ctx.fillText(l, x, y); y += gap; }
  };

  line('WHEN THE MOUNTAIN CALLS', '#ffd94d', 20, true, 24);
  line('The ASCII Roguelike', '#9fb4d8', 16, false, 24);
  line(`Seed: ${state.seed}    Turn: ${state.turn}`, '#e8f0ff', 17, true);
  line(`Region ${state.region + 1}/9 — ${reg.name}`, '#7dffb0', 17, true, 24);
  line(`Quest: ${state.world.quest.title}`, '#ffd94d', 17, true);
  line(state.questDone ? 'Quest done — RETURN HOME to region 1 (H).' : state.world.quest.goal, '#e8f0ff', 16);
  y += 4;
  line(state.clueKnown ? state.world.quest.clue : 'Clue: find a clue stone (?) — it names the gear you need.', '#ffe98a', 16);
  y += 4;
  const hpBar = '█'.repeat(Math.max(0, state.hp)) + '░'.repeat(Math.max(0, state.maxHp - state.hp));
  line(`HP ${state.hp}/${state.maxHp} ${hpBar}`, state.hp <= 6 ? '#ff5c5c' : '#7dffb0', 16, true);
  line(`Rations: ${state.rations}   (bribe monsters)`, '#e8f0ff', 16);
  const gearText = state.gear.length ? state.gear.join(', ') : '(none yet — walk over gear to take it)';
  line(`Gear: ${gearText}`, '#7dd8ff', 16, true, 24);

  if (state.encounter) {
    const m = state.encounter;
    ctx.fillStyle = '#3a1420';
    ctx.fillRect(x - 8, y - 18, maxW + 16, 122);
    ctx.strokeStyle = '#ff5c5c';
    ctx.strokeRect(x - 8, y - 18, maxW + 16, 122);
    line(`ENCOUNTER: ${m.kind} ${m.char} (power ${m.power})`, '#ff8a8a', 17, true);
    line('[1] Fight — risk HP, win loot', '#ffffff', 17, true);
    line('[2] Flee — fall back, it pursues', '#ffffff', 17, true);
    line('[3] Bribe with rations — safe', '#ffffff', 17, true);
    line(`[4] Use gear — ${m.counter} beats it`, '#ffffff', 17, true);
    y += 8;
  } else if (state.world.passChanged) {
    line('THE PASS HAS CHANGED', '#ff7a5c', 18, true);
    line('Landslides X bury old roads. Storm cuts your sight. New monsters hunt.', '#ffb09a', 16);
    y += 6;
  }

  line('Log:', '#9fb4d8', 16, true, 20);
  for (const msg of state.log.slice(state.encounter ? -2 : -4)) line('› ' + msg, '#cfe0f5', 16, false, 20);
  y += 4;
  line('Move: Arrows / WASD   Encounter: 1-4', '#9fb4d8', 16, false, 20);
  line('R restart seed · N new seed', '#9fb4d8', 16, false, 22);
  line('Legend: @ you · + door · H home · ? clue', '#cfe0f5', 16, true, 20);
  line('^# rock · T pine · ~ river · = bridge', '#cfe0f5', 16, false, 20);
  line('% chasm/rope · * ice/crampons · : cave/lantern · X landslide', '#ffb09a', 16, false, 20);
  // Credit pinned to the panel foot.
  ctx.fillStyle = '#8fa5c4';
  ctx.font = '16px ui-monospace, Menlo, Consolas, monospace';
  const credit = 'ASCII art drawn in code; no external assets';
  const cl = wrap(ctx, credit + ' — When the Mountain Calls', maxW);
  cl.forEach((l, i) => ctx.fillText(l, x, H - 18 - (cl.length - 1 - i) * 22));
}

function drawOutcome(ctx, state, W, H) {
  const won = state.phase === 'won';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = won ? '#ffd94d' : '#ff5c5c';
  ctx.font = 'bold 54px ui-monospace, Menlo, Consolas, monospace';
  ctx.fillText(won ? 'YOU CAME HOME' : 'THE MOUNTAIN KEEPS YOU', W / 2, H * 0.30);
  ctx.font = 'bold 22px ui-monospace, Menlo, Consolas, monospace';
  ctx.fillStyle = '#e8f0ff';
  const lines = won
    ? [`Quest complete: ${state.world.quest.title}`, `Seed ${state.seed} · ${state.turn} turns · HP ${state.hp}/${state.maxHp} left`,
       `Gear carried home: ${state.gear.join(', ') || 'none'}`,
       'The pass changed behind you. You changed too.']
    : [`Quest failed: ${state.world.quest.title}`, `Seed ${state.seed} · fell in region ${state.region + 1}/9 after ${state.turn} turns`,
       state.deathCause || 'The cold finished the story.'];
  lines.forEach((l, i) => ctx.fillText(l, W / 2, H * 0.30 + 70 + i * 36));
  ctx.fillStyle = '#7dffb0';
  ctx.font = 'bold 20px ui-monospace, Menlo, Consolas, monospace';
  ctx.fillText('[R] retry this seed    [N] new seed', W / 2, H * 0.30 + 70 + lines.length * 36 + 40);
  ctx.fillStyle = '#8fa5c4';
  ctx.font = '16px ui-monospace, Menlo, Consolas, monospace';
  ctx.fillText('When the Mountain Calls — ASCII art drawn in code; no external assets', W / 2, H - 30);
  ctx.textAlign = 'left';
}
