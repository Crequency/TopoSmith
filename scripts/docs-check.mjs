/**
 * 文档契约检查（零依赖：只用 node:fs / node:path / node:url）
 *
 * 文档是契约：已经实现的限制如果还留在「已知不足」里，读者会据此做出错误判断。
 * 本脚本只做静态文本检查，不跑测试、不联网，适合放进 `pnpm check`。
 *
 * 三条规则：
 *  1. docs/ 与 README.md 不得出现已过期表述（STALE_FRAGMENTS，新增规则只改这张表）；
 *  2. docs/08-roadmap.md 的「M0 已知不足」编号必须从 1 连续、不重复；
 *  3. README 的 tests 徽章必须与 docs 中「当前质量门」的引擎/前端项数一致。
 *
 * 任何一条失败都以非零退出码结束，并打印 文件:行 期望/实际。
 */

import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const README = join(ROOT, 'README.md');
const ROADMAP = join(ROOT, 'docs', '08-roadmap.md');
const DOCS = join(ROOT, 'docs');

/**
 * 已过期表述表。
 *
 * 规则写法：`text` 必须逐字消失（包含标点即可，不含句号也能命中）；
 * `why` 写给后来的人看 —— 为什么这句话不再成立，别只写"过期了"。
 */
const STALE_FRAGMENTS = [
  {
    text: '画布规模未压测',
    why: 'FR-56 / FR-57 已给出 810 台设备 / 809 条链路的实测数据',
  },
  {
    text: '端口由设备模板决定，用户不能增删端口',
    why: 'FR-38 已实现端口增删（store 里的 addPort / removePort）',
  },
  {
    text: 'M0 不支持堆叠/聚合',
    why: 'FR-66 / D-50 已引入 Cable.bonded：支持链路聚合，只是不支持堆叠',
  },
];

const KNOWN_GAPS_HEADING = '### M0 已知不足（诚实清单）';
const QUALITY_GATE_LABEL = '当前质量门';

let failures = 0;

/** 打印一处失败；line 为 0 表示"整份文件/未找到"级别的问题 */
function fail(file, line, expected, actual) {
  failures += 1;
  const where = line > 0 ? `${file}:${line}` : file;
  console.error(`${where}\n  期望：${expected}\n  实际：${actual}`);
}

function readLines(file) {
  return readFileSync(file, 'utf8').split(/\r?\n/);
}

/** 递归收集 .md（docs/ 下的 assets 之类目录里没有 Markdown，也一并跳过非 md） */
function walkMarkdown(dir) {
  const files = [];
  const entries = readdirSync(dir, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name));
  for (const entry of entries) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) files.push(...walkMarkdown(full));
    else if (entry.isFile() && entry.name.endsWith('.md')) files.push(full);
  }
  return files;
}

function rel(file) {
  return relative(ROOT, file).split('\\').join('/');
}

/* ────────────────────────── 规则 1：过期表述 ────────────────────────── */

/**
 * 规则 1 的扫描范围**排除 docs/DECISIONS.md**：
 * 决策记录是追加式账本，条目里会**引用**当时的旧表述（"还写着『画布规模未压测』"）
 * 来记录这次改动的原因 —— 那不是"仍然这样声称"。现状文档（README、其余 docs）才必须干净。
 */
function staleScanTargets() {
  return [README, ...walkMarkdown(DOCS).filter((file) => !file.endsWith(join('docs', 'DECISIONS.md')))];
}

function checkStaleFragments() {
  for (const file of staleScanTargets()) {
    const lines = readLines(file);
    lines.forEach((line, index) => {
      for (const rule of STALE_FRAGMENTS) {
        if (line.includes(rule.text)) {
          fail(
            rel(file),
            index + 1,
            `不再出现「${rule.text}」（${rule.why}）`,
            line.trim(),
          );
        }
      }
    });
  }
}

/* ──────────────────────── 规则 2：已知不足编号 ──────────────────────── */

