/**
 * 侧栏页面布局（纯函数，FR-69 / FR-70）
 *
 * 每个侧栏由若干**页面**（page）组成，每页是一整块内容；**左右两侧都用页签切换**
 * （页签是页面的标题，也是拖拽手柄）—— 一次看一个，与 VSCode 的主侧栏（一次显示一个
 * 视图容器）一致。页面可以在两侧之间搬家，所以"归属"由布局数据决定，不看默认值。
 *
 * 旧版右侧栏是上下堆叠、按权重分配高度（`SidebarStack`）；布局里的 `collapsed` /
 * `weights` 字段与 `DEFAULT_RIGHT_WEIGHTS` 仍保留，作为旧存档迁移与 `SidebarStack`
 * 兼容之用，新的右侧页签界面不再消费它们。
 *
 * 这些计算全部抽成纯函数放在这里，原因有两个：
 *  1. 指针拖拽最容易出的错（插入位差一格、越界、把某一块拖没）都能用单测钉住，
 *     不必靠手点画布才发现；
 *  2. 布局要落盘（localStorage），存的是**数据**，读写与迁移也需要可测的纯逻辑。
 */

/* ────────────────────────────── 页面登记表 ────────────────────────────── */

export type SidebarSide = 'left' | 'right';

export interface CardMeta {
  id: string;
  title: string;
  /** 默认所在侧 */
  side: SidebarSide;
}

/**
 * 页面的**默认**归属与顺序（用户改过的顺序存在 localStorage 里）。
 *
 * 左侧三页：设备目录（全部分组在一页里滚动）、节点树与最近（最近查看过的设备）。
 * 右侧五页：检查器、连通性诊断、矩阵、场景对比、教学判分 —— 同样用页签切换。
 */
export const DEFAULT_CARDS: CardMeta[] = [
  { id: 'palette', title: '设备目录', side: 'left' },
  { id: 'tree', title: '节点树', side: 'left' },
  { id: 'recent', title: '最近', side: 'left' },
  { id: 'inspector', title: '检查器', side: 'right' },
  { id: 'diagnostics', title: '连通性诊断', side: 'right' },
  { id: 'matrix', title: '矩阵', side: 'right' },
  { id: 'diff', title: '场景对比', side: 'right' },
  { id: 'exam', title: '教学判分', side: 'right' },
];

export const CARD_IDS = DEFAULT_CARDS.map((card) => card.id);

export function cardTitle(cardId: string): string {
  return DEFAULT_CARDS.find((card) => card.id === cardId)?.title ?? cardId;
}

/**
 * 右侧栏旧版堆叠的默认权重：1.1 : 1.4 ≈ 44% : 56%（与 FR-60 的默认分割一致）。
 * 仅 `SidebarStack` 兼容与旧存档迁移使用；页签界面不消费权重。
 */
export const DEFAULT_RIGHT_WEIGHTS: Record<string, number> = {
  inspector: 1.1,
  diagnostics: 1.4,
  matrix: 1.2,
  diff: 1,
};

/** 左侧栏默认显示哪一页（设备目录，与旧版默认页签一致） */
export const DEFAULT_ACTIVE_LEFT = 'palette';
/** 右侧栏默认显示哪一页（检查器） */
export const DEFAULT_ACTIVE_RIGHT = 'inspector';

/* ────────────────────────────── 最近设备 ────────────────────────────── */

/** 「最近」页最多记住多少台设备（超出时丢掉最旧的） */
export const RECENT_DEVICE_LIMIT = 12;

/**
 * 把落盘的最近记录整理成合法列表：丢掉非字符串 / 空串，去重，截到上限。
 *
 * 最近记录是"最近优先"（下标 0 最新）。这里只做**形状**整理；设备 id 是否还
 * 存在于当前场景由场景变更时调用 `pruneRecentDevices` 剔除（要拿到世界才知道）。
 */
