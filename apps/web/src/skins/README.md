# Skin 系统（M1）

> 六种设计语言 × 浅色 / 深色 = **12 套皮肤**，可在「设置 → 外观」即时切换（不重载、不重建拓扑、不改变推演结果）。

## 文件

| 文件 | 作用 |
|---|---|
| `registry.ts` | 皮肤 id / 中文名 / 预览色（仅 UI 用的小样本）与默认值；**不含完整的 12 套 token** |
| `skins.css` | **生成物**：`:root` 兜底（A1 浅色）+ 12 个 `[data-skin][data-mode]` 块，共 158 个 token/套 |
| `scripts/skins-data.mjs` | 设计数据：每个皮肤/模式的角色色（surface / ink 阶梯、状态色、画布基色、圆角、阴影、字体） |
| `scripts/build-skins.mjs` | 生成器 + 完整性校验 + 关键对比度报告（`pnpm skins`） |
| `lib/appearance.ts` | 规范化 / 解析跟随系统 / 把 `data-skin`、`data-mode`、`color-scheme`、`theme-color` 写到 DOM |
| `lib/settings.ts` | 用户设置新增 `appearance: { skin, mode }`，逐字段规范化，兼容旧存档 |
| `state/store.ts` | `setAppearance(patch)`：先改 DOM 再更新 store；不写场景/历史 |
| `render/palette.ts` | Canvas / SVG 读取 `--skin-canvas-*` / `--skin-device-*`，按 `skin|mode` 缓存 |
| `index.css` | `@theme inline` 把现有 43 个色阶、圆角、阴影、模糊、字体映射到 `--skin-*` |
| `index.html` | 首帧前内联脚本：读 localStorage + 系统明暗，先设 `data-skin` / `data-mode`（无闪烁） |

## 约定（改皮肤前先读）

- **只改外观，不改语义**：速率色（`lib/speed-color.ts` 固定色相锚点）、设备类型色（`--skin-device-*`）、成功/警告/失败/选中/路径/流向的语义不随皮肤改变；皮肤改变的是表面、墨色、材质、字体栈、圆角、阴影、网格与画布的非语义外观。
- **不改变几何 / 物理 / 命中 / LOD / 布局**：卡片、线缆、机柜、端口、标签、覆盖、吸附的尺寸与交互都属于 `CANVAS-CONTRACT`，不要放进 token。
- **Canvas token 必须是具体值**：`--skin-canvas-*` 与 `--skin-device-*` 不许写 `var()` 链（Canvas 读到的是原始字符串）。DOM token 由 `@theme inline` 映射，不直接出现在组件里。
- **默认**：A1 测绘图 + `mode: 'auto'`（跟随系统）；`:root` 兜底是 A1 浅色。`data-mode` 永远是解析后的 `light` / `dark`。
- **持久化**：`toposmith.ui.settings.v1` 的 `appearance` 字段；**不进 scenario JSON，不进分享链接 `#s=`**。设置是「我的外观」。
- **切换机制**：`setAppearance` 只改 settings + DOM 属性；`TopologyCanvas` / 图例 / 检查器 / `ChannelChart` 订阅 `settings.appearance` 重绘；`App` 不订阅，避免整棵树重渲染。系统明暗变化时由 `main.tsx` 调一次 `setAppearance({})` 触发订阅者。
- **可访问性**：弱文字保底 4.5:1（生成器对 slate-500/600、画布 muted/address/port label 做微调）；半径/阴影/模糊/字体是皮肤的一部分，但**不要**用皮肤名分支 JSX。
- **字体**：只用系统字体栈（无打包字体）；因为 Canvas 与 DOM 共用 `--skin-font-*`，切换后标签命中用同一字体测量。
- **构建**：12 套 token 全在 CSS，不进 JS；首屏把设置/关于/预置/快捷键弹窗改为按需加载以守住 600 kB 单包预算。

## 生成与检查

```bash
pnpm skins          # node scripts/build-skins.mjs：重写 skins.css，输出完整性 + 关键对比度最弱项
```

修改皮肤请改 `scripts/skins-data.mjs`（角色色）或 `scripts/build-skins.mjs`（推导规则），不要手改 `skins.css`。生成器会：
- 校验 12 个变体的 token 键集合一致；
- 打印关键文字/画布对照度最低的 15 项（当前最低约 4.5:1）。

## 范围与后续

- **M1（已完成）**：12 套 token 可即时切换、外观选择器、命令面板、持久化、无闪烁、Canvas/SVG/内联/原生表面、设置恢复默认、与门 Gate 品牌资产。
- **M2（已完成）**：区域材质（B2 黑色右栏 / A2 黑页签+黄选中 / B4 蓝墨标题条）；覆盖填充在浅色画布减淡；A2/B1/B4 走现役 Canvas + token，不再另造 mockup 几何（几何探针 12 套 0 差异）。
- **M3（已完成）**：签名装饰通过 `components/SkinOrnaments.tsx` + `components/skin-ornaments/*`（按皮肤懒加载、pointer-events-none）：A1 图框/标尺/图签、C1 标尺/坐标 HUD、B2 工单条、B4 蓝图图框/校核单/章、A2 FIG.01 + 巨型 01、B1 CH 读数窗/扫描线/螺丝。
- **M4（已完成）**：组件 className 全量迁移到语义色族（surface / ink / line / primary / success / warning / danger / on-emphasis），旧色阶类仅保留在 `@theme` 兼容层；`scripts/check-semantic.mjs` 接入 `pnpm check`，回退即失败（详见 `docs/DECISIONS.md` D-75）。
- **M5（已完成）**：画布母题数据化（A1 hatch、A2 反白卡头 / 点阵覆盖 / 块面标签、C1 点阵网格）；C1 工位控件（LOD / 工具轨 / 小地图，独立非 aria-hidden 交互层）；B1/B2/B4 细节；命令面板视觉 + 独立矩阵页签（5 页签 / 7 卡片 / 36 命令）。见 D-77。
- **M6（已完成）**：A2 元数据（「最近」页 / 分组 `01`–`07` 编号 / 卡头 `S-01` 短码）；左栏 3 页签 / 右栏 5 页签 / 8 卡片 / 37 命令；对比度门禁（`contrast:check`，12 变体 × 44 组）、12×2 截图矩阵与 CI `skin-qa` 浏览器任务。见 D-78。
- **M7（已完成）**：v0.2 UI 迭代 —— Lucide 图标补齐、全页设置 + 左侧二级导航、顶栏「更多操作」两级菜单、全部 9 个预置场景按真实卡片宽高重排（保留 OLT/4G/5G 8U）；设置页 / 菜单按需加载。见 D-79。
- **构建**：弹窗、设置页、顶栏菜单与六套装饰都按需加载；2026-12-24 M7 实测单包 596.15 kB（gzip 186.13 kB），初始另加载 jsx-runtime 8.77 kB + 当前皮肤装饰（A1 4.61 kB），合计约 610 kB；CSS 127.99 kB（gzip 20.74 kB）。
- 默认皮肤、语义色政策等决策见 `docs/DECISIONS.md` 的 D-73 / D-75 / D-77 / D-78 / D-79。
