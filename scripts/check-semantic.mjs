/**
 * 语义 className 检查（M4 / D-75）。
 *
 * 组件只允许使用语义色类：surface / ink / line / primary / success / warning / danger / on-emphasis。
 * 旧色阶类（slate / sky / amber / emerald / rose / white）只保留在 index.css 的 @theme 兼容层里；
 * 一旦在 .ts/.tsx 里重新出现就直接失败（防止迁移回退）。
 */
import fs from 'node:fs';
import path from 'node:path';

const root = path.resolve('apps/web/src');
const textFiles = [];
(function walk(dir) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(full);
    else if (/\.(tsx?)$/.test(entry.name)) textFiles.push(full);
  }
})(root);

const legacy = /(?<![\w-])((?:[a-z0-9-]+:)*)(bg|text|border(?:-[trblxy])?|ring(?:-offset)?|divide|outline|fill|stroke|accent|caret|decoration|shadow|from|via|to)-(slate|sky|amber|emerald|rose|white)(-\d+)?(\/\d+)?(?![\w-])/g;
const hits = [];
for (const file of textFiles) {
  const source = fs.readFileSync(file, 'utf8');
  for (const match of source.matchAll(legacy)) {
    const line = source.slice(0, match.index).split('\n').length;
    hits.push(`${path.relative(process.cwd(), file)}:${line}  ${match[0]}`);
  }
}

if (hits.length > 0) {
  console.error(`semantic-check: 失败，发现 ${hits.length} 处旧色阶类：`);
  for (const hit of hits.slice(0, 20)) console.error('  ' + hit);
  process.exit(1);
}

// 语义家族必须全部能在 index.css 的 @theme 里找到（实际使用到的阶）
const css = fs.readFileSync(path.join(root, 'index.css'), 'utf8');
const defined = new Set(
  [...css.matchAll(/--color-((?:surface|ink|line|primary|success|warning|danger|on-emphasis)(?:-\d+)?)\s*:/g)].map(
    (match) => match[1],
  ),
);
const semantic = /(?:[a-z0-9-]+:)*(?:bg|text|border(?:-[trblxy])?|ring(?:-offset)?|divide|outline|fill|stroke|accent|caret|decoration|from|via|to)-((?:surface|ink|line|primary|success|warning|danger|on-emphasis)(?:-\d+)?)(?:\/\d+)?/g;
const missing = new Set();
for (const file of textFiles) {
  const source = fs.readFileSync(file, 'utf8');
  for (const match of source.matchAll(semantic)) {
    if (!defined.has(match[1])) missing.add(match[1]);
  }
}
if (missing.size > 0) {
  console.error('semantic-check: 失败，以下语义色在 index.css 中没有定义：');
  console.error('  ' + [...missing].sort().join(' / '));
  process.exit(1);
}

console.log(`semantic-check: 通过（旧色阶类 0 处 / 语义映射 ${defined.size} 项）`);
