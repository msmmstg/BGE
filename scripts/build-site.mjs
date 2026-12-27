// Builds the public website: landing page at /, playable game at /play/.
import { spawnSync } from 'node:child_process';
import { cpSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const out = join(root, 'dist-site');

rmSync(out, { recursive: true, force: true });
mkdirSync(out, { recursive: true });

const vite = join(root, 'node_modules', 'vite', 'bin', 'vite.js');
const r = spawnSync(process.execPath, [vite, 'build', '--outDir', join(out, 'play'), '--emptyOutDir'], {
  cwd: root,
  stdio: 'inherit',
});
if (r.status !== 0) process.exit(r.status ?? 1);

cpSync(join(root, 'site'), out, { recursive: true });
writeFileSync(join(out, '.nojekyll'), '');
console.log(`site built in ${out}`);
