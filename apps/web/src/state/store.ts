/**
 * 应用状态（zustand 单一 store）
 *
 * 唯一事实源是 `scenario`（拓扑）；`world` 是**派生**的，每次拓扑变更后重算。
 * 派生世界不进持久化 —— 于是"结果永远与事实一致"，不存在把过期推演结果写进文件的风险
 * （docs/04-architecture.md §4）。
 */

import { create } from 'zustand';
import {
  defaultDeviceName,
  defaultPortModule,
  defaultPortRole,
  defaultPortSpeed,
  instantiate,
  isRackable,
  portIdFor,
  suggestPortName,
  templateByKey,
} from '@toposmith/catalog';
import {
  batchReachability as runBatchReachability,
  bandwidth as runBandwidth,
  buildWorld,
  compareReachability,
  diffScenarios,
  dnsPath as runDnsPath,
  negotiateLink,
  pathTrace as runPathTrace,
  ping as runPing,
  type BatchMatrix,
  type BatchMatrixRejection,
  type DiagResult,
  type DnsSessionCache,
  runExam as runExamAssertions,
  type ExamOutcome,
  type ReachabilityImpact,
  type ScenarioDiff,
  type World,
} from '@toposmith/anvil';
import { EXAM_QUESTIONS } from '../lib/exam-questions';

/** 场景对比的结果：结构化差异 + 可达性影响（UI 一次拿到两张表） */
export interface DiffResult {
  diff: ScenarioDiff;
  impact: ReachabilityImpact;
}
import {
  DEFAULT_ACTIVE_RIGHT,
  LAYOUT_STORAGE_KEY,
  LEGACY_SPLIT_KEY,
  clampSidebarWidth,
  defaultLayout,
  fallbackActiveTab,
  moveCardIds,
  normalizeLayout,
  pruneRecentDevices,
  recordRecentDevice,
  type SidebarSide,
  type UiLayout,
} from '../lib/panels';
import {
  SITE_DEFAULT_WALL_HEIGHT_M,
  SITE_DEFAULT_WALL_THICKNESS_M,
  SITE_MATERIAL_IDS,
  SITE_OBSTACLE_DEFAULTS,
  WORLD_UNITS_PER_METER,
  deviceCenter,
  emptySite,
  parseScenarioJson,
  type Cable,
  type CableType,
  type Device,
  type Port,
  type PortMedium,
  type PortRole,
  type WirelessRadio,
  type PortSide,
  type Scenario,
  type Site,
  type SiteDevicePlacement,
  type SiteMaterialId,
  type SiteObstacle,
  type SiteObstacleKind,
  type SitePoint,
  type SiteWall,
} from '@toposmith/schema';
import { History } from '../lib/history';
import {
  DEFAULT_SETTINGS,
  loadStoredSettings,
  normalizeWirelessAnimationSetting,
  persistSettings,
  type UserSettings,
  type WirelessAnimationSetting,
} from '../lib/settings';
import { applyAppearance, normalizeAppearance } from '../lib/appearance';
import type { Appearance } from '../skins/registry';
import {
  NODE_H,
  NODE_W,
  MAX_RACK_HEIGHT_U,
  MAX_RACK_UNITS,
  MIN_RACK_HEIGHT_U,
  MIN_RACK_UNITS,
  alignBoxes,
  cardHeightOf,
  cardWidthOf,
  distributeBoxes,
  findFreeSlot,
  rackContainsPoint,
  rackMountPosition,
  rackUnitsOf,
  snapToGrid,
  type AlignMode,
  type Box,
  type DistributeAxis,
} from '../lib/geometry';
import { MAX_ZOOM, MIN_ZOOM, computeFit, worldContentBounds } from '../lib/fit';
import { clampCardWidth } from '../lib/geometry';
import {
  DEFAULT_PRESET_KEY,
  buildEmptyScenario,
  presetByKey,
} from '../scenarios';

const STORAGE_KEY = 'toposmith.scenario.v1';

/** 「常规」设置里展示存储位置用（与真正读写场景的键是同一个值，避免两处各写一份） */
export const SCENARIO_STORAGE_KEY = STORAGE_KEY;

/** 各类线缆的默认长度（米）—— 用户可改，这里只是合理的起点 */
export const DEFAULT_LENGTH: Record<CableType, number> = {
  cat5: 10,
  cat5e: 10,
  cat6: 10,
  cat6a: 10,
  'lc-om3': 100,
  'lc-om4': 150,
  'lc-sm': 1000,
  dac: 3,
  wireless: 0,
};

/** 尊重系统的"减少动态效果"设置（NFR-10 可访问性的一部分） */
export const PREFERS_REDUCED_MOTION =
  typeof window !== 'undefined' &&
  typeof window.matchMedia === 'function' &&
  window.matchMedia('(prefers-reduced-motion: reduce)').matches;

/* ────────────────────────────── 选择 ────────────────────────────── */

export interface Selection {
  devices: string[];
  cables: string[];
  /** 单独选中某个端口（点击端口图元），用于编辑端口详情 */
  port?: { deviceId: string; portId: string };
}

export const EMPTY_SELECTION: Selection = { devices: [], cables: [] };

export function selectionCount(selection: Selection): number {
  return selection.devices.length + selection.cables.length + (selection.port ? 1 : 0);
}

export function isDeviceSelected(selection: Selection, deviceId: string): boolean {
  return selection.devices.includes(deviceId);
}

export function isCableSelected(selection: Selection, cableId: string): boolean {
  return selection.cables.includes(cableId);
}

export function isPortSelected(
  selection: Selection,
  deviceId: string,
  portId: string,
): boolean {
  return selection.port?.deviceId === deviceId && selection.port.portId === portId;
}

/* ────────────────────────────── 3D 空间（Issue #12） ────────────────────────────── */

/** 空间元素的两种类别（选择 / 删除时用于定位） */
export type SiteElementKind = 'wall' | 'obstacle';

/** 新障碍物的草稿（与 contract.ts 的 SiteObstacleDraft 结构一致；尺寸由画布拖出，其余取默认值） */
export interface SiteObstacleInput {
  kind: SiteObstacleKind;
  x: number;
  z: number;
  widthM: number;
  depthM: number;
}

/** 可编辑的墙体字段（位置 a/b 由画墙工具决定，Phase 1 不做拖点改线） */
export type SiteWallPatch = Partial<Pick<SiteWall, 'material' | 'heightM' | 'thicknessM'>>;

/** 可编辑的障碍物字段（kind 由工具决定；支持改名与尺寸/材质调整） */
export type SiteObstaclePatch = Partial<
  Pick<SiteObstacle, 'material' | 'heightM' | 'widthM' | 'depthM' | 'name'>
>;

/** 撤销/重做的可用状态（UI 需要响应式地灰显按钮） */
export interface HistoryInfo {
  canUndo: boolean;
  canRedo: boolean;
  undoLabel?: string;
  redoLabel?: string;
}

/* ────────────────────────────── 视图 / 动画 ────────────────────────────── */

export interface Viewport {
  x: number;
  y: number;
  k: number;
}

export interface LinkDraft {
  deviceId: string;
  portId: string;
}

export interface Toast {
  text: string;
  level: 'info' | 'warn' | 'error';
}

export interface AnimationState {
  /** 每次运行诊断或手动重放都会自增，画布据此重置粒子 */
  token: number;
  playing: boolean;
  /** 播放倍率 */
  rate: number;
}

export interface DiagState {
  srcId: string;
  dstIp: string;
  dnsName: string;
  /** 当源/目标是由"选中两台设备"自动填入时，记录来源用于 UI 提示 */
  fromSelection?: { srcId: string; dstId: string };
  result: DiagResult | null;
  /** 结果产生时的场景版本，用于提示"拓扑已改动，结果可能过期" */
  ranOn: string | null;
  cache: DnsSessionCache;
}

/**
 * 批量可达性（FR-21）
 *
 * 两个集合都存**设备 id**（不是 IP）：矩阵的目标地址由引擎从 World 解析，
 * 于是"改了某台设备的地址"后重新跑一次就能得到新结论，不需要 UI 自己同步。
 * 与单对诊断一样，结果带 `ranOn` 版本，拓扑改动后提示过期而不是继续当真。
 */
export interface BatchState {
  srcIds: string[];
  dstIds: string[];
  result: BatchMatrix | null;
  /**
   * 是否正在计算。
   *
   * 批量矩阵目前是**同步**计算：810 台场景里 400 对约 2.5 s。
   * 为了不让按钮点下去毫无反应，runBatch 先把 running 置 true、让出一帧给浏览器绘制，
   * 再开始算；UI 在 running 期间显示「计算中…」并禁用按钮。
   * 2500 对约 15 s —— 这个量级在 M0 只做了"有反馈的阻塞"，worker/增量留到 M1。
   */
  running: boolean;
  /** 超限拒绝：保留实际对数与上限，UI 直接展示，不产生半张矩阵 */
  rejected: BatchMatrixRejection | null;
  ranOn: string | null;
  /** 本次矩阵计算耗时（毫秒，仅 UI 展示；不参与任何推演结论） */
  durationMs: number | null;
}

/**
 * 场景对比（FR-89）
 *
 * 「参照」是一份导入的场景快照（通常是改动前的导出），不是历史记录 ——
 * 用户明确选了哪份就去比哪份，工具不替他猜"上一次"。
 */
export interface DiffState {
  /** 参照场景（导入的 JSON）；null = 还没选 */
  reference: Scenario | null;
  /** 参照来自哪个文件名 / 来源，纯展示 */
  referenceLabel: string | null;
  /** 对比结果；null = 还没跑 */
  result: DiffResult | null;
  running: boolean;
  /** 超限拒绝：保留实际对数与上限 */
  rejected: { pairCount: number; maxPairs: number } | null;
  ranOn: string | null;
  durationMs: number | null;
}

/**
 * 教学判分（FR-90）
 *
 * 题目来自内置题库（lib/exam-questions.ts），跑一次得到逐条 pass/fail 与证据链。
 * 结果里带 ranOn：拓扑改动后提示过期，而不是让用户对着旧结论。
 */
export interface ExamState {
  /** 当前题目 key；null = 还没选 */
  questionKey: string | null;
  outcome: ExamOutcome | null;
  ranOn: string | null;
  durationMs: number | null;
}

/** 全页设置的分类（左侧二级导航）；默认打开「外观」 */
export type SettingsSection = 'appearance' | 'interaction' | 'shortcuts' | 'general' | 'about';

/** 打开设置页时的默认分类：与工具栏齿轮、命令菜单「打开设置…」的落点一致 */
export const DEFAULT_SETTINGS_SECTION: SettingsSection = 'appearance';

