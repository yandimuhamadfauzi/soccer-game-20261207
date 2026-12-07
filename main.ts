// Jakarta Night Cup — the entrypoint (Node 22, standard library only).
// It hands the game in: copies game/ and screenshots/ from beside this file
// into /output and writes /output/dossier.json, the summary the judge reads,
// with the vendored make.fun library. Run it locally like this:
//   mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
// (Outside the grader, MAKEFUN_OUTPUT_DIR stands in for /output.)

import { cpSync, existsSync, mkdirSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier, DossierError, type DossierCaps } from './vendor/makefun-game.ts';

const repoRoot = fileURLToPath(new URL('.', import.meta.url));
const outDir = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

// The gate's own caps for a program/v1 game entry.
const caps: DossierCaps = {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 50331648,
  game_path_max_bytes: 1000,
};

function fail(message: string): never {
  console.error(`main.ts: ${message}`);
  process.exit(1);
}

// Copy a directory tree the way the gate counts it: plain files and
// directories only, no symlinks, and every entry named.
function copyPlainTree(src: string, dest: string): { files: number; bytes: number } {
  let files = 0;
  let bytes = 0;
  mkdirSync(dest, { recursive: true });
  for (const name of readdirSync(src)) {
    const from = join(src, name);
    const to = join(dest, name);
    const st = statSync(from);
    if (st.isSymbolicLink()) fail(`${from} is a symbolic link (game/ holds plain files only)`);
    if (st.isDirectory()) {
      const sub = copyPlainTree(from, to);
      files += sub.files;
      bytes += sub.bytes;
    } else if (st.isFile()) {
      cpSync(from, to);
      files += 1;
      bytes += st.size;
    } else {
      fail(`${from} is neither a file nor a directory`);
    }
  }
  return { files, bytes };
}

const gameSrc = join(repoRoot, 'game');
if (!existsSync(join(gameSrc, 'index.html'))) fail('game/index.html is missing');
const shotsSrc = join(repoRoot, 'screenshots');
if (!existsSync(shotsSrc)) fail('screenshots/ is missing');

mkdirSync(outDir, { recursive: true });
const copied = copyPlainTree(gameSrc, join(outDir, 'game'));
copyPlainTree(shotsSrc, join(outDir, 'screenshots'));
console.log(`main.ts: copied game/ (${copied.files} files, ${copied.bytes} bytes) and screenshots/ to ${outDir}`);

try {
  const dossier = buildDossier(outDir, caps);
  writeFileSync(join(outDir, 'dossier.json'), dossier);
  console.log(`main.ts: wrote dossier.json (${dossier.length} bytes)`);
} catch (err) {
  if (!(err instanceof DossierError)) throw err;
  // buildDossier stops at its first refusal; name it and the file it is about.
  console.error(`main.ts: no dossier.json written — buildDossier refuses this entry: ${err.message}`);
  process.exitCode = 1;
}
