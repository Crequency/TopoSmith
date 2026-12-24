#!/usr/bin/env node
/**
 * 版本号批改脚本（唯一入口）
 *
 *   pnpm version:set 0.2.0        # 或 v0.2.0；更新根 / 所有 workspace 的 package.json + README 版本徽章
 *   pnpm version:check            # 校验根、workspace 与 README 徽章一致（接入 pnpm check / CI）
 *   pnpm version:set 0.2.0 --dry-run
 *
 * 设计：
 *   · 根 package.json 的 version 是「当前版本」唯一事实源；App 构建期注入（vite define）、
 *     scripts/image-push.sh 与 CI release-tag guard 都读它，界面 / 镜像脚本不再写死版本；
 *   · 脚本只批改「当前版本」声明：根 + apps/* + packages/* 的 package.json、README 的版本徽章、
 *     docs/NN-*.md 页眉的「版本：」；历史记录（如 M0 验收、已发布镜像摘要）不会被改写。
 *   · 零依赖、可重复执行；先全部校验再落盘，避免半更新。
 */
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const SEMVER = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/;
const VERSION_FIELD = /^(\s*"version":\s*")[^"]*(")/m;
const README_BADGE = /(https:\/\/img\.shields\.io\/badge\/version-)(\d+\.\d+\.\d+)(-blueviolet)/g;
const DOC_HEADING = /^(> 版本：)v\d+(?:\.\d+)*(?:（M\d+）)?/m;
const DOC_HEADING_ANY = /^(> 版本：)(v[^\s｜]+(?:（M\d+）)?)/m;

const rel = (file) => relative(ROOT, file) || file;
const fail = (message) => {
  console.error(`set-version: ${message}`);
  process.exit(1);
};
const readJson = (file) => {
  try {
    return JSON.parse(readFileSync(file, 'utf8'));
  } catch (error) {
    fail(`${rel(file)} 读取失败：${error.message}`);
  }
};

/** 发现需要同步的 package.json：根 + apps/* + packages/*（与 pnpm-workspace.yaml 一致） */
function manifestFiles() {
  const files = [join(ROOT, 'package.json')];
  for (const group of ['apps', 'packages']) {
    const dir = join(ROOT, group);
    if (!existsSync(dir)) continue;
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      if (!entry.isDirectory()) continue;
      const file = join(dir, entry.name, 'package.json');
      if (existsSync(file)) files.push(file);
    }
  }
  return files;
}

function readState() {
  const rootFile = join(ROOT, 'package.json');
  const rootPkg = readJson(rootFile);
  const version = rootPkg.version;
  if (typeof version !== 'string' || !SEMVER.test(version)) {
    fail(`根 package.json 的 version 不是 x.y.z：${JSON.stringify(version)}`);
  }
  const entries = manifestFiles().map((file) => ({
    file,
    text: readFileSync(file, 'utf8'),
    version: readJson(file).version,
  }));
  const readmeFile = join(ROOT, 'README.md');
  const readme = readFileSync(readmeFile, 'utf8');
  const badges = [...readme.matchAll(README_BADGE)];
  if (badges.length !== 1) {
    fail(`README.md 里应恰好有一个 version-x.y.z-blueviolet 徽章，实际 ${badges.length} 个`);
  }
  const docs = [];
  const docsDir = join(ROOT, 'docs');
  for (const name of readdirSync(docsDir).sort()) {
    if (!/^\d{2}-.*\.md$/.test(name)) continue;
    const file = join(docsDir, name);
    const text = readFileSync(file, 'utf8');
    const match = text.match(DOC_HEADING_ANY);
    if (!match) continue;
    docs.push({ file, text, version: match[2].replace(/^v/, '').replace(/（M\d+）$/, '') });
  }
  if (docs.length === 0) fail('docs/NN-*.md 里找不到「> 版本：」页眉');
  return { version, entries, readmeFile, readme, readmeVersion: badges[0][2], docs };
}

function check() {
  const state = readState();
  const bad = state.entries.filter((entry) => entry.version !== state.version);
  const badDocs = state.docs.filter((doc) => doc.version !== state.version);
  if (bad.length > 0 || state.readmeVersion !== state.version || badDocs.length > 0) {
    for (const entry of bad) {
      console.error(`  ✗ ${rel(entry.file)}: ${entry.version}（应为 ${state.version}）`);
    }
    if (state.readmeVersion !== state.version) {
      console.error(`  ✗ README.md: ${state.readmeVersion}（应为 ${state.version}）`);
    }
    for (const doc of badDocs) {
      console.error(`  ✗ ${rel(doc.file)}: ${doc.version}（应为 ${state.version}）`);
    }
    fail(`版本号不一致；先运行 pnpm version:set ${state.version}`);
  }
  console.log(
    `version-check: 通过（${state.version}；${state.entries.length} 个 package.json + README 徽章 + ${state.docs.length} 个文档页眉一致）`,
  );
}

function setVersion(arg, dryRun) {
  const target = String(arg).replace(/^v/, '');
  if (!SEMVER.test(target)) {
    fail(`版本号必须是 x.y.z（可带前缀 v），收到：${arg}`);
  }
  const state = readState();
  const changes = [];
  for (const entry of state.entries) {
    if (!VERSION_FIELD.test(entry.text)) fail(`${rel(entry.file)} 中找不到 version 字段`);
    const next = entry.text.replace(VERSION_FIELD, `$1${target}$2`);
    if (next !== entry.text) changes.push({ file: entry.file, next });
  }
  const nextReadme = state.readme.replace(README_BADGE, `$1${target}$3`);
  if (nextReadme !== state.readme) changes.push({ file: state.readmeFile, next: nextReadme });
  for (const doc of state.docs) {
    if (!DOC_HEADING.test(doc.text)) fail(`${rel(doc.file)} 的页眉版本写法无法识别`);
    const next = doc.text.replace(DOC_HEADING, `$1v${target}`);
    if (next !== doc.text) changes.push({ file: doc.file, next });
  }
  for (const change of changes) {
    console.log(`  ${dryRun ? '~' : '✓'} ${rel(change.file)}`);
  }
  if (dryRun) {
    console.log(`set-version: dry-run ${state.version} → ${target}（未写盘）`);
    return;
  }
  for (const change of changes) writeFileSync(change.file, change.next);
  console.log(
    changes.length > 0
      ? `set-version: ${state.version} → ${target}（${changes.length} 个文件；下一步可跑 pnpm version:check）`
      : `set-version: 已经是 ${target}（package.json / README / 文档页眉均已一致，无需修改）`,
  );
}

const args = process.argv.slice(2);
if (args.includes('--help') || args.includes('-h') || args.length === 0) {
  console.log('用法：pnpm version:set <x.y.z|vx.y.z> [--dry-run] | pnpm version:check');
  process.exit(args.length === 0 && !args.includes('--help') && !args.includes('-h') ? 1 : 0);
}
if (args.includes('--check')) {
  check();
} else {
  const positional = args.filter((arg) => !arg.startsWith('-'));
  if (positional.length !== 1) fail('需要且只需要一个版本号参数（如 0.2.0）');
  setVersion(positional[0], args.includes('--dry-run'));
}