export function normalizeRecentDevices(value: unknown, limit = RECENT_DEVICE_LIMIT): string[] {
  if (!Array.isArray(value)) return [];
  const max = Number.isFinite(limit) ? Math.max(0, Math.floor(limit)) : RECENT_DEVICE_LIMIT;
  const out: string[] = [];
  for (const id of value) {
    if (typeof id !== 'string' || id.length === 0) continue;
    if (out.includes(id)) continue;
    out.push(id);
    if (out.length >= max) break;
  }
  return out;
}

/**
 * 记下一次"查看"：把设备提到最前；已在列表里的旧位置移除；超上限丢掉最旧的。
 * 返回新数组（不原地改），方便调用方比较是否真的发生变化。
 */
export function recordRecentDevice(
  list: readonly string[],
  deviceId: string,
  limit = RECENT_DEVICE_LIMIT,
): string[] {
  if (deviceId.length === 0) return [...list];
  const max = Number.isFinite(limit) ? Math.max(0, Math.floor(limit)) : RECENT_DEVICE_LIMIT;
  return [deviceId, ...list.filter((id) => id !== deviceId)].slice(0, max);
}

/** 剔除已经不在当前世界里的设备（删设备 / 换场景后调用），保留其余设备的最近顺序 */
export function pruneRecentDevices(
  list: readonly string[],
  validIds: Iterable<string>,
): string[] {
  const valid = new Set(validIds);
  return list.filter((id) => valid.has(id));
}

/* ────────────────────────────── 侧栏宽度 ────────────────────────────── */

/** 侧栏宽度下限：再窄就看不清设备名了 */
export const SIDEBAR_MIN_W = 180;
/** 侧栏宽度上限（用户手动能拖到的最宽） */
export const SIDEBAR_MAX_W = 560;
/** 画布至少要留下的宽度：拖侧栏不能把画布挤没 */
export const MIN_CANVAS_W = 360;

export const DEFAULT_LEFT_W = 240;
/** 右侧栏默认宽度：页签化之后 560 才放得下五页签与检查器的端口表（上限同为 560） */
export const DEFAULT_RIGHT_W = 560;

export interface SidebarWidthOptions {
  /** 浏览器窗口宽度 */
  windowPx: number;
  /** 另一侧侧栏的当前宽度（画布不是唯一被挤压的对象） */
  oppositePx: number;
}

/**
 * 把侧栏宽度夹进合法区间。
 *
 * 上限是三者的最小：用户上限、窗口留给画布后的余量。窗口很窄时可能出现
 * "合法区间为空"的情况 —— 这时退化为下限（宁可挤画布，也不让侧栏消失到看不见）。
 */
/** 当前窗口下这一侧能到的最宽值（aria-valuemax 与夹取共用同一份算法） */
export function sidebarMaxWidth(options: SidebarWidthOptions): number {
  const { windowPx, oppositePx } = options;
  if (!Number.isFinite(windowPx) || windowPx <= 0) return SIDEBAR_MAX_W;
  const room = windowPx - (Number.isFinite(oppositePx) ? oppositePx : 0) - MIN_CANVAS_W;
  return Math.max(SIDEBAR_MIN_W, Math.min(SIDEBAR_MAX_W, Math.floor(room)));
}

export function clampSidebarWidth(width: number, options: SidebarWidthOptions): number {
  if (!Number.isFinite(width)) return SIDEBAR_MIN_W;
  const max = sidebarMaxWidth(options);
  return Math.round(Math.max(SIDEBAR_MIN_W, Math.min(max, width)));
}

/* ────────────────────────── 卡片顺序与拖拽插入位 ────────────────────────── */

/**
 * 把 `cardId` 移动到列表的 `index` 位置（**移除之后**的下标语义）。
 *
 * 语义刻意规定为"先移除、再按移除后的下标插入"：拖拽时算出来的插入位就是
 * "松手后它会落在第几个"，而不是"插在原来第几个元素之前" —— 后者在同一列表里
 * 向下拖动时会差一格，是最常见的手感 bug。
 */
