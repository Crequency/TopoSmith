# 参与开发

欢迎提 issue 与 PR。下面是你在这个仓库里工作最需要知道的几件事；**产品与引擎的设计理由**
在 [`docs/DECISIONS.md`](docs/DECISIONS.md)（每个决策都写了"为什么没选另一条路"与代价），
需求与验收标准在 [`docs/01-requirements.md`](docs/01-requirements.md)。

## 环境

| 依赖 | 版本 | 说明 |
|---|---|---|
| Node | **24.20.0**（`.nvmrc`，最低 `>=24.20.0`） | `nvm use` 切到 `.nvmrc`；CI、容器镜像与本地同一 pin（`pnpm node:check` 校验） |
| pnpm | 11（`packageManager` 字段已固定） | pnpm 11 不读项目 `.npmrc`，工作区配置写在 `pnpm-workspace.yaml` |
| Playwright 的 Chromium | 可选 | 只有 `pnpm screenshot` / `pnpm brand` 需要 |

```bash
nvm use           # 读取 .nvmrc（24.20.0）
pnpm install
pnpm dev          # 开发服务器（vite.config.ts 里固定 0.0.0.0:31006 + strictPort）
```

## 常用命令

| 命令 | 作用 |
|---|---|
| `pnpm dev` | 开发服务器 |
| `pnpm typecheck` | 四个包的全量类型检查（`tsc --noEmit`） |
| `pnpm test` | 引擎单测（纯 Node，无 jsdom） |
| `pnpm test:web` | 前端单测（几何 / 布局 / store / 预置场景行为） |
| `pnpm check` | 类型检查 + 两套单测 + semantic / contrast / version / docs 门禁 |
| `pnpm version:set 0.2.0` | 批量同步当前版本号（5 个 `package.json` + README 徽章 + 文档页眉；支持 `v` 前缀 / `--dry-run`） |
| `pnpm version:check` | 版本号一致性校验（已包含在 `pnpm check` 与 CI Verify） |
| `pnpm build` | 生产构建到 `apps/web/dist` |
| `pnpm preview` | 预览构建产物 |
| `pnpm screenshot` | 重新生成 README 的界面截图 |
| `pnpm brand` | 由 `assets/brand/mark.svg` 重新派生 favicon / PNG |

端到端脚本（真实 Chromium 驱动）**不在仓库里**：它们是本机验证脚本，改动画布交互、
侧栏布局或诊断面板时请在本机跑一遍，覆盖启动、四类诊断、多选与框选、对齐吸附、机柜与翻转、
标签拖拽、悬浮透视、侧栏页签与命令菜单以及性能预算。

## 代码约定

- **TypeScript strict**，`verbatimModuleSyntax`：类型导入要写 `import type`；
- **样式全部用 Tailwind 内联类名**，不引入语义 CSS 类、不用 `@apply`（唯一例外是
  `index.css` 的 `@import "tailwindcss"` 与少量全局基线）；
- **依赖方向严格单向**：`apps/web → @toposmith/anvil → @toposmith/catalog → @toposmith/schema`。
  内核（`packages/engine`）**零 DOM / 零 React**，能在 Node 下单测；
- **引擎里没有随机数与时钟**：时间这类外部输入一律当参数传进去（DNS 的 `nowMs` 就是例子），
  保证"同输入同输出"；
- 画布**不做任何网络语义判断**：能不能连、协商成多少，问引擎的 `negotiateLink`；
- **拖动设备期间 store 里的坐标是旧的**（D-71）：为了不每帧重渲染整棵界面，拖动中只有
  Canvas 内部的预览坐标在变，松手才 `moveDevices` 一次落位。任何"拖动中要读实时坐标"的
  功能，请读 `window.__toposmith.dragPreviewSnapshot()`（仅开发构建）或等松手后订阅；
  不要为了"实时"把 store 写回每一帧 —— 那是这条优化要解决的成本。
  同理，绘制侧要用 `previewWorld(world, moves)` 而不是读 `state.world`。

## 改一个功能时应该带上的东西

这个仓库的惯例是"**结论要能核对**"，所以一个可合并的改动通常包含：

1. **需求条目**：在 `docs/01-requirements.md` 加/改一条 FR，写清验收标准（可测的那种）；
2. **决策记录**：涉及取舍时在 `docs/DECISIONS.md` 追加一条，写背景、决策、代价；
3. **单测**：引擎逻辑落在 `packages/engine/src/__tests__`，前端纯函数与 store 行为落在
   `apps/web/src/lib/__tests__` / `src/state/__tests__`；