interface AppState {
  scenario: Scenario;
  world: World;
  selection: Selection;
  viewport: Viewport;
  /** 画布可视区尺寸（由画布上报）：节点树的"定位到设备"需要它来居中 */
  canvasSize: { width: number; height: number };
  linkMode: boolean;
  linkDraft: LinkDraft | null;
  cableDefaults: { type: CableType; lengthM: number };
  /** 网格吸附开关（按住 Alt 可临时关闭） */
  snapEnabled: boolean;
  diag: DiagState;
  batch: BatchState;
  diff: DiffState;
  exam: ExamState;
  animation: AnimationState;
  history: HistoryInfo;
  toast: Toast | null;
  /** 侧栏卡片布局（顺序 / 折叠 / 权重 / 宽度）—— 使用偏好，与拓扑分开落盘 */
  uiLayout: UiLayout;
  /** 正在被拖动的卡片（拖拽期间高亮，并让其它卡片显示插入位） */
  draggingCard: { cardId: string; side: SidebarSide } | null;
  /** 拖拽时的插入位：落在哪一侧的第几格 */
  cardDropTarget: { side: SidebarSide; index: number } | null;
  /** 命令菜单（Ctrl/Cmd+Shift+P）是否打开 */
  paletteOpen: boolean;
  /**
   * 用户设置（使用偏好，与拓扑分开落盘）：无线动画的表现形式（FR-86）与外观（Skin）。
   * 两层结构：`wirelessAnimation` 决定"统一覆盖"还是"遵照每台设备"，`appearance` 是皮肤 + 浅/深。
   */
  settings: UserSettings;
  /** 全页设置是否打开（打开时铺满工作区，工具栏与画布暂时不渲染） */
  settingsOpen: boolean;
  /** 设置页左侧导航当前选中的分类 */
  settingsSection: SettingsSection;
  /** 3D 空间工作区是否打开（打开时铺满工作区，工具栏/画布/侧栏暂时不渲染） */
  siteOpen: boolean;
  /** 预置场景弹窗是否打开（工具栏与命令面板共用） */
  presetOpen: boolean;

  /* 视图与选择 */
  select: (selection: Selection) => void;
  selectOneDevice: (deviceId: string | null) => void;
  selectOneCable: (cableId: string) => void;
  selectPort: (deviceId: string, portId: string) => void;
  setSnapEnabled: (enabled: boolean) => void;
  /* 侧栏布局（FR-69 / FR-70） */
  setSidebarWidth: (side: SidebarSide, width: number) => void;
  moveCard: (cardId: string, side: SidebarSide, index: number) => void;
  toggleCardCollapsed: (cardId: string) => void;
  setCardWeights: (weights: Record<string, number>) => void;
  resetLayout: () => void;
  /** 清空「最近」页的记录（使用偏好，不进撤销历史） */
  clearRecentDevices: () => void;
  beginCardDrag: (cardId: string, side: SidebarSide) => void;
  setCardDropTarget: (target: { side: SidebarSide; index: number } | null) => void;
  endCardDrag: () => void;
  /* 用户设置（FR-86） */
  setWirelessAnimation: (setting: WirelessAnimationSetting) => void;
  /** 局部更新外观；先改 DOM 再更新 store，保证订阅者重绘时 CSS 变量已是新皮肤 */
  setAppearance: (patch: Partial<Appearance>) => void;
  resetSettings: () => void;
  /** 打开全页设置；可指定分类（未指定时默认「外观」） */
  openSettings: (section?: SettingsSection) => void;
  closeSettings: () => void;
  /** 切换设置页的左侧导航分类（保持打开状态） */
  setSettingsSection: (section: SettingsSection) => void;
  openPresetDialog: () => void;
  closePresetDialog: () => void;

  /* 3D 空间（Issue #12） */
  /** 打开全页 3D 空间工作区（App 按需加载 SiteWorkspace，Three.js 不进首屏包） */
  openSite: () => void;
  closeSite: () => void;
  /**
   * 空间编辑：墙体 / 障碍物 / 模板。
   *
   * 全部走 `mutateSite`：记入既有 History（可撤销/重做）、自动持久化与导出/分享，
   * 但**不重建 World** —— 空间层不参与当前 2D 推演，只把 `world.scenario` 引用换成新场景。
   * 场景初始没有 `site` 时，首次编辑自动补上 `emptySite()`。
   */
  addSiteWall: (a: SitePoint, b: SitePoint) => string | null;
  addSiteObstacle: (draft: SiteObstacleInput) => string | null;
  removeSiteElement: (kind: SiteElementKind, id: string) => void;
  updateSiteWall: (id: string, patch: SiteWallPatch) => void;
  updateSiteObstacle: (id: string, patch: SiteObstaclePatch) => void;
  /** 用「已生成的空间模板」替换整个空间层（模板数据由 SiteWorkspace 懒加载 chunk 提供，不进首屏） */
  applySiteTemplate: (template: Site, name: string) => void;
  /**
   * 3D 空间内的设备落位（空间层坐标）：只改 `devicePlacements`，绝不改 2D `x/y`。
   * 逻辑坐标与空间坐标独立，见 D-82 / 同步讨论。
   */
  moveSiteDevice: (deviceId: string, point: SitePoint) => void;
  /**
   * 在 3D 空间内新增设备：走与 2D 相同的逻辑构造（devices/cables 单一事实源），
   * 2D 给一个独立的默认布局位置，3D 落位用传入的空间点；新设备同时出现在两层。
   */
  addSiteDevice: (templateKey: string, point: SitePoint) => string | null;
  /** 在 3D 空间内删除设备：走逻辑删除（连带线缆/机柜关系），2D 与 3D 同步消失。 */
  deleteSiteDevice: (deviceId: string) => void;
  /* 命令菜单（FR-71） */
  openPalette: () => void;
  closePalette: () => void;
  togglePalette: () => void;
  toggleDevice: (deviceId: string) => void;
  toggleCable: (cableId: string) => void;
  selectManyDevices: (deviceIds: string[]) => void;
  clearSelection: () => void;
  setViewport: (viewport: Viewport) => void;
  setCanvasSize: (size: { width: number; height: number }) => void;
  /** 选中某设备并把视口居中到它（节点树双击用） */
  focusDevice: (deviceId: string) => void;
  zoomAt: (factor: number, screenX: number, screenY: number) => void;
  fitView: () => void;

  /* 连线 */
  setLinkMode: (on: boolean) => void;
  clickPort: (deviceId: string, portId: string) => void;
  cancelLink: () => void;
  setCableDefaults: (patch: Partial<{ type: CableType; lengthM: number }>) => void;

  /* 拓扑编辑 */
  addDevice: (templateKey: string, x: number, y: number) => void;
  moveDevices: (
    moves: { deviceId: string; x: number; y: number }[],
    options?: { label?: string; mergeKey?: string },
  ) => void;
  patchDevice: (deviceId: string, fn: (device: Device) => void) => void;
  patchPort: (deviceId: string, portId: string, patch: Partial<Port>) => void;
  addPort: (
    deviceId: string,
    spec?: { medium?: PortMedium; speedMbps?: number; role?: PortRole; side?: PortSide },
  ) => void;
  removePort: (deviceId: string, portId: string) => void;
  patchCable: (cableId: string, patch: Partial<Cable>) => void;
  /**
   * 把"与对端之间的链路"整体设为 / 解除链路聚合（FR-66）。
   *
   * 聚合是**一对设备之间的组**，所以一次改的是同对端的所有线缆 ——
   * 一根线谈不上聚合，只改一根还会留下"孤零零的聚合成员"这种坏数据。
   */
  setBonded: (cableId: string, bonded: boolean) => void;
  /**
   * 切换当前页签（左、右两侧都走这里）：页面在左栏就更新 `activeLeft`，
   * 在右栏就更新 `activeRight`。
   *
   * 只接受某一侧真实存在的页面：页签会被拖到另一侧，落盘的选中项可能指着
   * 一个已经搬走的页面（那种情况下保持原选中，渲染时会兜底挑第一页）。
   */
  setActiveTab: (cardId: string) => void;
  removeCable: (cableId: string) => void;
  deleteSelection: () => void;
  alignSelection: (mode: AlignMode) => void;
  distributeSelection: (axis: DistributeAxis) => void;

  /* 机柜容器 */
  mountDevice: (deviceId: string, rackId: string, preferredStartU?: number) => void;
  unmountDevice: (deviceId: string) => void;
  flipRack: (rackId: string) => void;
  flipDevice: (deviceId: string) => void;
  setRackHeight: (rackId: string, heightU: number) => void;
  setDeviceRackUnits: (deviceId: string, units: number) => void;
  /** 调整未上架设备的卡片宽度（世界坐标，FR-49） */
  setDeviceWidth: (deviceId: string, width: number) => void;

  /* 撤销 / 重做 */
  beginHistory: (label: string) => void;
  commitHistory: () => void;
  undo: () => void;
  redo: () => void;
  loadScenario: (scenario: Scenario) => void;
  /** 载入某个预置场景（key 见 scenarios/index.ts 的 PRESETS） */
  loadPreset: (key: string) => void;
  resetScenario: () => void;
  clearScenario: () => void;
  exportJson: () => string;
  importJson: (text: string) => string | null;

  /* 诊断与动画 */
  setDiagSrc: (deviceId: string) => void;
  setDiagDst: (ip: string) => void;
  setDnsName: (name: string) => void;
  runDiag: (kind: 'ping' | 'trace' | 'bandwidth' | 'dns') => void;
  clearDnsCache: () => void;
  /* 批量可达性（FR-21） */
  setBatchSources: (deviceIds: string[]) => void;
  setBatchTargets: (deviceIds: string[]) => void;
  runBatch: () => void;
  /* 场景对比（FR-89） */
  setDiffReference: (reference: Scenario | null, label: string | null) => void;
  runDiff: () => void;
  /* 教学判分（FR-90） */
  setExamQuestion: (key: string | null) => void;
  runExam: () => void;
  replayFlow: () => void;
  toggleFlow: () => void;
  setFlowRate: (rate: number) => void;

  showToast: (text: string, level?: Toast['level']) => void;
  dismissToast: () => void;
}

/* ────────────────────────────── 持久化 ────────────────────────────── */

function loadStoredScenario(): Scenario {
  try {
    const raw = typeof localStorage === 'undefined' ? null : localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = parseScenarioJson(raw);
      if (parsed.ok) return parsed.scenario;
    }
  } catch {
    // 存档损坏不应阻塞应用启动：退回默认预置场景
  }
  // 没有任何存档（或存档坏了）：用登记表里的默认预置场景
  return (presetByKey(DEFAULT_PRESET_KEY)?.build() ?? buildEmptyScenario());
}

function persist(scenario: Scenario): void {
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(scenario));
    }
  } catch {
    // 存储配额或隐私模式：忽略，不影响本次会话
  }
}

/**
 * 布局落盘（FR-69 / FR-70）
 *
 * 和拓扑分开存：布局是"使用偏好"，换场景、清空拓扑都不该把它重置回去；
 * 反过来，改布局也不该污染拓扑的存档（否则导出/导入会把别人的界面偏好带过去）。
 */
function persistLayout(layout: UiLayout): void {
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(LAYOUT_STORAGE_KEY, JSON.stringify(layout));
    }
  } catch {
    /* 同上：写不进去不影响使用 */
  }
}

/** 读布局；没有新档时用 FR-60 时代的分割比例兜底（老用户的高度偏好不该丢） */
function loadStoredLayout(): UiLayout {
  try {
    if (typeof localStorage === 'undefined') return defaultLayout();
    const raw = localStorage.getItem(LAYOUT_STORAGE_KEY);
    const legacyRaw = localStorage.getItem(LEGACY_SPLIT_KEY);
    const legacy = legacyRaw === null ? null : Number(legacyRaw);
    if (!raw) {
      return normalizeLayout(null, Number.isFinite(legacy) ? legacy : null);
    }
    return normalizeLayout(JSON.parse(raw) as unknown, Number.isFinite(legacy) ? legacy : null);
  } catch {
    return defaultLayout();
  }
}

/* ────────────────────────────── store ────────────────────────────── */

const initialScenario = loadStoredScenario();

