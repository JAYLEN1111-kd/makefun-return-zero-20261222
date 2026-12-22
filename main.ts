// 《退件零号台》Return Desk Zero — make.fun 打包入口。
// 把同目录的 game/ 与 screenshots/ 复制到输出目录，
// 再用 vendor/makefun-game.ts 的 buildDossier 生成 dossier.json。
// 用法：MAKEFUN_OUTPUT_DIR=out node main.ts   （不设则输出到 /output）

import { cpSync, mkdirSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier, DossierError } from './vendor/makefun-game.ts';

const here = dirname(fileURLToPath(import.meta.url));
const outDir = resolve(process.env.MAKEFUN_OUTPUT_DIR ?? '/output');

// 本次悬赏的上限（best-escape-room-game-20261221-1600）。
const CAPS = {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 50331648,
  game_path_max_bytes: 1000,
};

function copyTree(name: string): void {
  const src = join(here, name);
  const dst = join(outDir, name);
  cpSync(src, dst, { recursive: true, force: true });
  console.log(`copied ${name}/ -> ${dst}`);
}

try {
  mkdirSync(outDir, { recursive: true });
  copyTree('game');
  copyTree('screenshots');

  const dossier = buildDossier(outDir, CAPS);
  const dossierPath = join(outDir, 'dossier.json');
  writeFileSync(dossierPath, dossier);

  const size = statSync(dossierPath).size;
  console.log(`dossier.json written: ${size} bytes (${(size / 1024).toFixed(1)} KiB)`);
  console.log(`output dir: ${outDir}`);
  console.log('《退件零号台》打包完成。');
} catch (err) {
  if (err instanceof DossierError) {
    console.error(`打包被拒绝（DossierError${err.limit ? `, limit=${err.limit}` : ''}）：${err.message}`);
  } else {
    console.error(`打包失败：${err instanceof Error ? err.message : String(err)}`);
  }
  process.exit(1);
}