export function moveCardIds(list: string[], cardId: string, index: number): string[] {
  const without = list.filter((id) => id !== cardId);
  const clamped = Math.max(0, Math.min(without.length, Math.round(index)));
  return [...without.slice(0, clamped), cardId, ...without.slice(clamped)];
}

export interface CardBox {
  /** 元素在容器内的纵向区间（像素） */
  top: number;
  height: number;
}

/**
 * 指针落在哪个插入位：与每个落点（页签 / 面板标题）的**中线**比较。
 *
 * 返回 0‥n（n = 卡片数），正好是 `moveCardIds` 需要的下标语义。
 */
export function insertionIndex(pointerY: number, boxes: CardBox[]): number {
  let index = 0;
  for (const box of boxes) {
    if (pointerY > box.top + box.height / 2) index += 1;
  }
  return index;
}

/** 页签条上的一个页签在容器内的横向区间（像素） */
export interface TabBox {
  left: number;
  width: number;
}

/**
 * 横向页签条的落点：与每个页签的**中线**比较（`insertionIndex` 的横向版本）。
 *
 * 左右两侧现在都是页签，拖拽时按 X 轴算插入位；返回 0‥n，正好是
 * `moveCardIds` 需要的下标语义。与纵向版本分开命名，避免"哪个轴"要靠调用方猜。
 */
export function horizontalInsertionIndex(pointerX: number, boxes: TabBox[]): number {
  let index = 0;
  for (const box of boxes) {
    if (pointerX > box.left + box.width / 2) index += 1;
  }
  return index;
}

/**
 * 选中页签的兜底：优先默认页（若还在列表里），否则列表第一页；列表为空时返回空串。
 *
 * 右侧栏在迁移（旧存档没有 `activeRight`）与"选中的页面被搬走"时共用这一条规则。
 */
export function fallbackActiveTab(list: string[], preferred: string): string {
  if (list.includes(preferred)) return preferred;
  return list[0] ?? '';
}

/* ─────────────────── 右侧栏：可拖动的分割（FR-60 的推广） ─────────────────── */

/** 一块面板的最小高度（像素）：低于它面板里连一行都显示不全（FR-60 的约定） */
export const MIN_PANE_PX = 132;

/**
 * 拖动两张相邻卡片之间的分隔条之后，这两张卡片各自的新权重。
 *
 * 权重按 `flexGrow` 分配容器高度，所以"边界落在 pointerY"这件事等价于
 * "上面那张卡片的权重占两者之和的 pointerY 比例"。两块的最小高度由 `minPx` 保证 ——
 * 这就是 FR-60 里 `clampPaneRatio` 的推广形式（原来是两块固定比例，现在是 N 块权重）。
 */
export function weightsFromBoundary(
  pair: [number, number],
  options: { regionPx: number; pointerOffsetPx: number; minPx?: number },
): [number, number] {
  const { regionPx, pointerOffsetPx, minPx = MIN_PANE_PX } = options;
  const [above, below] = pair;
  const total = above + below;
  if (!Number.isFinite(regionPx) || regionPx <= 0 || total <= 0) return [above, below];

  const minRatio = Math.min(0.5, minPx / regionPx);
  const ratio = Math.max(minRatio, Math.min(1 - minRatio, pointerOffsetPx / regionPx));
  return [total * ratio, total * (1 - ratio)];
}

/* ────────────────────────────── 布局读写 ────────────────────────────── */