function initialDiag(world: World): DiagState {
  // 默认源：第一台"有地址的终端设备"，用户一打开就能直接跑诊断
  const terminal = world.ordered.find(
    (device) => world.addresses.has(device.id) && device.client !== undefined,
  );
  // 默认目标：优先公网侧设备 —— 这样第一次点「可达性」就能看到 NAT 与逐跳路径
  const publicDevice = world.ordered.find(
    (device) => device.kind === 'cloud' && world.addresses.has(device.id),
  );
  return {
    srcId: terminal?.id ?? '',
    dstIp: publicDevice ? (world.addresses.get(publicDevice.id)?.[0]?.ip ?? '') : '',
    dnsName: 'www.example.com',
    result: null,
    ranOn: null,
    cache: new Map(),
  };
}

/**
 * 批量区块的默认选择：**全部有地址的设备**（FR-21 验收 1）。
 *
 * 大场景（810 台）里这会立刻超过 2500 对上限 —— 这是有意的：
 * 用户一打开就能看到"当前范围不可跑"，再按机房/网段缩小，而不是替用户偷偷截断。
 */
function initialBatch(world: World): BatchState {
  const ids = world.ordered
    .filter((device) => world.addresses.has(device.id))
    .map((device) => device.id);
  return {
    srcIds: ids,
    dstIds: ids,
    result: null,
    running: false,
    rejected: null,
    ranOn: null,
    durationMs: null,
  };
}

/** 教学判分的初始状态：默认选中第一题，但还没跑 */
function initialExam(): ExamState {
  return { questionKey: EXAM_QUESTIONS[0]?.key ?? null, outcome: null, ranOn: null, durationMs: null };
}

/** 场景对比的初始状态：没有参照、没有结果 */
function initialDiff(): DiffState {
  return {
    reference: null,
    referenceLabel: null,
    result: null,
    running: false,
    rejected: null,
    ranOn: null,
    durationMs: null,
  };
}

const initialWorld = buildWorld(initialScenario);
/** 侧栏布局：读盘一次，之后由布局动作直接改 store 并落盘 */
let layoutState = loadStoredLayout();
// 落盘的最近记录可能来自旧场景：启动时按当前场景剔一遍（不写盘；下次布局变更自然带上）
{
  const pruned = pruneRecentDevices(layoutState.recentDevices, initialWorld.devices.keys());
  if (pruned.length !== layoutState.recentDevices.length) {
    layoutState = { ...layoutState, recentDevices: pruned };
  }
}

function deviceBox(device: Device): Box {
  return { x: device.x, y: device.y, w: cardWidthOf(device), h: cardHeightOf(device) };
}

/**
 * 生成"当前集合内唯一"的 id。
 *
 * 不能用 `Date.now()` 单独作后缀：同一毫秒内连续创建（脚本批量建图、拖入多台同型号设备）
 * 会得到相同 id —— 表现为 React key 冲突、`world.devices` 里互相覆盖（实测踩过）。
 */
function uniqueId(prefix: string, taken: Set<string>): string {
  const base = `${prefix}-${Date.now().toString(36)}`;
  let id = base;
  let attempt = 0;
  while (taken.has(id)) {
    attempt += 1;
    id = `${base}-${attempt}`;
  }
  return id;
}

/* ── 3D 空间辅助（纯函数，便于单测与复用） ── */

function isFiniteNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value);
}

function isSiteMaterialId(value: unknown): value is SiteMaterialId {
  return typeof value === 'string' && (SITE_MATERIAL_IDS as string[]).includes(value);
}

/** 空间坐标保留 2 位小数（厘米级），避免拖拽浮点尾巴写进存档 */
function roundSiteMeters(value: number): number {
  const rounded = Math.round(value * 100) / 100;
  return Object.is(rounded, -0) ? 0 : rounded;
}

/** 把尺寸/高度钳到合法范围，并保留 2 位小数；非法值退回当前值 */
function clampSiteMeters(value: unknown, fallback: number, min: number, max: number): number {
  if (!isFiniteNumber(value)) return fallback;
  return Math.min(max, Math.max(min, roundSiteMeters(value)));
}

/** 下一个唯一积木 id：`site-wall-N` / `site-obstacle-N`；扫描墙体与障碍物两边的 id 防冲突 */
function nextSiteElementId(site: Site, prefix: 'site-wall' | 'site-obstacle'): string {
  const taken = new Set<string>([...site.walls.map((wall) => wall.id), ...site.obstacles.map((item) => item.id)]);
  let n = 1;
  while (taken.has(`${prefix}-${n}`)) n += 1;
  return `${prefix}-${n}`;
}

/**
 * 空间层设备落位：2D 位置只用于建立初始 3D 坐标（打开空间 / 逻辑新增设备时），
 * 之后两层位置独立；2D  Move 永远不会改写它。
 */
function placementFrom2D(device: Device): SiteDevicePlacement {
  const center = deviceCenter(device);
  return {
    x: roundSiteMeters(center.x / WORLD_UNITS_PER_METER),
    z: roundSiteMeters(center.y / WORLD_UNITS_PER_METER),
  };
}

/**
 * 把 `site.devicePlacements` 与当前逻辑设备集合同步：补齐缺失落位、剔除已删除设备。
 * 只在逻辑拓扑变化 / 打开空间 / 空间编辑时做一次性物化；不是每帧坐标跟随。
 * 返回新的 Scenario（有变化）或 null（无需改动）。
 */
function syncSitePlacements(scenario: Scenario): Scenario | null {
  if (!scenario.site && scenario.devices.length === 0) return null;
  const site = scenario.site ?? emptySite();
  const previous = site.devicePlacements ?? {};
  const next: Record<string, SiteDevicePlacement> = {};
  for (const device of scenario.devices) {
    const existing = previous[device.id];
    next[device.id] = existing ? { ...existing } : placementFrom2D(device);
  }
  const previousKeys = Object.keys(previous);
  const nextKeys = Object.keys(next);
  const same =
    scenario.site !== undefined &&
    previousKeys.length === nextKeys.length &&
    nextKeys.every((key) => previous[key] !== undefined);
  if (same) return null;
  return { ...scenario, site: { ...site, devicePlacements: next } };
}

/** 删除设备 / 线缆的共享逻辑（2D deleteSelection 与 3D deleteSiteDevice 共用） */
function removeLogicalElements(draft: Scenario, deviceIds: Set<string>, cableIds: Set<string>): void {
  const removedRacks = new Set(
    draft.devices.filter((d) => deviceIds.has(d.id) && d.rack).map((d) => d.id),
  );
  draft.devices = draft.devices.filter((d) => !deviceIds.has(d.id));
  draft.cables = draft.cables.filter(
    (c) =>
      !cableIds.has(c.id) && !deviceIds.has(c.a.deviceId) && !deviceIds.has(c.b.deviceId),
  );
  for (const device of draft.devices) {
    if (device.mount && removedRacks.has(device.mount.rackId)) device.mount = undefined;
  }
}

/** 历史栈是模块级单例：它只在 store 的动作里被访问，不需要参与 React 渲染 */
const history = new History<Scenario>(60, 1200);