function checkKnownGapNumbering() {
  const lines = readLines(ROADMAP);
  const start = lines.findIndex((line) => line.trim() === KNOWN_GAPS_HEADING);
  if (start < 0) {
    fail(rel(ROADMAP), 0, `存在小节「${KNOWN_GAPS_HEADING}」`, '未找到');
    return;
  }

  let end = lines.length;
  for (let i = start + 1; i < lines.length; i += 1) {
    if (/^#{1,3}\s+/.test(lines[i])) {
      end = i;
      break;
    }
  }

  const items = [];
  for (let i = start + 1; i < end; i += 1) {
    const match = /^(\d+)\.\s+/.exec(lines[i]);
    if (match) items.push({ number: Number(match[1]), line: i + 1, text: lines[i].trim() });
  }

  if (items.length === 0) {
    fail(rel(ROADMAP), start + 1, '「已知不足」至少有一个 N. 条目', '没有解析到编号条目');
    return;
  }

  // 先抓重复：同一编号第二次出现时直接点名与哪一行撞了
  const firstSeen = new Map();
  for (const item of items) {
    if (firstSeen.has(item.number)) {
      fail(
        rel(ROADMAP),
        item.line,
        `编号 ${item.number} 只出现一次`,
        `与第 ${firstSeen.get(item.number)} 行重复：${item.text}`,
      );
    } else {
      firstSeen.set(item.number, item.line);
    }
  }

  // 再按出现顺序检查 1..N：既覆盖缺号，也覆盖"编号对但顺序乱"
  for (let i = 0; i < items.length; i += 1) {
    const expected = i + 1;
    if (items[i].number !== expected) {
      fail(
        rel(ROADMAP),
        items[i].line,
        `第 ${expected} 个条目编号为 ${expected}.`,
        `实际是 ${items[i].number}.：${items[i].text}`,
      );
    }
  }
}

/* ─────────────────────── 规则 3：徽章与 docs 数字 ─────────────────────── */

function checkBadgeCounts() {
  const badges = [];
  readLines(README).forEach((line, index) => {
    if (!/alt="Tests"/i.test(line)) return;
    let decoded = line;
    try {
      decoded = decodeURIComponent(line);
    } catch {
      // URL 里有非法转义时退回原文；正则匹配不到会走"未找到徽章"的分支
    }
    const match = /tests-(\d+)\s+engine\s*·\s*(\d+)\s+web/i.exec(decoded);
    if (match) {
      badges.push({ engine: Number(match[1]), web: Number(match[2]), line: index + 1 });
    }
  });

  if (badges.length !== 1) {
    fail(rel(README), 0, '恰好一个 tests 徽章（形如 tests-73 engine · 294 web）', `找到 ${badges.length} 个`);
    return;
  }

  const declarations = [];
  for (const file of walkMarkdown(DOCS)) {
    readLines(file).forEach((line, index) => {
      if (!line.includes(QUALITY_GATE_LABEL)) return;
      const engine = /引擎\s*\*{0,2}\s*(\d+)\s*\*{0,2}\s*项/.exec(line);
      const web = /前端\s*\*{0,2}\s*(\d+)\s*\*{0,2}\s*项/.exec(line);
      if (engine && web) {
        declarations.push({
          file,
          line: index + 1,
          engine: Number(engine[1]),
          web: Number(web[1]),
          text: line.trim(),
        });
      }
    });
  }

  if (declarations.length !== 1) {
    fail(
      'docs/',
      0,
      `恰好一行含「${QUALITY_GATE_LABEL}」并同时写明引擎与前端项数（形如"引擎 73 项、前端 294 项"）`,
      `找到 ${declarations.length} 行`,
    );
    return;
  }

  const badge = badges[0];
  const declaration = declarations[0];
  if (badge.engine !== declaration.engine || badge.web !== declaration.web) {
    fail(
      rel(README),
      badge.line,
      `tests-${declaration.engine} engine · ${declaration.web} web（与 ${rel(declaration.file)}:${declaration.line} 的「${QUALITY_GATE_LABEL}」一致）`,
      `tests-${badge.engine} engine · ${badge.web} web`,
    );
  }
}

/* ────────────────────────────── 主流程 ────────────────────────────── */

checkStaleFragments();
checkKnownGapNumbering();
checkBadgeCounts();

if (failures > 0) {
  console.error(`\ndocs-check: ${failures} 处失败`);
  process.exitCode = 1;
} else {
  console.log('docs-check: 通过（过期表述 0 处 / 已知不足编号连续 / README 徽章与 docs 一致）');
}