export interface UiLayout {
  /** 左右两侧的卡片顺序（卡片的"归属"由它决定，不再看默认值） */
  left: string[];
  right: string[];
  /** 左侧栏当前显示哪一页（页签选中项） */
  activeLeft: string;
  /** 右侧栏当前显示哪一页（页签选中项） */
  activeRight: string;
  /** 折叠状态（只对右侧栏的堆叠页面有意义，缺省 = 展开） */
  collapsed: Record<string, boolean>;
  /** 右侧栏各页面的权重 */
  weights: Record<string, number>;
  leftWidth: number;
  rightWidth: number;
  /**
   * 「最近」页记录过的设备 id（最近优先，最新在前）。
   *
   * 属于**使用偏好**，随布局一起落盘：换场景 / 清空拓扑只剔除已不存在的设备，
   * 不重置其余记录；重置布局也保留它（它不是"布局"）。
   */
  recentDevices: string[];
}

export const LAYOUT_STORAGE_KEY = 'toposmith.ui.layout.v1';
/** FR-60 时代的分割比例（迁移用：老用户的高度偏好不该在升级后丢掉） */
export const LEGACY_SPLIT_KEY = 'toposmith.ui.sidebarSplit';

/**
 * 默认折叠的页面：右侧栏一个都不折。
 *
 * 左栏不需要折叠概念 —— 页签本身就是"一次只看一页"。折叠只用于右侧栏的堆叠页面
 * （把不常看的诊断收起来，给检查器让高度）。
 */
/**
 * 默认折叠的页面。
 *
 * 「场景对比」是低频但重要的工具（评审 / 复盘时用），默认收起，
 * 免得它一直占着右栏三分之一的高度；标题栏一点就展开。
 */
export const DEFAULT_COLLAPSED: Record<string, boolean> = { diff: true, exam: true };

/** 默认布局：页面按登记表归位，宽度取当前界面的实测值 */
export function defaultLayout(): UiLayout {
  return {
    left: DEFAULT_CARDS.filter((card) => card.side === 'left').map((card) => card.id),
    right: DEFAULT_CARDS.filter((card) => card.side === 'right').map((card) => card.id),
    activeLeft: DEFAULT_ACTIVE_LEFT,
    activeRight: DEFAULT_ACTIVE_RIGHT,
    collapsed: { ...DEFAULT_COLLAPSED },
    weights: { ...DEFAULT_RIGHT_WEIGHTS },
    leftWidth: DEFAULT_LEFT_W,
    rightWidth: DEFAULT_RIGHT_W,
    recentDevices: [],
  };
}

/**
 * 把任意（可能被手工改坏、或来自旧版本）的输入整理成合法布局。
 *
 * 三条不变量：卡片不重复、不丢失、不凭空出现；这样"读到一个坏存档"最多是顺序退回默认，
 * 而不是整块面板消失。
 */