4. **文档同步**：受影响的 `docs/0x-*.md`（含本文与 `docs/09-deployment.md`）。

文案与注释用中文；提交信息也用中文，按 `feat/fix/docs/ci/refactor(scope): 摘要` 的风格写，
**说清"为什么"而不只是"改了什么"**。

## 预置场景

预置场景是**产品内容**，不是示例数据：每套场景都要演示一类能力，且说明里承诺的行为
会被 `presets.test.ts` 逐条验证（能通的通、该报的错报对、"有意留的坑"要能修好）。
写场景前请先看 `docs/01-requirements.md` 的 FR-55（三条建模约束）。

## 品牌与截图产物

品牌资产只有**一份几何事实来源**：`assets/brand/mark.svg`。其余全部由脚本派生，不要手改。

| 文件 | 用途 | 生成方式 |
|---|---|---|
| `assets/brand/mark.svg` | 图形标识（**与门 Gate**：纸色底砖 + 墨色与门 + 朱红输出点，64×64，**唯一几何来源**） | 手写 / 手改 |
| `assets/brand/favicon-16.svg` | 16px 标签栏用简化版（更粗的描边/更大的负形；由 `pnpm brand` 渲染 `favicon-16.png`） | 手写（改几何时同步） |
| `assets/brand/mark-mono.svg` | 单色印刷版（纸/墨双色反转），几何与 mark 相同、只换配色 | 手写（改几何时同步） |
| `assets/brand/mark-glyph.svg` | 无底字形版（`currentColor`），透明底、跟随文字颜色 | 手写（改几何时同步） |
| `assets/brand/wordmark-paths.json` | 字标轮廓化路径（Inter Bold + Noto Sans CJK SC，OFL；含 `idot`，i 点从字形路径中剔除、改由品牌色圆点绘制） | 由 fontTools 生成，不手改 |
| `assets/brand/social-text-paths.json` | 社交卡文案的轮廓化路径（Noto Sans SC，OFL） | 生成 / 不手改 |
| `assets/brand/logo-on-dark.svg` / `logo-on-light.svg` | 横版字标（README 按主题选择；由 mark + 字标路径生成） | `pnpm brand:lockup` |
| `assets/brand/social-card.svg` | 社交分享卡源（1200×630） | `pnpm brand:social` |
| `apps/web/public/` 下 favicon-16/32、apple-touch-icon、icon-192/512、og-image、favicon.svg | 应用实际引用的派生资产（favicon.svg 与 mark.svg 同一份；16px 来自 favicon-16.svg） | `pnpm brand`（**勿手工编辑**） |

常用命令：

```bash
pnpm brand          # mark.svg → favicon / PWA 图标 / og-image.png（需要 Playwright）
pnpm brand:lockup   # wordmark-paths.json → 两套横版字标
pnpm brand:social   # → social-card.svg（og-image 的源）
pnpm screenshot     # README 主图
```

改标识的顺序是：`mark.svg` / `favicon-16.svg` → `pnpm brand` → `pnpm brand:lockup`（字标里的标识同步）→
`pnpm brand:social` → `pnpm brand`（重出 og-image）。两个渲染脚本共用
`scripts/playwright.mjs` 的 Chromium 加载器（可用 `PLAYWRIGHT_PATH` 指向已有安装）。
当前品牌为 **与门 Gate**（纸 `#F3EEE1` / 墨 `#1B1A17` / 朱红 `#D2452B`）；不再使用旧 Fanout 与青色。

**真实环境里 git 图标不会自动刷新**：换了 favicon 之后，旧标签页 / 书签会继续显示缓存里的旧图，
这是浏览器行为，不是构建问题。发布后需要硬刷新或新开标签页才能看到新图标。

## 部署、打包与发版

见 [`docs/09-deployment.md`](docs/09-deployment.md)：静态托管与基路径、GitHub Pages、
容器镜像（Docker + Caddy）、端口策略、镜像仓库与推送；发版流程（版本号 → tag → tag CI → GitHub Release）
见该文档 §10。

要点：**合并到 main 不再自动部署**；只有推送 `vX.Y.Z` 且与根 `package.json` 版本一致的 tag 才会触发
GitHub Pages 部署。发版前先 `pnpm version:set X.Y.Z`，合并版本 PR 后打 tag 并推送。