export const useApp = create<AppState>((set, get) => {
  const historyInfo = (): HistoryInfo => ({
    canUndo: history.canUndo,
    canRedo: history.canRedo,
    undoLabel: history.undoLabel,
    redoLabel: history.redoLabel,
  });

  /**
   * 场景换掉 / 设备被删后，把「最近」里已经不在世界里的 id 剔掉。
   *
   * 返回整理后的布局；没有变化时返回 null（不落盘、不触发重渲染）。
   * 只改使用偏好：不写拓扑存档、不进撤销栈。
   */
  const pruneRecents = (world: World): UiLayout | null => {
    const current = get().uiLayout;
    if (current.recentDevices.length === 0) return null;
    const pruned = pruneRecentDevices(current.recentDevices, world.devices.keys());
    if (pruned.length === current.recentDevices.length) return null;
    const next: UiLayout = { ...current, recentDevices: pruned };
    layoutState = next;
    persistLayout(next);
    return next;
  };

  /**
   * 拓扑变更的统一入口：克隆 → 改 → 记历史 → 存 → 重建世界。
   * 所有编辑动作都必须走这里，否则会出现"界面改了但推演没跟上"的漂移。
   *
   * @param options.label    显示在撤销提示里的操作名
   * @param options.mergeKey 相同 key 的连续改动在合并窗口内只记一条历史
   *                         （否则敲一次设备名会产生十几个历史条目）
   */
  /**
   * 拓扑变更的统一入口：克隆 → 改 → 记历史 → 存 → 重建世界。
   * 所有编辑动作都必须走这里，否则会出现"界面改了但推演没跟上"的漂移。
   *
   * @param options.label    显示在撤销提示里的操作名
   * @param options.mergeKey 相同 key 的连续改动在合并窗口内只记一条历史
   *                         （否则敲一次设备名会产生十几个历史条目）
   */
  const mutate = (
    fn: (draft: Scenario) => void,
    options: { label: string; mergeKey?: string; skipHistory?: boolean },
  ) => {
    const before = get().scenario;
    const draft = structuredClone(before);
    fn(draft);
    // 逻辑拓扑变化才同步空间落位：新增设备补默认 3D 落位、删除设备剔除 key；
    // 空间层位置不回写 2D（positions 独立）。2D 拖动走 mutatePositions，不经过这里。
    const next = syncSitePlacements(draft) ?? draft;
    next.updatedAt = new Date().toISOString();
    if (!options.skipHistory) {
      history.record(before, { label: options.label, mergeKey: options.mergeKey });
    }
    const world = buildWorld(next);
    // 场景变更可能删掉设备（删除选中 / 恢复快照等）：最近记录里跟着剔除
    const uiLayout = pruneRecents(world);
    // 拖动事务进行中不写 localStorage：800 台设备的场景一次就是 1 MB，
    // 每帧写一次会明显拖慢帧率；事务提交时统一落盘（见 commitHistory）
    if (!history.depth.inTransaction) persist(next);
    set({
      scenario: next,
      world,
      history: historyInfo(),
      ...(uiLayout ? { uiLayout } : {}),
    });
  };

  /**
   * **位置专用**的快速变更入口（拖动设备的每一帧都会走这里）。
   *
   * 依据：设备坐标**不影响任何派生数据** —— 链路、地址、路由、广播域都只看端口与配置，
   * 不看卡片画在哪。所以拖动时只需要换掉设备对象，**不必重建整个世界**。
   * 800 台设备的场景里，一次完整 `buildWorld` 约 60 ms，而拖动是每帧一次：
   * 不区分的话，拖动就会掉到 3–10 FPS（实测过）。
   *
   * 与 `mutate` 的差别只有两点：① 浅克隆（只复制被改动的设备对象）；
   * ② 只更新 `world` 里的设备索引，链路段落原样复用。
   * 一旦改动**超出坐标范围**（增删设备、改配置、上下架），必须用 `mutate`。
   */
  const mutatePositions = (
    fn: (draft: Scenario) => void,
    options: { label: string; mergeKey?: string },
  ) => {
    const before = get().scenario;
    /*
     * 设备对象必须**逐个浅克隆**（写时复制）。
     *
     * 只复制数组是不够的：数组里还是同一批对象，`fn` 一改坐标，
     * 就把历史快照里那份"拖动前的状态"**一起改了** —— 于是撤销等于没撤
     * （实测：拖动 → 撤销后坐标仍是拖动后的值。这个 bug 是单测抓出来的）。
     *
     * 契约：`fn` 只能改设备自身的顶层字段（坐标、mount 这类），
     * 不能改 `ports`/`l3` 等嵌套结构 —— 浅克隆不保护嵌套对象。
     */
    const next: Scenario = {
      ...before,
      devices: before.devices.map((device) => ({ ...device })),
    };
    fn(next);
    next.updatedAt = new Date().toISOString();
    history.record(before, { label: options.label, mergeKey: options.mergeKey });

    const devices = new Map(next.devices.map((device) => [device.id, device]));
    const ordered = [...next.devices].sort((a, b) => a.id.localeCompare(b.id));
    const world = get().world;
    set({
      scenario: next,
      world: { ...world, scenario: next, devices, ordered },
      history: historyInfo(),
    });
  };

  /**
   * **空间层专用**的变更入口（Issue #12）。
   *
   * 空间层（墙体 / 障碍物）不参与 2D 推演：编辑它只需要浅克隆场景与空间层、记历史、
   * 落盘，并复用现有 World（只把 `world.scenario` 指向新场景）—— **不重建世界**。
   * 否则每画一面墙都会对 800 台设备的场景跑一次完整 buildWorld。
   *
   * `fn` 拿到的是已深拷贝的空间层（墙点 a/b 也复制），可以放心就地改；
   * 历史快照记录的是改动前的场景引用，旧的 site 对象不会被改到。
   */
  const mutateSite = (
    fn: (site: Site) => void,
    options: { label: string; mergeKey?: string },
  ) => {
    const before = get().scenario;
    const site: Site = before.site
      ? {
          version: before.site.version,
          walls: before.site.walls.map((wall) => ({ ...wall, a: { ...wall.a }, b: { ...wall.b } })),
          obstacles: before.site.obstacles.map((item) => ({ ...item })),
          ...(before.site.devicePlacements
            ? { devicePlacements: { ...before.site.devicePlacements } }
            : {}),
        }
      : emptySite();
    fn(site);
    // 不改 updatedAt：2D 诊断 / 批量矩阵 / 场景对比 / 判分都用它判断"拓扑改动后结果过期"。
    // 空间层不参与 2D 推演，画墙不该让刚跑出来的 2D 结论变灰。
    // 同步补齐/剔除 placements：画墙时首次物化所有设备落位；模板替换也不会留下孤儿 key。
    const candidate: Scenario = { ...before, site };
    const next: Scenario = syncSitePlacements(candidate) ?? candidate;
    history.record(before, { label: options.label, mergeKey: options.mergeKey });
    if (!history.depth.inTransaction) persist(next);
    set({
      scenario: next,
      // 世界其余派生数据原样复用；只更新场景引用，保证 world.scenario 与事实源一致
      world: { ...get().world, scenario: next },
      history: historyInfo(),
    });
  };

  /**
   * 选择变更的统一入口。
   *
   * 当选中 **2 台及以上**设备时，把**最后两台**自动填入连通性诊断面板：
   * 倒数第二台为源、最后一台为目标（即"先选中的是源设备"），
   * 并清空上一次的推演结果，避免用户看着过期结论。
   */
  const applySelection = (selection: Selection) => {
    const state = get();
    const patch: { selection: Selection; diag?: DiagState; uiLayout?: UiLayout } = { selection };
    const devices = selection.devices;

    if (devices.length >= 2) {
      const srcId = devices[devices.length - 2] as string;
      const dstId = devices[devices.length - 1] as string;
      const srcName = state.world.devices.get(srcId)?.name ?? srcId;
      const dstName = state.world.devices.get(dstId)?.name ?? dstId;
      const dstAddress = state.world.addresses.get(dstId)?.[0]?.ip;
      patch.diag = {
        ...state.diag,
        srcId,
        dstIp: dstAddress ?? state.diag.dstIp,
        fromSelection: { srcId, dstId },
        result: null,
        ranOn: null,
      };
      if (dstAddress) {
        state.showToast(`已填入诊断：${srcName} → ${dstName}（${dstAddress}）`, 'info');
      } else {
        state.showToast(
          `${dstName} 还没有 IP 地址，已把它设为诊断目标但需要你补一个地址。`,
          'warn',
        );
      }
    } else if (state.diag.fromSelection) {
      // 选中不足两台：诊断面板不再代表"某一对设备"，撤掉来源标记
      patch.diag = {
        ...state.diag,
        fromSelection: undefined,
        ...(devices.length === 0 ? {} : {}),
      };
    }

    /*
     * 记录「最近查看」的设备：设备选中（含 Ctrl 多选）与端口选择都算查看。
     * 多选列表的末尾是最后点选的设备 —— 依次提到最前，最后点的那台排最前。
     * 清空选择 / 只选线缆不碰记录（viewed 为空，原样保留）。
     */
    const viewed = devices.length > 0 ? devices : selection.port ? [selection.port.deviceId] : [];
    let recent = state.uiLayout.recentDevices;
    for (const id of viewed) {
      if (!state.world.devices.has(id)) continue;
      recent = recordRecentDevice(recent, id);
    }
    const recentChanged =
      recent.length !== state.uiLayout.recentDevices.length ||
      recent.some((id, index) => id !== state.uiLayout.recentDevices[index]);
    if (recentChanged) {
      const nextLayout: UiLayout = { ...state.uiLayout, recentDevices: recent };
      layoutState = nextLayout;
      persistLayout(nextLayout);
      patch.uiLayout = nextLayout;
    }

    set(patch);
  };

  return {
    scenario: initialScenario,
    world: initialWorld,
    selection: EMPTY_SELECTION,
    viewport: { x: 40, y: 20, k: 1 },
    canvasSize: { width: 800, height: 600 },
    linkMode: false,
    linkDraft: null,
    settings: loadStoredSettings(),
    settingsOpen: false,
    settingsSection: DEFAULT_SETTINGS_SECTION,
    siteOpen: false,
    presetOpen: false,
    cableDefaults: { type: 'cat6', lengthM: DEFAULT_LENGTH.cat6 },
    diag: initialDiag(initialWorld),
    batch: initialBatch(initialWorld),
    diff: initialDiff(),
    exam: initialExam(),
    animation: { token: 0, playing: false, rate: 1 },
    snapEnabled: true,
    history: { canUndo: false, canRedo: false },
    toast: null,
    uiLayout: layoutState,
    draggingCard: null,
    cardDropTarget: null,
    paletteOpen: false,

    /* ── 选择 ── */
    select: (selection) => applySelection(selection),

    setSnapEnabled: (enabled) => set({ snapEnabled: enabled }),

    /* ── 侧栏布局（FR-69 / FR-70） ── */

    setActiveTab: (cardId) => {
      const current = get().uiLayout;
      let next: UiLayout | null = null;
      if (current.left.includes(cardId)) {
        if (current.activeLeft !== cardId) next = { ...current, activeLeft: cardId };
      } else if (current.right.includes(cardId)) {
        if (current.activeRight !== cardId) next = { ...current, activeRight: cardId };
      }
      if (!next) return;
      layoutState = next;
      persistLayout(next);
      set({ uiLayout: next });
    },

    setSidebarWidth: (side, width) => {
      const current = get().uiLayout;
      const windowPx = typeof window === 'undefined' ? 0 : window.innerWidth;
      const clamped = clampSidebarWidth(width, {
        windowPx,
        oppositePx: side === 'left' ? current.rightWidth : current.leftWidth,
      });
      const next: UiLayout = {
        ...current,
        leftWidth: side === 'left' ? clamped : current.leftWidth,
        rightWidth: side === 'right' ? clamped : current.rightWidth,
      };
      layoutState = next;
      persistLayout(next);
      set({ uiLayout: next });
    },

    moveCard: (cardId, side, index) => {
      const current = get().uiLayout;
      const targetList = side === 'left' ? current.left : current.right;
      // 插入位按"移走自己之后"的列表算：同一列表里往下拖不会差一格（见 lib/panels）
      const inserted = moveCardIds(targetList, cardId, index);
      const left = side === 'left' ? inserted : current.left.filter((id) => id !== cardId);
      const right = side === 'right' ? inserted : current.right.filter((id) => id !== cardId);
      const wasActiveLeft = current.activeLeft === cardId;
      const wasActiveRight = current.activeRight === cardId;
      // 被搬走 / 换位后，选中项必须还落在各自的列表里；落空时右栏优先回到默认的检查器
      let activeLeft = left.includes(current.activeLeft) ? current.activeLeft : (left[0] ?? '');
      let activeRight = right.includes(current.activeRight)
        ? current.activeRight
        : fallbackActiveTab(right, DEFAULT_ACTIVE_RIGHT);
      // 把当前选中的页面搬到另一侧：它在新一侧继续选中（"选中跟着页面走"）
      if (side === 'right' && wasActiveLeft) activeRight = cardId;
      if (side === 'left' && wasActiveRight) activeLeft = cardId;
      const next: UiLayout = {
        ...current,
        left,
        right,
        activeLeft,
        activeRight,
      };
      layoutState = next;
      persistLayout(next);
      set({ uiLayout: next, draggingCard: null, cardDropTarget: null });
    },

    toggleCardCollapsed: (cardId) => {
      const current = get().uiLayout;
      const collapsed = { ...current.collapsed };
      if (collapsed[cardId]) delete collapsed[cardId];
      else collapsed[cardId] = true;
      const next: UiLayout = { ...current, collapsed };
      layoutState = next;
      persistLayout(next);
      set({ uiLayout: next });
    },

    setCardWeights: (weights) => {
      const next: UiLayout = { ...get().uiLayout, weights };
      layoutState = next;
      persistLayout(next);
      set({ uiLayout: next });
    },

    resetLayout: () => {
      const fallback = defaultLayout();
      const next: UiLayout = {
        ...fallback,
        // 宽度是"当前窗口下的体感"，不跟着卡片顺序一起重置会更符合预期
        leftWidth: get().uiLayout.leftWidth,
        rightWidth: get().uiLayout.rightWidth,
        // 「最近」记录是使用历史，不是布局：重置布局不清空它
        recentDevices: get().uiLayout.recentDevices,
      };
      layoutState = next;
      persistLayout(next);
      set({ uiLayout: next, draggingCard: null, cardDropTarget: null });
    },

    clearRecentDevices: () => {
      const current = get().uiLayout;
      if (current.recentDevices.length === 0) return;
      const next: UiLayout = { ...current, recentDevices: [] };
      layoutState = next;
      persistLayout(next);
      set({ uiLayout: next });
    },

    beginCardDrag: (cardId, side) => set({ draggingCard: { cardId, side } }),
    setCardDropTarget: (target) => set({ cardDropTarget: target }),
    endCardDrag: () => set({ draggingCard: null, cardDropTarget: null }),

    /* ── 命令菜单（FR-71） ── */

    openPalette: () => set({ paletteOpen: true }),
    closePalette: () => set({ paletteOpen: false }),
    togglePalette: () => set((state) => ({ paletteOpen: !state.paletteOpen })),

    selectOneDevice: (deviceId) =>
      applySelection(deviceId ? { devices: [deviceId], cables: [] } : EMPTY_SELECTION),

    selectOneCable: (cableId) => applySelection({ devices: [], cables: [cableId] }),

    selectPort: (deviceId, portId) =>
      applySelection({ devices: [], cables: [], port: { deviceId, portId } }),

    /** Ctrl / Shift 点击：切换选中，**保持点击顺序** —— 最后两台会被填入诊断面板 */
    toggleDevice: (deviceId) => {
      const current = get().selection;
      const has = current.devices.includes(deviceId);
      applySelection({
        devices: has
          ? current.devices.filter((id) => id !== deviceId)
          : [...current.devices, deviceId],
        cables: current.cables,
      });
    },

    toggleCable: (cableId) => {
      const current = get().selection;
      const has = current.cables.includes(cableId);
      applySelection({
        devices: current.devices,
        cables: has
          ? current.cables.filter((id) => id !== cableId)
          : [...current.cables, cableId],
      });
    },

    selectManyDevices: (deviceIds) => applySelection({ devices: deviceIds, cables: [] }),

    clearSelection: () => applySelection(EMPTY_SELECTION),

    setViewport: (viewport) => set({ viewport }),

    setCanvasSize: (canvasSize) => set({ canvasSize }),

    focusDevice: (deviceId) => {
      const { world, canvasSize, viewport } = get();
      const device = world.devices.get(deviceId);
      if (!device) return;
      const k = Math.min(1.6, Math.max(0.7, viewport.k));
      const width = cardWidthOf(device);
      const height = cardHeightOf(device);
      applySelection({ devices: [deviceId], cables: [] });
      set({
        viewport: {
          k,
          x: canvasSize.width / 2 - (device.x + width / 2) * k,
          y: canvasSize.height / 2 - (device.y + height / 2) * k,
        },
      });
    },

    zoomAt: (factor, screenX, screenY) => {
      const { viewport } = get();
      const k = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, viewport.k * factor));
      // 以指针为锚点：保证缩放前后指针下的世界坐标不变
      const worldX = (screenX - viewport.x) / viewport.k;
      const worldY = (screenY - viewport.y) / viewport.k;
      set({ viewport: { k, x: screenX - worldX * k, y: screenY - worldY * k } });
    },

    /**
     * 适应视图：把**全部可见内容**装进画布。
     *
     * 内容不只是设备卡片 —— 电缆会垂到卡片下方、标签压在线上，
     * 只按卡片算包围盒会把它们切掉。所以这里把每条连线的折线也并进包围盒
     * （折线由 `lib/link-path` 给出，与画布上画的完全同一条）。
     * 缩放与居中的数学在 `lib/fit`（纯函数，有单测）。
     */
    fitView: () => {
      const { world, canvasSize } = get();
      set({
        viewport: computeFit(worldContentBounds(world) ?? { x: 0, y: 0, w: 0, h: 0 }, {
          width: canvasSize.width,
          height: canvasSize.height,
        }),
      });
    },

    /* ── 用户设置（FR-86 / 外观） ── */
    setWirelessAnimation: (setting) => {
      // 只更新这一项：不能重建整个 settings（否则会丢掉外观）
      const next: UserSettings = {
        ...get().settings,
        wirelessAnimation: normalizeWirelessAnimationSetting(setting),
      };
      set({ settings: next });
      persistSettings(next);
    },

    setAppearance: (patch) => {
      const current = get().settings;
      const appearance = normalizeAppearance({ ...current.appearance, ...patch });
      // 先改 DOM：CSS 变量立即生效；Canvas 等订阅者随后收到的 settings 已是新值。
      applyAppearance(appearance);
      const next: UserSettings = { ...current, appearance };
      set({ settings: next });
      persistSettings(next);
    },

    resetSettings: () => {
      applyAppearance(DEFAULT_SETTINGS.appearance);
      set({ settings: DEFAULT_SETTINGS });
      persistSettings(DEFAULT_SETTINGS);
      get().showToast('已恢复默认设置：动画＝信号波，外观＝A1 测绘图（跟随系统）。', 'info');
    },

    openSettings: (section) =>
      set({ settingsOpen: true, settingsSection: section ?? DEFAULT_SETTINGS_SECTION }),
    closeSettings: () =>
      set({ settingsOpen: false, settingsSection: DEFAULT_SETTINGS_SECTION }),
    setSettingsSection: (section) => set({ settingsSection: section }),
    openPresetDialog: () => set({ presetOpen: true }),
    closePresetDialog: () => set({ presetOpen: false }),

    /* ── 3D 空间（Issue #12） ── */
    openSite: () => {
      // 打开空间时把缺失的落位一次性物化（从当前 2D 位置初始化）；
      // 之后 2D 拖动不再影响 3D，3D 拖动也不再影响 2D（位置独立）。
      const synced = syncSitePlacements(get().scenario);
      if (synced) {
        persist(synced);
        set({ scenario: synced, world: { ...get().world, scenario: synced } });
      }
      set({ siteOpen: true });
    },
    closeSite: () => set({ siteOpen: false }),

    addSiteWall: (a, b) => {
      if (!isFiniteNumber(a?.x) || !isFiniteNumber(a?.z) || !isFiniteNumber(b?.x) || !isFiniteNumber(b?.z)) {
        get().showToast('墙体端点无效，未添加。', 'warn');
        return null;
      }
      const ax = roundSiteMeters(a.x);
      const az = roundSiteMeters(a.z);
      const bx = roundSiteMeters(b.x);
      const bz = roundSiteMeters(b.z);
      if (Math.hypot(bx - ax, bz - az) < 0.1) {
        get().showToast('墙体太短了，拖远一点再画。', 'warn');
        return null;
      }
      if ((get().scenario.site?.walls.length ?? 0) >= 500) {
        get().showToast('墙体数量已达上限（500 段）。', 'warn');
        return null;
      }
      const holder: { id: string | null } = { id: null };
      mutateSite(
        (site) => {
          const id = nextSiteElementId(site, 'site-wall');
          site.walls.push({
            id,
            a: { x: ax, z: az },
            b: { x: bx, z: bz },
            heightM: SITE_DEFAULT_WALL_HEIGHT_M,
            thicknessM: SITE_DEFAULT_WALL_THICKNESS_M,
            material: 'drywall',
          });
          holder.id = id;
        },
        { label: '添加墙体' },
      );
      return holder.id;
    },

    addSiteObstacle: (draft) => {
      const defaults = SITE_OBSTACLE_DEFAULTS[draft?.kind];
      if (!defaults) {
        get().showToast('未知的障碍物类型，未添加。', 'warn');
        return null;
      }
      if (!isFiniteNumber(draft.x) || !isFiniteNumber(draft.z)) {
        get().showToast('障碍物位置无效，未添加。', 'warn');
        return null;
      }
      if (!isFiniteNumber(draft.widthM) || !isFiniteNumber(draft.depthM) || draft.widthM <= 0 || draft.depthM <= 0) {
        get().showToast('障碍物尺寸无效，未添加。', 'warn');
        return null;
      }
      if ((get().scenario.site?.obstacles.length ?? 0) >= 500) {
        get().showToast('障碍物数量已达上限（500 个）。', 'warn');
        return null;
      }
      const x = roundSiteMeters(draft.x);
      const z = roundSiteMeters(draft.z);
      const widthM = Math.max(0.05, roundSiteMeters(draft.widthM));
      const depthM = Math.max(0.05, roundSiteMeters(draft.depthM));
      const holder: { id: string | null } = { id: null };
      mutateSite(
        (site) => {
          const id = nextSiteElementId(site, 'site-obstacle');
          site.obstacles.push({
            id,
            kind: draft.kind,
            x,
            z,
            widthM,
            depthM,
            heightM: defaults.heightM,
            material: defaults.material,
          });
          holder.id = id;
        },
        { label: '添加障碍物' },
      );
      return holder.id;
    },

    removeSiteElement: (kind, id) => {
      const site = get().scenario.site;
      if (!site) return;
      const exists =
        kind === 'wall'
          ? site.walls.some((wall) => wall.id === id)
          : site.obstacles.some((item) => item.id === id);
      if (!exists) return;
      mutateSite(
        (draft) => {
          if (kind === 'wall') draft.walls = draft.walls.filter((wall) => wall.id !== id);
          else draft.obstacles = draft.obstacles.filter((item) => item.id !== id);
        },
        { label: kind === 'wall' ? '删除墙体' : '删除障碍物' },
      );
    },

    updateSiteWall: (id, patch) => {
      const current = get().scenario.site?.walls.find((wall) => wall.id === id);
      if (!current) return;
      const nextMaterial =
        patch.material !== undefined && isSiteMaterialId(patch.material)
          ? patch.material
          : current.material;
      const nextHeight = clampSiteMeters(patch.heightM, current.heightM, 0.1, 20);
      const nextThickness = clampSiteMeters(patch.thicknessM, current.thicknessM, 0.02, 2);
      if (
        nextMaterial === current.material &&
        nextHeight === current.heightM &&
        nextThickness === current.thicknessM
      ) {
        return;
      }
      const label = nextMaterial !== current.material ? '修改墙体材质' : '调整墙体尺寸';
      const mergeKey =
        nextMaterial !== current.material
          ? undefined
          : nextHeight !== current.heightM
            ? `site-wall:${id}:height`
            : `site-wall:${id}:thickness`;
      mutateSite(
        (site) => {
          const wall = site.walls.find((item) => item.id === id);
          if (!wall) return;
          wall.material = nextMaterial;
          wall.heightM = nextHeight;
          wall.thicknessM = nextThickness;
        },
        { label, mergeKey },
      );
    },

    updateSiteObstacle: (id, patch) => {
      const current = get().scenario.site?.obstacles.find((item) => item.id === id);
      if (!current) return;
      const nextMaterial =
        patch.material !== undefined && isSiteMaterialId(patch.material)
          ? patch.material
          : current.material;
      const nextHeight = clampSiteMeters(patch.heightM, current.heightM, 0.05, 20);
      const nextWidth = clampSiteMeters(patch.widthM, current.widthM, 0.05, 100);
      const nextDepth = clampSiteMeters(patch.depthM, current.depthM, 0.05, 100);
      const nextName =
        patch.name === undefined ? current.name : patch.name.trim().length > 0 ? patch.name.trim() : undefined;
      if (
        nextMaterial === current.material &&
        nextHeight === current.heightM &&
        nextWidth === current.widthM &&
        nextDepth === current.depthM &&
        nextName === current.name
      ) {
        return;
      }
      const numericChanged =
        nextHeight !== current.heightM || nextWidth !== current.widthM || nextDepth !== current.depthM;
      const label =
        nextMaterial !== current.material
          ? '修改障碍物材质'
          : numericChanged
            ? '调整障碍物尺寸'
            : '重命名障碍物';
      const mergeKey =
        nextMaterial !== current.material || nextName !== current.name
          ? undefined
          : nextHeight !== current.heightM
            ? `site-obstacle:${id}:height`
            : nextWidth !== current.widthM
              ? `site-obstacle:${id}:width`
              : `site-obstacle:${id}:depth`;
      mutateSite(
        (site) => {
          const item = site.obstacles.find((obstacle) => obstacle.id === id);
          if (!item) return;
          item.material = nextMaterial;
          item.heightM = nextHeight;
          item.widthM = nextWidth;
          item.depthM = nextDepth;
          if (nextName === undefined) delete item.name;
          else item.name = nextName;
        },
        { label, mergeKey },
      );
    },

    applySiteTemplate: (template, name) => {
      mutateSite(
        (site) => {
          site.version = template.version;
          site.walls = template.walls;
          site.obstacles = template.obstacles;
        },
        { label: `应用空间模板：${name}` },
      );
      get().showToast(
        `已应用空间模板「${name}」，可用撤销（Ctrl+Z）恢复之前的空间。`,
        'info',
      );
    },

    moveSiteDevice: (deviceId, point) => {
      if (!isFiniteNumber(point?.x) || !isFiniteNumber(point?.z)) return;
      const device = get().scenario.devices.find((item) => item.id === deviceId);
      if (!device) return;
      mutateSite(
        (site) => {
          const placements = { ...(site.devicePlacements ?? {}) };
          placements[deviceId] = {
            ...placements[deviceId],
            x: roundSiteMeters(point.x),
            z: roundSiteMeters(point.z),
          };
          site.devicePlacements = placements;
        },
        { label: `移动 ${device.name} 的 3D 落位`, mergeKey: `site-device:${deviceId}` },
      );
    },

    addSiteDevice: (templateKey, point) => {
      if (!isFiniteNumber(point?.x) || !isFiniteNumber(point?.z)) return null;
      const template = templateByKey(templateKey);
      if (!template) return null;
      const { scenario, viewport, canvasSize } = get();
      const sameKind = scenario.devices.filter((d) => d.kind === template.kind).length + 1;
      const id = uniqueId(`dev-${templateKey}`, new Set(scenario.devices.map((d) => d.id)));
      // 2D 示意图只给一个独立的默认槽位（不按 3D 坐标反推）；2D 与 3D 位置独立。
      const k = viewport.k || 1;
      const centerX = (canvasSize.width / 2 - viewport.x) / k;
      const centerY = (canvasSize.height / 2 - viewport.y) / k;
      const index = scenario.devices.length;
      const layoutX = Math.round((Number.isFinite(centerX) ? centerX : 48) + (index % 5) * 24);
      const layoutY = Math.round((Number.isFinite(centerY) ? centerY : 48) + Math.floor(index / 5) * 24);
      const device = instantiate(
        templateKey,
        id,
        defaultDeviceName(template, sameKind),
        layoutX,
        layoutY,
      );
      mutate(
        (draft) => {
          draft.devices.push(device);
          const site = draft.site ?? emptySite();
          draft.site = {
            ...site,
            devicePlacements: {
              ...(site.devicePlacements ?? {}),
              [id]: { x: roundSiteMeters(point.x), z: roundSiteMeters(point.z) },
            },
          };
        },
        { label: `添加 ${device.name}` },
      );
      set({ selection: { devices: [id], cables: [] } });
      return id;
    },

    deleteSiteDevice: (deviceId) => {
      const target = get().scenario.devices.find((device) => device.id === deviceId);
      if (!target) return;
      mutate(
        (draft) => removeLogicalElements(draft, new Set([deviceId]), new Set()),
        { label: `删除设备 ${target.name}` },
      );
      set({ selection: EMPTY_SELECTION });
    },

    /* ── 连线 ── */
    setLinkMode: (on) => set({ linkMode: on, linkDraft: null }),

    cancelLink: () => set({ linkDraft: null }),

    setCableDefaults: (patch) =>
      set((state) => {
        const type = patch.type ?? state.cableDefaults.type;
        // 切换线缆类型时同步一个合理的默认长度：光纤不能只给 10 m，双绞线也不该默认 1 km
        const lengthM =
          patch.lengthM ?? (patch.type ? DEFAULT_LENGTH[patch.type] : state.cableDefaults.lengthM);
        return { cableDefaults: { type, lengthM } };
      }),

    clickPort: (deviceId, portId) => {
      const { linkDraft, cableDefaults, world } = get();

      if (!linkDraft) {
        set({ linkDraft: { deviceId, portId } });
        return;
      }
      if (linkDraft.deviceId === deviceId && linkDraft.portId === portId) {
        set({ linkDraft: null });
        return;
      }
      if (linkDraft.deviceId === deviceId) {
        set({ linkDraft: { deviceId, portId } });
        get().showToast('同一台设备的两个端口之间不能连线，已把起点改为新端口。', 'warn');
        return;
      }

      const devA = world.devices.get(linkDraft.deviceId);
      const devB = world.devices.get(deviceId);
      const portA = devA?.ports.find((p) => p.id === linkDraft.portId);
      const portB = devB?.ports.find((p) => p.id === portId);
      if (!devA || !devB || !portA || !portB) {
        set({ linkDraft: null });
        return;
      }

      const bothWifi = portA.medium === 'wifi' && portB.medium === 'wifi';
      const cableType: CableType = bothWifi ? 'wireless' : cableDefaults.type;
      const lengthM = bothWifi ? 0 : cableDefaults.lengthM;

      // 有线端口已有线缆 → 拒绝（D-11；无线 radio 允许多条关联）
      for (const [device, port] of [
        [devA, portA],
        [devB, portB],
      ] as const) {
        if (port.medium === 'wifi') continue;
        const existing = (world.linksByPort.get(`${device.id}:${port.id}`) ?? []).length;
        if (existing > 0) {
          get().showToast(`${device.name} 的 ${port.name} 已经接了线缆，请先删除原有线缆。`, 'warn');
          set({ linkDraft: null });
          return;
        }
      }

      // 用引擎的协商逻辑做**预检**：画布不允许创建引擎会判为不可用的链路（docs/04-architecture.md §5）
      const candidate: Cable = {
        id: uniqueId('cbl', new Set(get().scenario.cables.map((cable) => cable.id))),
        type: cableType,
        lengthM,
        a: { deviceId: devA.id, portId: portA.id },
        b: { deviceId: devB.id, portId: portB.id },
      };
      const probe = negotiateLink(candidate, devA, portA, devB, portB);
      const error = probe.issues.find((i) => i.level === 'error');

      set({ linkDraft: null });

      if (error) {
        get().showToast(`无法建立链路：${error.text}`, 'error');
        return;
      }

      mutate(
        (draft) => {
          draft.cables.push(candidate);
        },
        { label: `连接 ${devA.name} ↔ ${devB.name}` },
      );
      set({ selection: { devices: [], cables: [candidate.id] } });

      const warning = probe.issues.find((i) => i.level === 'warn');
      if (warning) get().showToast(warning.text, 'warn');
      else {
        get().showToast(
          `已连接 ${devA.name} ${portA.name} ↔ ${devB.name} ${portB.name}，协商速率 ${
            probe.speedMbps >= 1000 ? `${probe.speedMbps / 1000} Gbps` : `${probe.speedMbps} Mbps`
          }。`,
          'info',
        );
      }
    },

    /* ── 拓扑编辑 ── */
    addDevice: (templateKey, x, y) => {
      const template = templateByKey(templateKey);
      if (!template) return;
      const { scenario } = get();
      const sameKind = scenario.devices.filter((d) => d.kind === template.kind).length + 1;
      const id = uniqueId(`dev-${templateKey}`, new Set(scenario.devices.map((d) => d.id)));
      const snap = get().snapEnabled;
      const device = instantiate(
        templateKey,
        id,
        defaultDeviceName(template, sameKind),
        Math.round(snap ? snapToGrid(x) : x),
        Math.round(snap ? snapToGrid(y) : y),
      );
      mutate((draft) => {
        draft.devices.push(device);
      }, { label: `添加 ${device.name}` });
      set({ selection: { devices: [id], cables: [] } });
    },

    moveDevices: (moves, options) =>
      mutatePositions(
        (draft) => {
          const deltas = new Map<string, { dx: number; dy: number }>();
          for (const move of moves) {
            const device = draft.devices.find((d) => d.id === move.deviceId);
            if (!device) continue;
            const nextX = Math.round(move.x);
            const nextY = Math.round(move.y);
            deltas.set(device.id, { dx: nextX - device.x, dy: nextY - device.y });
            device.x = nextX;
            device.y = nextY;
          }

          // 机柜移动时，带着柜内设备一起走
          for (const [id, delta] of deltas) {
            const device = draft.devices.find((d) => d.id === id);
            if (!device?.rack || (delta.dx === 0 && delta.dy === 0)) continue;
            for (const child of draft.devices) {
              if (child.mount?.rackId !== id) continue;
              child.x += delta.dx;
              child.y += delta.dy;
            }
          }

          // 被拖出机柜的设备自动下架（机柜自身移动不算）
          for (const id of deltas.keys()) {
            const device = draft.devices.find((d) => d.id === id);
            if (!device?.mount || device.rack) continue;
            const rack = draft.devices.find((d) => d.id === device.mount?.rackId);
            if (!rack?.rack) {
              device.mount = undefined;
              continue;
            }
            if (!rackContainsPoint(rack, device.x + NODE_W / 2, device.y + NODE_H / 2)) {
              device.mount = undefined;
            }
          }
        },
        { label: options?.label ?? '移动设备', mergeKey: options?.mergeKey ?? 'move' },
      ),

    patchDevice: (deviceId, fn) =>
      mutate(
        (draft) => {
          const device = draft.devices.find((d) => d.id === deviceId);
          if (device) fn(device);
        },
        { label: '修改设备', mergeKey: `device:${deviceId}` },
      ),

    patchPort: (deviceId, portId, patch) =>
      mutate(
        (draft) => {
          const port = draft.devices
            .find((d) => d.id === deviceId)
            ?.ports.find((p) => p.id === portId);
          if (port) Object.assign(port, patch);
        },
        { label: '修改端口', mergeKey: `port:${deviceId}:${portId}` },
      ),

    addPort: (deviceId, spec) => {
      const device = get().world.devices.get(deviceId);
      if (!device) return;
      const medium: PortMedium = spec?.medium ?? 'rj45';
      const name = suggestPortName(device.ports, medium);
      const baseId = portIdFor(name);
      const id = device.ports.some((port) => port.id === baseId)
        ? uniqueId(baseId, new Set(device.ports.map((port) => port.id)))
        : baseId;
      const port: Port = {
        id,
        name,
        medium,
        side: spec?.side ?? 'front',
        speedMbps: spec?.speedMbps ?? defaultPortSpeed(medium),
        duplex: 'full',
        role: spec?.role ?? defaultPortRole(medium),
        vlan: 1,
        module: defaultPortModule(medium),
      };
      /*
       * 手动加出来的**无线口必须带上一份无线配置**。
       *
       * 真实设备不存在"有射频但没有任何制式"的状态，而目录模板里的无线口都自带制式；
       * 只有"手动加口"这条路径会造出这种设备 —— 于是它的无线关联会被判成
       * "缺少制式配置、速率按 0"，用户却在自己刚加的口上找不到该改哪里（FR-78）。
       * 这里补一份最小可用的默认（客户端 + WiFi 6 + 5GHz），SSID 留空由用户填。
       */
      const needsRadioConfig = medium === 'wifi' && !device.wireless;
      const radio: WirelessRadio = { mode: 'sta', standard: '802.11ax', band: '5G' };
      mutate(
        (draft) => {
          const target = draft.devices.find((d) => d.id === deviceId);
          if (!target) return;
          target.ports.push(port);
          if (needsRadioConfig) target.wireless = { ...radio };
        },
        { label: `为 ${device.name} 添加端口 ${name}` },
      );
      set({ selection: { devices: [], cables: [], port: { deviceId, portId: id } } });
      get().showToast(
        needsRadioConfig
          ? `已添加端口 ${name}（无线）。已为它补上默认无线配置（客户端 / WiFi 6 / 5GHz），SSID 请在设备面板里填成与 AP 一致。`
          : `已添加端口 ${name}（${medium}）。`,
        'info',
      );
    },

    removePort: (deviceId, portId) => {
      const device = get().world.devices.get(deviceId);
      const port = device?.ports.find((item) => item.id === portId);
      if (!device || !port) return;
      if (device.ports.length <= 1) {
        get().showToast('至少保留一个端口，无法删除最后一个端口。', 'warn');
        return;
      }
      const attached = (get().world.linksByPort.get(`${deviceId}:${portId}`) ?? []).length;
      mutate(
        (draft) => {
          const target = draft.devices.find((d) => d.id === deviceId);
          if (!target) return;
          target.ports = target.ports.filter((item) => item.id !== portId);
          // 端口没了，挂在它上面的三层接口也要清掉，否则会留下悬空引用
          target.l3.interfaces = target.l3.interfaces.filter((itf) => itf.portId !== portId);
          draft.cables = draft.cables.filter(
            (cable) =>
              !(
                (cable.a.deviceId === deviceId && cable.a.portId === portId) ||
                (cable.b.deviceId === deviceId && cable.b.portId === portId)
              ),
          );
        },
        { label: `删除端口 ${port.name}` },
      );
      set({ selection: { devices: [deviceId], cables: [] } });
      get().showToast(
        attached > 0
          ? `已删除端口 ${port.name}，并同时移除了挂在它上面的 ${attached} 条连线。`
          : `已删除端口 ${port.name}。`,
        'info',
      );
    },

    /* ── 机柜 ── */
    mountDevice: (deviceId, rackId, preferredStartU) => {
      const { world } = get();
      const device = world.devices.get(deviceId);
      const rack = world.devices.get(rackId);
      if (!device || !rack?.rack) return;
      if (device.kind === 'rack') return;
      if (!isRackable(device)) {
        get().showToast(`${device.name} 不是机架式设备，无法安装到机柜中。`, 'warn');
        return;
      }
      const units = rackUnitsOf(device);
      const occupied = world.ordered
        .filter((item) => item.mount?.rackId === rackId && item.id !== deviceId)
        .map((item) => ({ startU: item.mount?.startU ?? 1, heightU: rackUnitsOf(item) }));
      const startU = findFreeSlot(rack, occupied, units, preferredStartU);
      if (startU === null) {
        get().showToast(
          `${rack.name} 里没有能容纳 ${units}U 的连续空位了，请提高机柜高度或先下架其他设备。`,
          'warn',
        );
        return;
      }
      mutate(
        (draft) => {
          const target = draft.devices.find((d) => d.id === deviceId);
          const cabinet = draft.devices.find((d) => d.id === rackId);
          if (!target || !cabinet?.rack) return;
          target.mount = { rackId, startU };
          const position = rackMountPosition(cabinet, startU, rackUnitsOf(target));
          target.x = position.x;
          target.y = position.y;
        },
        { label: `上架 ${device.name}` },
      );
      get().showToast(
        `已把 ${device.name}（${units}U）安装到 ${rack.name} 第 ${startU}U。`,
        'info',
      );
    },

    unmountDevice: (deviceId) => {
      const device = get().world.devices.get(deviceId);
      if (!device?.mount) return;
      mutate(
        (draft) => {
          const target = draft.devices.find((d) => d.id === deviceId);
          if (target) target.mount = undefined;
        },
        { label: `下架 ${device.name}` },
      );
      get().showToast(`已把 ${device.name} 从机柜中取出。`, 'info');
    },

    flipRack: (rackId) => {
      // 翻转只是**观察视角**，不是拓扑变更：不记入撤销历史
      mutate(
        (draft) => {
          const rack = draft.devices.find((d) => d.id === rackId);
          if (rack?.rack) rack.rack.flipped = !rack.rack.flipped;
        },
        { label: '翻转机柜', skipHistory: true },
      );
    },

    setDeviceRackUnits: (deviceId, units) => {
      const { world } = get();
      const device = world.devices.get(deviceId);
      if (!device) return;
      const next = Math.min(MAX_RACK_UNITS, Math.max(MIN_RACK_UNITS, Math.round(units)));
      const previous = rackUnitsOf(device);

      // 未上架：只改高度
      if (!device.mount) {
        mutate(
          (draft) => {
            const target = draft.devices.find((d) => d.id === deviceId);
            if (target) target.rackUnits = next;
          },
          { label: `设置 ${device.name} 为 ${next}U`, mergeKey: `units:${deviceId}` },
        );
        return;
      }

      // 已上架：高度变了要重新找一个装得下的位置
      const rack = world.devices.get(device.mount.rackId);
      if (!rack?.rack) return;
      const occupied = world.ordered
        .filter((item) => item.mount?.rackId === rack.id && item.id !== deviceId)
        .map((item) => ({ startU: item.mount?.startU ?? 1, heightU: rackUnitsOf(item) }));
      const slot = findFreeSlot(rack, occupied, next, device.mount.startU);

      mutate(
        (draft) => {
          const target = draft.devices.find((d) => d.id === deviceId);
          const cabinet = draft.devices.find((d) => d.id === rack.id);
          if (!target) return;
          target.rackUnits = next;
          if (!cabinet?.rack) return;
          if (slot === null) {
            // 机柜里放不下新高度：先下架，避免出现"卡片超出柜体"的错位
            target.mount = undefined;
            return;
          }
          target.mount = { rackId: cabinet.id, startU: slot };
          const position = rackMountPosition(cabinet, slot, next);
          target.x = position.x;
          target.y = position.y;
        },
        { label: `设置 ${device.name} 为 ${next}U`, mergeKey: `units:${deviceId}` },
      );

      if (slot === null) {
        get().showToast(
          `${rack.name} 里放不下 ${next}U 的设备，${device.name} 已自动下架。`,
          'warn',
        );
      } else if (next !== previous) {
        get().showToast(`${device.name} 已改为 ${next}U（第 ${slot}U 起）。`, 'info');
      }
    },

    flipDevice: (deviceId) => {
      // 同样是"观察视角"，不记入撤销历史
      mutate(
        (draft) => {
          const device = draft.devices.find((d) => d.id === deviceId);
          if (device) device.flipped = !device.flipped;
        },
        { label: '翻转设备', skipHistory: true },
      );
    },

    setRackHeight: (rackId, heightU) => {
      mutate(
        (draft) => {
          const rack = draft.devices.find((d) => d.id === rackId);
          if (!rack?.rack) return;
          rack.rack.heightU = Math.min(
            MAX_RACK_HEIGHT_U,
            Math.max(MIN_RACK_HEIGHT_U, Math.round(heightU)),
          );
          // 高度变了，重新为柜内设备排位（被挤压出去的自动下架）
          const mounted = draft.devices
            .filter((item) => item.mount?.rackId === rackId)
            .sort((a, b) => (a.mount?.startU ?? 0) - (b.mount?.startU ?? 0));
          const occupied: { startU: number; heightU: number }[] = [];
          for (const item of mounted) {
            const units = rackUnitsOf(item);
            const slot = findFreeSlot(rack, occupied, units, item.mount?.startU);
            if (slot === null) {
              item.mount = undefined;
              continue;
            }
            item.mount = { rackId, startU: slot };
            occupied.push({ startU: slot, heightU: units });
            const position = rackMountPosition(rack, slot, units);
            item.x = position.x;
            item.y = position.y;
          }
        },
        { label: '调整机柜高度' },
      );
    },

    setDeviceWidth: (deviceId, width) =>
      mutate(
        (draft) => {
          const device = draft.devices.find((item) => item.id === deviceId);
          // 上架设备的宽度由机柜决定，改它会造成"卡片比导轨还宽"这种自相矛盾的状态
          if (!device || device.mount) return;
          device.cardWidth = clampCardWidth(width);
        },
        { label: '调整卡片宽度', mergeKey: `width:${deviceId}` },
      ),

    patchCable: (cableId, patch) =>
      mutate(
        (draft) => {
          const cable = draft.cables.find((c) => c.id === cableId);
          if (cable) Object.assign(cable, patch);
        },
        { label: '修改线缆', mergeKey: `cable:${cableId}` },
      ),

    setBonded: (cableId, bonded) =>
      mutate(
        (draft) => {
          const target = draft.cables.find((cable) => cable.id === cableId);
          if (!target) return;
          const pair = [target.a.deviceId, target.b.deviceId].sort().join('→');
          for (const cable of draft.cables) {
            if ([cable.a.deviceId, cable.b.deviceId].sort().join('→') !== pair) continue;
            if (bonded) cable.bonded = true;
            else delete cable.bonded;
          }
        },
        { label: bonded ? '设为链路聚合' : '解除链路聚合' },
      ),

    removeCable: (cableId) => {
      mutate(
        (draft) => {
          draft.cables = draft.cables.filter((cable) => cable.id !== cableId);
        },
        { label: '断开连线' },
      );
      set({ selection: EMPTY_SELECTION });
    },

    deleteSelection: () => {
      const { selection } = get();
      const deviceIds = new Set(selection.devices);
      const cableIds = new Set(selection.cables);
      if (deviceIds.size === 0 && cableIds.size === 0) return;

      mutate(
        (draft) => removeLogicalElements(draft, deviceIds, cableIds),
        {
          label:
            deviceIds.size > 0
              ? `删除 ${deviceIds.size} 台设备`
              : `删除 ${cableIds.size} 条线缆`,
        },
      );
      set({ selection: EMPTY_SELECTION });
    },

    alignSelection: (mode) => {
      const { selection, scenario } = get();
      const devices = scenario.devices.filter((d) => selection.devices.includes(d.id));
      if (devices.length < 2) {
        get().showToast('对齐至少需要选中 2 台设备（按住 Shift 点选，或在空白处拖出选框）。', 'warn');
        return;
      }
      const positions = alignBoxes(devices.map(deviceBox), mode);
      get().moveDevices(
        devices.map((device, index) => ({
          deviceId: device.id,
          x: positions[index]?.x ?? device.x,
          y: positions[index]?.y ?? device.y,
        })),
        { label: `对齐 ${devices.length} 台设备`, mergeKey: undefined },
      );
    },

    distributeSelection: (axis) => {
      const { selection, scenario } = get();
      const devices = scenario.devices.filter((d) => selection.devices.includes(d.id));
      if (devices.length < 3) {
        get().showToast('等距分布至少需要选中 3 台设备（首尾保持不动，中间项平分间隙）。', 'warn');
        return;
      }
      const positions = distributeBoxes(devices.map(deviceBox), axis);
      get().moveDevices(
        devices.map((device, index) => ({
          deviceId: device.id,
          x: positions[index]?.x ?? device.x,
          y: positions[index]?.y ?? device.y,
        })),
        { label: `等距分布 ${devices.length} 台设备`, mergeKey: undefined },
      );
    },

    /* ── 撤销 / 重做 ── */
    beginHistory: (label) => {
      history.begin(get().scenario, label);
    },

    commitHistory: () => {
      history.commit(get().scenario);
      // 事务期间被推迟的落盘在这里补上（一次拖动只写一次）
      persist(get().scenario);
      set({ history: historyInfo() });
    },

    undo: () => {
      const label = history.undoLabel;
      const restored = history.undo(get().scenario);
      if (!restored) {
        get().showToast('没有可撤销的操作了。', 'warn');
        return;
      }
      persist(restored);
      const world = buildWorld(restored);
      const uiLayout = pruneRecents(world);
      set({
        scenario: restored,
        world,
        selection: EMPTY_SELECTION,
        linkDraft: null,
        history: historyInfo(),
        ...(uiLayout ? { uiLayout } : {}),
      });
      get().showToast(`已撤销：${label ?? '操作'}`, 'info');
    },

    redo: () => {
      const label = history.redoLabel;
      const restored = history.redo(get().scenario);
      if (!restored) {
        get().showToast('没有可重做的操作了。', 'warn');
        return;
      }
      persist(restored);
      const world = buildWorld(restored);
      const uiLayout = pruneRecents(world);
      set({
        scenario: restored,
        world,
        selection: EMPTY_SELECTION,
        linkDraft: null,
        history: historyInfo(),
        ...(uiLayout ? { uiLayout } : {}),
      });
      get().showToast(`已重做：${label ?? '操作'}`, 'info');
    },

    loadScenario: (scenario) => {
      persist(scenario);
      const world = buildWorld(scenario);
      const uiLayout = pruneRecents(world);
      history.clear();
      set({
        scenario,
        world,
        selection: EMPTY_SELECTION,
        linkDraft: null,
        animation: { token: 0, playing: false, rate: 1 },
        diag: initialDiag(world),
        batch: initialBatch(world),
        diff: initialDiff(),
        exam: initialExam(),
        history: historyInfo(),
        ...(uiLayout ? { uiLayout } : {}),
      });
      get().fitView();
    },

    /**
     * 载入预置场景。
     *
     * 与 `loadScenario`（导入文件）走同一套"换掉整个世界"的流程，
     * 区别只在于场景来自登记表、并且会给出提示文案。
     */
    loadPreset: (key) => {
      const preset = presetByKey(key);
      if (!preset) {
        get().showToast(`没有名为「${key}」的预置场景。`, 'warn');
        return;
      }
      const scenario = preset.build();
      persist(scenario);
      const world = buildWorld(scenario);
      const uiLayout = pruneRecents(world);
      history.clear();
      set({
        scenario,
        world,
        selection: EMPTY_SELECTION,
        linkDraft: null,
        animation: { token: 0, playing: false, rate: 1 },
        diag: initialDiag(world),
        batch: initialBatch(world),
        diff: initialDiff(),
        exam: initialExam(),
        history: historyInfo(),
        ...(uiLayout ? { uiLayout } : {}),
      });
      get().fitView();
      get().showToast(`已载入预置场景「${preset.name}」。`, 'info');
    },

    resetScenario: () => {
      get().loadPreset(DEFAULT_PRESET_KEY);
    },

    clearScenario: () => {
      const scenario = buildEmptyScenario();
      persist(scenario);
      const world = buildWorld(scenario);
      const uiLayout = pruneRecents(world);
      history.clear();
      set({
        scenario,
        world,
        selection: EMPTY_SELECTION,
        linkDraft: null,
        animation: { token: 0, playing: false, rate: 1 },
        diag: { ...initialDiag(world), srcId: '' },
        batch: initialBatch(world),
        diff: initialDiff(),
        exam: initialExam(),
        viewport: { x: 60, y: 40, k: 1 },
        history: historyInfo(),
        ...(uiLayout ? { uiLayout } : {}),
      });
      get().showToast('已清空拓扑。从左侧拖入设备开始绘制。', 'info');
    },

    exportJson: () => JSON.stringify(get().scenario, null, 2),

    importJson: (text) => {
      const parsed = parseScenarioJson(text);
      if (!parsed.ok) return parsed.errors.join('\n');
      get().loadScenario(parsed.scenario);
      get().showToast(`已导入场景「${parsed.scenario.name}」。`, 'info');
      return null;
    },

    /* ── 诊断与动画 ── */
    setDiagSrc: (deviceId) => set((s) => ({ diag: { ...s.diag, srcId: deviceId, result: null } })),
    setDiagDst: (ip) => set((s) => ({ diag: { ...s.diag, dstIp: ip, result: null } })),
    setDnsName: (name) => set((s) => ({ diag: { ...s.diag, dnsName: name, result: null } })),

    runDiag: (kind) => {
      const { world, diag, scenario, animation } = get();
      if (!diag.srcId) {
        get().showToast('请先选择源设备。', 'warn');
        return;
      }

      let result: DiagResult;
      if (kind === 'dns') {
        const name = diag.dnsName.trim();
        if (!name) {
          get().showToast('请先填写要解析的域名。', 'warn');
          return;
        }
        // 缓存是会话状态：复制一份再传入，命中/写入后替换，保证 React 能感知变化
        const cache: DnsSessionCache = new Map(diag.cache);
        result = runDnsPath(world, diag.srcId, name, { cache, nowMs: Date.now() });
        set({
          diag: { ...diag, result, ranOn: scenario.updatedAt, cache },
          animation: nextAnimation(animation, result, kind),
        });
        return;
      }

      const dst = diag.dstIp.trim();
      if (!dst) {
        get().showToast('请先选择或填写目标 IP。', 'warn');
        return;
      }
      result =
        kind === 'ping'
          ? runPing(world, diag.srcId, dst)
          : kind === 'trace'
            ? runPathTrace(world, diag.srcId, dst)
            : runBandwidth(world, diag.srcId, dst);

      set({
        diag: { ...diag, result, ranOn: scenario.updatedAt },
        animation: nextAnimation(animation, result, kind),
      });
    },

    clearDnsCache: () => {
      set((s) => ({ diag: { ...s.diag, cache: new Map(), result: null } }));
      get().showToast('已清空 DNS 缓存，下次解析将走完整链路。', 'info');
    },

    /* ── 批量可达性（FR-21） ── */

    setBatchSources: (deviceIds) =>
      set((s) => ({
        batch: {
          ...s.batch,
          srcIds: [...deviceIds],
          result: null,
          running: false,
          rejected: null,
          ranOn: null,
          durationMs: null,
        },
      })),

    setBatchTargets: (deviceIds) =>
      set((s) => ({
        batch: {
          ...s.batch,
          dstIds: [...deviceIds],
          result: null,
          running: false,
          rejected: null,
          ranOn: null,
          durationMs: null,
        },
      })),

    runBatch: () => {
      const { world, scenario, batch } = get();
      if (batch.running) return;
      if (batch.srcIds.length === 0 || batch.dstIds.length === 0) {
        get().showToast('批量可达性：请先选择至少一台源设备与一台目标设备。', 'warn');
        return;
      }

      /*
       * 先置 running 再让出一帧：800 台场景 400 对约 2.5 s，同步算完再 setState 的话
       * 按钮会看起来"点了没反应"。让出一帧后浏览器先把「计算中…」画出来，再开始算。
       * 这是 M0 的折中：计算仍是同步的（阻塞期间无法取消），worker/增量留到 M1。
       */
      const ranOn = scenario.updatedAt;
      set({ batch: { ...batch, running: true } });

      const compute = () => {
        const startedAt = typeof performance === 'undefined' ? Date.now() : performance.now();
        const outcome = runBatchReachability(world, batch.srcIds, batch.dstIds);
        const elapsed =
          (typeof performance === 'undefined' ? Date.now() : performance.now()) - startedAt;
        const durationMs = Math.round(elapsed * 10) / 10;

        if (!outcome.ok) {
          set({
            batch: {
              ...batch,
              running: false,
              result: null,
              rejected: outcome,
              ranOn: null,
              durationMs: null,
            },
          });
          get().showToast(
            `批量可达性：${outcome.pairCount} 对超过上限 ${outcome.maxPairs}，请缩小源设备或目标设备的范围。`,
            'warn',
          );
          return;
        }

        const matrix = outcome.matrix;
        set({
          batch: {
            ...batch,
            running: false,
            result: matrix,
            rejected: null,
            ranOn,
            durationMs,
          },
        });
        get().showToast(
          `批量可达性：${matrix.cells.length} 对，通 ${matrix.okCount} / 不通 ${matrix.failCount}（${durationMs} ms）。`,
          'info',
        );
      };

      if (typeof requestAnimationFrame === 'function') {
        requestAnimationFrame(() => setTimeout(compute, 0));
      } else {
        setTimeout(compute, 0);
      }
    },

    /* ── 场景对比（FR-89） ── */

    setDiffReference: (reference, label) =>
      set((s) => ({
        diff: {
          ...s.diff,
          reference,
          referenceLabel: label,
          result: null,
          rejected: null,
          ranOn: null,
          durationMs: null,
        },
      })),

    runDiff: () => {
      const { scenario, world, batch, diff } = get();
      if (diff.running) return;
      if (!diff.reference) {
        get().showToast('场景对比：请先选择一份参照场景（导入改动前的 JSON）。', 'warn');
        return;
      }

      /*
       * 源与目标沿用批量可达性那一组选择 —— 它们是同一个问题：
       * "这些设备之间通不通"。多选框不重复造一个，改一次两边都跟着变。
       */
      if (batch.srcIds.length === 0 || batch.dstIds.length === 0) {
        get().showToast('场景对比：请先在批量可达性里选好源设备与目标设备。', 'warn');
        return;
      }

      const ranOn = scenario.updatedAt;
      set({ diff: { ...diff, running: true } });

      const compute = () => {
        const startedAt = typeof performance === 'undefined' ? Date.now() : performance.now();
        const referenceWorld = buildWorld(diff.reference as Scenario);
        const outcome = compareReachability(referenceWorld, world, batch.srcIds, batch.dstIds);
        const elapsed =
          (typeof performance === 'undefined' ? Date.now() : performance.now()) - startedAt;
        const durationMs = Math.round(elapsed * 10) / 10;

        if (!outcome.ok) {
          set({
            diff: {
              ...diff,
              running: false,
              result: null,
              rejected: { pairCount: outcome.pairCount, maxPairs: outcome.maxPairs },
              ranOn: null,
              durationMs: null,
            },
          });
          get().showToast(
            `场景对比：${outcome.pairCount} 对超过上限 ${outcome.maxPairs}，请缩小源或目标范围。`,
            'warn',
          );
          return;
        }

        const result: DiffResult = {
          diff: diffScenarios(diff.reference as Scenario, scenario),
          impact: outcome.impact,
        };
        set({ diff: { ...diff, running: false, result, rejected: null, ranOn, durationMs } });
        const c = result.impact.counts;
        get().showToast(
          `场景对比：由通变不通 ${c.broken} 对、由不通变通 ${c.restored} 对（${durationMs} ms）。`,
          'info',
        );
      };

      if (typeof requestAnimationFrame === 'function') {
        requestAnimationFrame(() => setTimeout(compute, 0));
      } else {
        setTimeout(compute, 0);
      }
    },
    /* ── 教学判分（FR-90） ── */

    setExamQuestion: (key) =>
      set((s) => ({ exam: { ...s.exam, questionKey: key, outcome: null, ranOn: null, durationMs: null } })),

    runExam: () => {
      const { world, scenario, exam } = get();
      const question = EXAM_QUESTIONS.find((item) => item.key === exam.questionKey);
      if (!question) {
        get().showToast('教学判分：请先选一道题。', 'warn');
        return;
      }

      const startedAt = typeof performance === 'undefined' ? Date.now() : performance.now();
      const outcome = runExamAssertions(world, question.assertions);
      const elapsed =
        (typeof performance === 'undefined' ? Date.now() : performance.now()) - startedAt;
      const durationMs = Math.round(elapsed * 10) / 10;

      set({ exam: { ...exam, outcome, ranOn: scenario.updatedAt, durationMs } });
      get().showToast(
        `教学判分：${outcome.passed} / ${outcome.results.length} 通过（${durationMs} ms）。`,
        outcome.failed === 0 ? 'info' : 'warn',
      );
    },
    replayFlow: () =>
      set((s) => ({
        animation: { token: s.animation.token + 1, playing: true, rate: s.animation.rate },
      })),

    toggleFlow: () => set((s) => ({ animation: { ...s.animation, playing: !s.animation.playing } })),

    setFlowRate: (rate) => set((s) => ({ animation: { ...s.animation, rate } })),

    showToast: (text, level = 'info') => set({ toast: { text, level } }),
    dismissToast: () => set({ toast: null }),
  };
});

/**
 * 诊断完成后是否启动动画。
 *
 * 有可动画的逐跳路径才播放；且当系统要求"减少动态效果"时不自动播放，
 * 只留给用户手动点播放（NFR-10）。
 */
function nextAnimation(
  current: AnimationState,
  result: DiagResult,
  kind: 'ping' | 'trace' | 'bandwidth' | 'dns',
): AnimationState {
  const animatable = kind !== 'dns' && result.hops.some((hop) => hop.outPortId !== undefined);
  if (!animatable) return { ...current, playing: false };
  return {
    token: current.token + 1,
    playing: !PREFERS_REDUCED_MOTION,
    rate: current.rate,
  };
}
