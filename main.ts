// main.ts — the bounty's entrypoint for Skybound Run: copies this repo's game/ (the
// playable, offline Kestrel-7 flight sim) and screenshots/ into the grader's output
// directory, then writes dossier.json by calling make.fun's own buildDossier
// (vendor/makefun-game.ts, unmodified) against what was just copied. Node 22, standard
// library only — no build step, no dependencies, erasable TypeScript as written.
import { cpSync, existsSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier } from './vendor/makefun-game.ts';

const repoRoot: string = resolve(fileURLToPath(new URL('.', import.meta.url)));
const outputDir: string = resolve(process.env.MAKEFUN_OUTPUT_DIR ?? '/output');

mkdirSync(outputDir, { recursive: true });

const outGameDir = join(outputDir, 'game');
const outShotsDir = join(outputDir, 'screenshots');

// Start each run from a clean slate so a stale prior run's files never leak into the
// dossier (e.g. a screenshot removed from the repo staying behind in /output).
rmSync(outGameDir, { recursive: true, force: true });
rmSync(outShotsDir, { recursive: true, force: true });

cpSync(join(repoRoot, 'game'), outGameDir, { recursive: true });

mkdirSync(outShotsDir, { recursive: true });
const sourceScreenshots = join(repoRoot, 'screenshots');
if (existsSync(sourceScreenshots)) {
  cpSync(sourceScreenshots, outShotsDir, { recursive: true });
}

// These caps mirror best-flight-game-20261126-0057's own gate.json, unmodified: this
// script is meant to fail locally exactly where the real scorer's gate would.
const GATE_CAPS = {
  // Keep this literal in sync with the bounty's gate.json by hand: buildDossier only
  // enforces whatever caps it is given, so a stale cap here would pass locally and
  // still fail the real scorer.
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 50331648,
};

const dossierBytes: Uint8Array = buildDossier(outputDir, GATE_CAPS);
writeFileSync(join(outputDir, 'dossier.json'), dossierBytes);

console.log(`Skybound Run packaged for make.fun's best-flight-game-20261126-0057 bounty.`);
console.log(`  source repo  -> ${repoRoot}`);
console.log(`  output dir   -> ${outputDir}`);
console.log(`  game/        -> ${outGameDir}`);
console.log(`  screenshots/ -> ${outShotsDir}`);
console.log(`  dossier.json -> ${join(outputDir, 'dossier.json')} (${dossierBytes.length} bytes)`);
