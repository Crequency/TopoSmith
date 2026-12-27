#!/usr/bin/env node
/**
 * Node 版本 pin 一致性检查（零依赖，接入 pnpm check / CI Verify）。
 *
 * `.nvmrc` 是本地 / CI / 镜像的同一 Node 版本来源：
 *   · .nvmrc              精确 24.20.0
 *   · package.json        engines.node 最低版本 >=24.20.0
 *   · Dockerfile          ARG NODE_VERSION=24.20.0 + node:${NODE_VERSION}-alpine + 构建内校验
 *   · .github/workflows   setup-node 全部用 node-version-file: .nvmrc
 *
 * 改 Node 版本时改 .nvmrc 和 Dockerfile/engines 后跑 `pnpm node:check`；它是门禁，不是自动改写器。
 */
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const SEMVER = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/;
const fail = (message) => {
  console.error(`node-check: ${message}`);
  process.exit(1);
};

const nvmrc = readFileSync(join(ROOT, '.nvmrc'), 'utf8').trim();
if (!SEMVER.test(nvmrc)) fail(`.nvmrc 不是精确 x.y.z：${JSON.stringify(nvmrc)}`);
const version = nvmrc;
const errors = [];

const pkg = JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8'));
const engine = pkg.engines?.node;
if (engine !== `>=${version}`) {
  errors.push(`package.json engines.node = ${JSON.stringify(engine)}（应为 ">=${version}"）`);
}

const dockerfile = readFileSync(join(ROOT, 'Dockerfile'), 'utf8');
if (!dockerfile.includes(`ARG NODE_VERSION=${version}`)) {
  errors.push(`Dockerfile 缺少 ARG NODE_VERSION=${version}`);
}
if (!dockerfile.includes('FROM node:${NODE_VERSION}-alpine')) {
  errors.push('Dockerfile 的构建阶段应使用 FROM node:${NODE_VERSION}-alpine');
}
if (!dockerfile.includes('$(cat .nvmrc)') || !dockerfile.includes('NODE_VERSION')) {
  errors.push('Dockerfile 应在构建阶段校验 .nvmrc 与 NODE_VERSION 一致');
}

const ci = readFileSync(join(ROOT, '.github/workflows/ci.yml'), 'utf8');
const setupNode = (ci.match(/uses: actions\/setup-node@v4/g) ?? []).length;
const fromFile = (ci.match(/node-version-file: \.nvmrc/g) ?? []).length;
if (setupNode === 0) errors.push('CI 里找不到 actions/setup-node');
if (fromFile !== setupNode) {
  errors.push(`CI 的 setup-node 应全部使用 node-version-file: .nvmrc（${fromFile}/${setupNode}）`);
}
if (/^\s*node-version:/m.test(ci)) {
  errors.push('CI 里仍有硬编码 node-version: 行，应移除并改用 node-version-file: .nvmrc');
}

if (errors.length > 0) {
  console.error('node-check: 失败：');
  for (const error of errors) console.error(`  ✗ ${error}`);
  process.exit(1);
}
console.log(`node-check: 通过（Node ${version}；.nvmrc / package.json engines / Dockerfile / CI ×${setupNode} 一致）`);