export function normalizeLayout(input: unknown, legacyRatio?: number | null): UiLayout {
  const base = defaultLayout();
  const raw = (typeof input === 'object' && input !== null ? input : {}) as Partial<UiLayout>;

  const seen = new Set<string>();
  // 先把存档里两条链表的合法 id 收下来（**不做补全**，否则一张被拖到右侧的卡片
  // 会因为"默认在左侧"被补回左边，跨栏移动等于白做）
  const takeIds = (value: unknown): string[] => {
    const list = Array.isArray(value) ? value : [];
    const out: string[] = [];
    for (const id of list) {
      if (typeof id !== 'string') continue;
      if (!CARD_IDS.includes(id) || seen.has(id)) continue;
      seen.add(id);
      out.push(id);
    }
    return out;
  };

  const left = takeIds(raw.left);
  const right = takeIds(raw.right);
  /** 存档里是否真的带了页面顺序：没有（首次打开 / 空存档）就按登记表顺序建默认布局 */
  const hasStoredLists = Array.isArray(raw.left) || Array.isArray(raw.right);
  // 没被任何一侧提到的旧卡片（或存档被改坏）：按默认侧补回去
  for (const card of DEFAULT_CARDS) {
    // 旧存档缺「矩阵」/「最近」时统一补到各自栏末尾（见下）；没有存档时按登记表顺序
    // 放回诊断之后 / 节点树之后
    if ((card.id === 'matrix' || card.id === 'recent') && hasStoredLists) continue;
    if (seen.has(card.id)) continue;
    seen.add(card.id);
    (card.side === 'left' ? left : right).push(card.id);
  }
  /*
   * 「最近」是新增的左栏页：旧存档里没有它。与「矩阵」同一策略 —— 补到左栏**末尾**，
   * 而不是按登记表顺序插在节点树之后 —— 这样用户已排好的左栏顺序与 activeLeft
   * 原样保留。若用户（在新版本里）已经把最近拖到了右栏，takeIds 已收下它，不会重复补。
   */
  if (!seen.has('recent')) {
    seen.add('recent');
    left.push('recent');
  }
  /*
   * 「矩阵」是新增的右栏页：旧存档里没有它。一律补到右栏**末尾**，而不是按登记表
   * 顺序插在中间 —— 用户已排好的顺序与 activeRight 原样保留。若用户已经把矩阵拖到
   * 左栏，上面 takeIds 已经收下它，这里不会重复补。
   */
  if (!seen.has('matrix')) {
    seen.add('matrix');
    right.push('matrix');
  }

  /*
   * 折叠状态：**存档里有这一项就以存档为准**（用户把节点树展开过 → 里面没有 tree，
   * 那就该保持展开）；存档里没有这一项（第一次打开 / 老存档）才用默认折叠。
   * 这两种情况必须区分，否则"用户展开过"会被默认值一次次摁回去。
   */
  const collapsed: Record<string, boolean> = {};
  if (typeof raw.collapsed === 'object' && raw.collapsed !== null) {
    for (const [id, value] of Object.entries(raw.collapsed)) {
      if (CARD_IDS.includes(id) && value === true) collapsed[id] = true;
    }
  } else {
    Object.assign(collapsed, base.collapsed);
  }

  const weights: Record<string, number> = { ...base.weights };
  if (typeof raw.weights === 'object' && raw.weights !== null) {
    for (const [id, value] of Object.entries(raw.weights)) {
      if (!CARD_IDS.includes(id)) continue;
      if (typeof value === 'number' && Number.isFinite(value) && value > 0) weights[id] = value;
    }
  } else if (typeof legacyRatio === 'number' && Number.isFinite(legacyRatio)) {
    // 旧版只有一个"上/下比例"：把它还原成检查器与诊断两块权重
    const ratio = Math.max(0.05, Math.min(0.95, legacyRatio));
    weights['inspector'] = ratio;
    weights['diagnostics'] = 1 - ratio;
  }

  return {
    left,
    right,
    // 选中的页签必须真的在左侧栏里：页签会被拖走，落盘时可能指着已搬走的页面
    activeLeft:
      typeof raw.activeLeft === 'string' && left.includes(raw.activeLeft)
        ? raw.activeLeft
        : (left[0] ?? DEFAULT_ACTIVE_LEFT),
    /*
     * 右侧栏的选中页签：旧存档没有 `activeRight` 字段（页签化之前只有堆叠面板），
     * 缺失 / 指向已搬走的页面时落到默认的检查器；检查器也被搬到左栏时才退到右栏第一页。
     */
    activeRight:
      typeof raw.activeRight === 'string' && right.includes(raw.activeRight)
        ? raw.activeRight
        : fallbackActiveTab(right, DEFAULT_ACTIVE_RIGHT),
    collapsed,
    weights,
    leftWidth:
      typeof raw.leftWidth === 'number' && Number.isFinite(raw.leftWidth)
        ? Math.round(raw.leftWidth)
        : base.leftWidth,
    rightWidth:
      typeof raw.rightWidth === 'number' && Number.isFinite(raw.rightWidth)
        ? Math.round(raw.rightWidth)
        : base.rightWidth,
    // 旧存档没有这个字段 → 默认空列表；坏项 / 重复 / 超上限在读回时整理掉
    recentDevices: normalizeRecentDevices(raw.recentDevices),
  };
}
