import { execSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

/**
 * Builds all real apps under apps/* (excluding _template-*),
 * stages `daobi-countdown` at root of `pages-dist/` so its existing GitHub Pages URL never breaks,
 * and mounts any additional apps at `pages-dist/<app-name>/`.
 */
const ROOT = process.cwd();
const APPS_DIR = path.join(ROOT, 'apps');
const PAGES_DIST = path.join(ROOT, 'pages-dist');
const PRIMARY_APP = 'daobi-countdown';

const apps = fs
  .readdirSync(APPS_DIR, { withFileTypes: true })
  .filter((d) => d.isDirectory() && !d.name.startsWith('_'))
  .map((d) => d.name)
  .sort();

if (apps.length === 0) {
  console.error('❌ 未在 apps/ 下找到任何可构建作品');
  process.exit(1);
}

fs.rmSync(PAGES_DIST, { recursive: true, force: true });
fs.mkdirSync(PAGES_DIST, { recursive: true });

for (const app of apps) {
  console.log(`\n📦 Building app: ${app} ...`);
  execSync('npx vite build', {
    cwd: ROOT,
    stdio: 'inherit',
    env: { ...process.env, APP: app },
  });

  const srcDist = path.join(APPS_DIR, app, 'dist');
  const destDir = app === PRIMARY_APP ? PAGES_DIST : path.join(PAGES_DIST, app);
  fs.mkdirSync(destDir, { recursive: true });
  fs.cpSync(srcDist, destDir, { recursive: true });
}

fs.writeFileSync(path.join(PAGES_DIST, '.nojekyll'), '');
console.log(`\n✅ 多作品 GitHub Pages 产物已汇总至 pages-dist/（包含：${apps.join(', ')}）`);
