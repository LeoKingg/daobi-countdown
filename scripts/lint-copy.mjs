import fs from 'node:fs';
import path from 'node:path';

/**
 * C-end copy sanitizer: catches leaked internal/developer/sales words
 * across all player-facing app files before shipping to Douyin Xiaozhan.
 */
const ROOT = process.cwd();
const APPS_DIR = path.join(ROOT, 'apps');

const FORBIDDEN_PATTERNS = [
  /0\s*API\s*成本/i,
  /B\s*端换皮演示/,
  /换皮演示包/,
  /激励点位/,
  /演示免广告/,
  /支持替换\s*Logo.*核销码/,
  /方便截图\/录屏.*报价/,
];

// Exclude the hidden B2B workbench drawer lines in main.ts
const IGNORE_FILES = new Set(['eval_balance.test.ts']);

function walk(dir, out = []) {
  if (!fs.existsSync(dir)) return out;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.name === 'node_modules' || entry.name === 'dist' || entry.name === 'tests') continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(full, out);
    else if (/\.(ts|js|html|css)$/.test(entry.name) && !IGNORE_FILES.has(entry.name)) {
      out.push(full);
    }
  }
  return out;
}

const files = walk(APPS_DIR);
const violations = [];

for (const file of files) {
  const content = fs.readFileSync(file, 'utf8');
  const lines = content.split(/\r?\n/);
  lines.forEach((line, idx) => {
    for (const pattern of FORBIDDEN_PATTERNS) {
      if (pattern.test(line)) {
        violations.push({
          file: path.relative(ROOT, file),
          line: idx + 1,
          match: pattern.toString(),
          text: line.trim().slice(0, 80),
        });
      }
    }
  });
}

if (violations.length > 0) {
  console.error('❌ C 端脱敏检查未通过，发现疑似内部/演示词：');
  for (const v of violations) {
    console.error(`  - ${v.file}:${v.line}  [${v.match}]  ${v.text}`);
  }
  process.exit(1);
}

console.log(`✅ C 端脱敏检查通过（已扫描 ${files.length} 个源码/页面文件，0 处违禁演示词）`);
