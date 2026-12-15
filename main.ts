// Hand-in for "When the Mountain Calls": copy the ASCII roguelike in
// game/ plus its screenshots/ into the output folder, then let the
// vendor helper summarise everything into dossier.json for judging.
import { cpSync, existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier } from './vendor/makefun-game.ts';

const repoDir = fileURLToPath(new URL('.', import.meta.url));
const outputDir = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

mkdirSync(outputDir, { recursive: true });
cpSync(join(repoDir, 'game'), join(outputDir, 'game'), { recursive: true });

const shotsDir = join(repoDir, 'screenshots');
if (existsSync(shotsDir)) {
  cpSync(shotsDir, join(outputDir, 'screenshots'), { recursive: true });
}

try {
  const dossier = buildDossier(outputDir, {
    text_max_bytes: 163840,
    screenshots: { max: 4, max_bytes: 262144 },
    game_max_files: 993,
    game_max_bytes: 50331648,
    game_path_max_bytes: 1000,
  });
  const text = typeof dossier === 'string' ? dossier : JSON.stringify(dossier, null, 2);
  writeFileSync(join(outputDir, 'dossier.json'), text);
} catch (err) {
  const message = err instanceof Error ? err.message : String(err);
  console.error(`Failed to build dossier.json in ${outputDir}: ${message}`);
  process.exitCode = 1;
}
