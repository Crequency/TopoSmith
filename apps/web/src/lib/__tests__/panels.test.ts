/**
 * 侧栏卡片布局单测（FR-69 / FR-70）
 *
 * 拖拽最容易出的错都不是"崩溃"，而是**差一格**、**越界**、**拖没了**：
 *  · 在同一列表里向下拖时，插入位按"移除前"的下标算，就会永远少走一格；
 *  · 侧栏宽度不夹取，窗口一窄就把画布挤成 0；
 *  · 存档被改坏（重复 id / 未知 id / 负数宽度）时，面板整块消失。
 * 这些都能用纯函数钉死，所以这里逐条断言行为，而不是断言实现。
 */

import { describe, expect, it } from 'vitest';
import {
  CARD_IDS,
  DEFAULT_CARDS,
  DEFAULT_ACTIVE_RIGHT,
  DEFAULT_ACTIVE_LEFT,
  DEFAULT_LEFT_W,
  DEFAULT_RIGHT_W,
  DEFAULT_RIGHT_WEIGHTS,
  LEGACY_SPLIT_KEY,
  LAYOUT_STORAGE_KEY,
  MIN_CANVAS_W,
  MIN_PANE_PX,
  RECENT_DEVICE_LIMIT,
  SIDEBAR_MAX_W,
  SIDEBAR_MIN_W,
  clampSidebarWidth,
  defaultLayout,
  horizontalInsertionIndex,
  insertionIndex,
  moveCardIds,
  normalizeLayout,
  normalizeRecentDevices,
  pruneRecentDevices,
  recordRecentDevice,
  sidebarMaxWidth,
  weightsFromBoundary,
} from '../panels';

describe('卡片顺序调整', () => {
  it('同列表内上移 / 下移各一格（插入位按"移走之后"的下标算）', () => {
    const list = ['a', 'b', 'c'];
    // 把 c 移到最前
    expect(moveCardIds(list, 'c', 0)).toEqual(['c', 'a', 'b']);
    // 把 a 移到中间：移除后是 [b, c]，插到 1 号位 → [b, a, c]
    expect(moveCardIds(list, 'a', 1)).toEqual(['b', 'a', 'c']);
    // 把 a 移到最后：移除后是 [b, c]，插到 2 号位 → [b, c, a]
    expect(moveCardIds(list, 'a', 2)).toEqual(['b', 'c', 'a']);
  });

  it('下标越界与非法值被夹住，且不丢卡片', () => {
    const list = ['a', 'b', 'c'];
    expect(moveCardIds(list, 'a', -5)).toEqual(['a', 'b', 'c']);
    expect(moveCardIds(list, 'a', 99)).toEqual(['b', 'c', 'a']);
    // 小数下标四舍五入（指针算出来的位置不总是整数）
    expect(moveCardIds(list, 'a', 1.4)).toEqual(['b', 'a', 'c']);
    expect(moveCardIds(list, 'zzz', 0)).toEqual(['zzz', 'a', 'b', 'c']);
  });

  it('插入位按卡片中线判断：首卡上方是 0，末卡下方是 n', () => {
    const boxes = [
      { top: 0, height: 100 },
      { top: 100, height: 100 },
      { top: 200, height: 100 },
    ];
    expect(insertionIndex(-10, boxes)).toBe(0);
    expect(insertionIndex(10, boxes)).toBe(0);
    expect(insertionIndex(60, boxes)).toBe(1);
    expect(insertionIndex(160, boxes)).toBe(2);
    expect(insertionIndex(400, boxes)).toBe(3);
    expect(insertionIndex(50, [])).toBe(0);
  });

  it('横向页签条的插入位按 X 中线判断：首签左侧是 0，末签右侧是 n', () => {
    const boxes = [
      { left: 0, width: 80 },
      { left: 80, width: 80 },
      { left: 160, width: 80 },
    ];
    expect(horizontalInsertionIndex(-10, boxes)).toBe(0);
    expect(horizontalInsertionIndex(39, boxes)).toBe(0);
    expect(horizontalInsertionIndex(41, boxes)).toBe(1);
    // 正好落在中线上不算越过（与纵向版本一致）
    expect(horizontalInsertionIndex(120, boxes)).toBe(1);
    expect(horizontalInsertionIndex(121, boxes)).toBe(2);
    expect(horizontalInsertionIndex(240, boxes)).toBe(3);
    expect(horizontalInsertionIndex(50, [])).toBe(0);
  });
});

describe('侧栏宽度夹取', () => {
  it('低于下限 / 高于上限都被夹住', () => {
    expect(clampSidebarWidth(10, { windowPx: 1920, oppositePx: 560 })).toBe(SIDEBAR_MIN_W);
    expect(clampSidebarWidth(9999, { windowPx: 1920, oppositePx: 560 })).toBe(SIDEBAR_MAX_W);
    expect(clampSidebarWidth(300, { windowPx: 1920, oppositePx: 560 })).toBe(300);
  });

  it('窗口变窄时，上限跟着收，画布保住下限', () => {
    // 1280 宽、另一侧 560 → 可用 = 1280 - 560 - 360 = 360
    const max = sidebarMaxWidth({ windowPx: 1280, oppositePx: 560 });
    expect(max).toBe(1280 - 560 - MIN_CANVAS_W);
    expect(clampSidebarWidth(300, { windowPx: 1280, oppositePx: 560 })).toBe(300);
    expect(clampSidebarWidth(600, { windowPx: 1280, oppositePx: 560 })).toBe(max);
    // 极窄窗口：合法区间为空时退化为下限（宁可挤画布，也不能让侧栏消失）
    expect(clampSidebarWidth(400, { windowPx: 500, oppositePx: 380 })).toBe(SIDEBAR_MIN_W);
  });

  it('默认右宽 560 在宽窗口下成立，1024 窗口下按画布下限夹到 424', () => {
    expect(DEFAULT_RIGHT_W).toBe(SIDEBAR_MAX_W);
    expect(clampSidebarWidth(DEFAULT_RIGHT_W, { windowPx: 1600, oppositePx: 240 })).toBe(560);
    // 1024 - 左栏 240 - 画布下限 360 = 424
    expect(clampSidebarWidth(DEFAULT_RIGHT_W, { windowPx: 1024, oppositePx: 240 })).toBe(424);
    expect(sidebarMaxWidth({ windowPx: 1024, oppositePx: 240 })).toBe(424);
  });

  it('窗口宽度未知（服务端 / 单测环境）时只做固定上下限夹取', () => {
    expect(clampSidebarWidth(300, { windowPx: 0, oppositePx: 0 })).toBe(300);
    expect(clampSidebarWidth(Number.NaN, { windowPx: 0, oppositePx: 0 })).toBe(SIDEBAR_MIN_W);
  });
});

describe('上下两块的高度比例（FR-60 的推广）', () => {
  it('边界跟手：拖到区域 1/4 处 → 上面那块拿 1/4 的权重', () => {
    // 区域 800px：拖到 200px 处 → 上面那块占 1/4
    const [above, below] = weightsFromBoundary([1, 1], { regionPx: 800, pointerOffsetPx: 200 });
    expect(above).toBeCloseTo(0.5, 6);
    expect(below).toBeCloseTo(1.5, 6);
    // 权重之和守恒（总高度不变）
    expect(above + below).toBeCloseTo(2, 6);
  });

  it('两块都保住最小高度：拖到顶部 / 底部也压不没', () => {
    const region = 400;
    const top = weightsFromBoundary([1, 1], { regionPx: region, pointerOffsetPx: 0 });
    const bottom = weightsFromBoundary([1, 1], { regionPx: region, pointerOffsetPx: 9999 });
    const shareOf = (pair: [number, number]) => pair[0] / (pair[0] + pair[1]);
    expect(shareOf(top) * region).toBeCloseTo(MIN_PANE_PX, 0);
    expect((1 - shareOf(bottom)) * region).toBeCloseTo(MIN_PANE_PX, 0);
  });

  it('非法输入（区域为 0、权重为 0）原样返回，不产生 NaN', () => {
    expect(weightsFromBoundary([1, 1], { regionPx: 0, pointerOffsetPx: 10 })).toEqual([1, 1]);
    expect(weightsFromBoundary([0, 0], { regionPx: 400, pointerOffsetPx: 10 })).toEqual([0, 0]);
  });
});

describe('布局读写与容错', () => {
  it('默认布局：页面按登记表归位（左 3 / 右 5），左栏停在设备目录、右栏停在检查器，宽度 240 / 560', () => {
    const layout = defaultLayout();
    expect(layout.left).toEqual(['palette', 'tree', 'recent']);
    expect(layout.right).toEqual(['inspector', 'diagnostics', 'matrix', 'diff', 'exam']);
    expect(layout.recentDevices).toEqual([]);
    expect(layout.activeLeft).toBe('palette');
    expect(layout.activeRight).toBe(DEFAULT_ACTIVE_RIGHT);
    expect(layout.activeRight).toBe('inspector');
    // 「场景对比」是低频工具，默认收起（见 panels.ts 的 DEFAULT_COLLAPSED）
    expect(layout.collapsed).toEqual({ diff: true, exam: true });
    expect(layout.leftWidth).toBe(DEFAULT_LEFT_W);
    expect(layout.rightWidth).toBe(DEFAULT_RIGHT_W);
    expect(layout.rightWidth).toBe(560);
    expect(layout.weights).toEqual(DEFAULT_RIGHT_WEIGHTS);
    expect([...layout.left, ...layout.right].sort()).toEqual([...CARD_IDS].sort());
    expect(layout.left).toContain('tree');
    expect(layout.left).toContain('recent');
    expect(layout.right).toEqual(['inspector', 'diagnostics', 'matrix', 'diff', 'exam']);
  });

  it('登记表：矩阵是右栏独立页，紧跟在连通性诊断之后；最近是左栏第三页，紧跟节点树', () => {
    const index = DEFAULT_CARDS.findIndex((card) => card.id === 'matrix');
    expect(index).toBeGreaterThan(0);
    expect(DEFAULT_CARDS[index]).toEqual({ id: 'matrix', title: '矩阵', side: 'right' });
    expect(DEFAULT_CARDS[index - 1]?.id).toBe('diagnostics');
    expect(DEFAULT_CARDS[index + 1]?.id).toBe('diff');
    const recentIndex = DEFAULT_CARDS.findIndex((card) => card.id === 'recent');
    expect(recentIndex).toBeGreaterThan(0);
    expect(DEFAULT_CARDS[recentIndex]).toEqual({ id: 'recent', title: '最近', side: 'left' });
    expect(DEFAULT_CARDS[recentIndex - 1]?.id).toBe('tree');
    expect(DEFAULT_CARDS[recentIndex + 1]?.id).toBe('inspector');
    expect(CARD_IDS).toContain('matrix');
    expect(CARD_IDS).toContain('recent');
    expect(CARD_IDS).toHaveLength(8);
  });

  it('坏存档被整理成合法布局：不重复、不丢失、不出现未知页面', () => {
    const layout = normalizeLayout({
      left: ['tree', 'tree', 'nope', 42],
      right: ['diagnostics'],
      collapsed: { tree: true, nope: true, inspector: false },
      weights: { inspector: 3, nope: 9, diagnostics: -1 },
      leftWidth: -50,
      rightWidth: 'wide',
    });
    // 旧存档没有「最近」：补到左栏末尾（保留已有顺序）
    expect(layout.left).toEqual(['tree', 'palette', 'recent']);
    // 新页「矩阵」补在右栏末尾，其余卡片按默认侧补回
    expect(layout.right).toEqual(['diagnostics', 'inspector', 'diff', 'exam', 'matrix']);
    // 折叠只记"确实折叠了"的页面（false 项被丢掉）；左栏页面是页签，折叠状态被忽略
    // 存档给了 collapsed（哪怕没提 diff），就以存档为准：不再合并默认折叠
    expect(layout.collapsed).toEqual({ tree: true });
    expect(layout.activeLeft).toBe('tree');
    // 坏存档没给 activeRight → 迁移到默认的检查器
    expect(layout.activeRight).toBe('inspector');
    // 非法权重被忽略、合法权重保留
    expect(layout.weights['inspector']).toBe(3);
    expect(layout.weights['diagnostics']).toBe(DEFAULT_RIGHT_WEIGHTS['diagnostics']);
    expect(layout.leftWidth).toBe(-50); // 负数留给渲染时的夹取处理（读取时不悄悄改用户数据）
    expect(layout.rightWidth).toBe(DEFAULT_RIGHT_W);
    expect([...layout.left, ...layout.right].sort()).toEqual([...CARD_IDS].sort());
  });

  it('折叠状态以存档为准（右栏面板的折叠/展开会被记住）', () => {
    // 存档里显式给了 collapsed（哪怕是空的）就以存档为准：展开过的页面不该被默认值摁回去
    expect(normalizeLayout({ collapsed: {} }).collapsed).toEqual({});
    expect(normalizeLayout({ collapsed: { diagnostics: true } }).collapsed).toEqual({
      diagnostics: true,
    });
    // 老存档没有 collapsed 字段时才用默认折叠（场景对比默认收起）
    expect(normalizeLayout({ left: [], right: [] }).collapsed).toEqual({ diff: true, exam: true });
  });

  it('选中的页签必须真的在左栏里（页签会被拖走）', () => {
    // 存档里选中的是已经被搬到右栏的节点树 → 回落到左栏第一页
    expect(normalizeLayout({ left: ['palette'], right: ['tree'], activeLeft: 'tree' }).activeLeft).toBe(
      'palette',
    );
    // 整份存档都为空 → 按默认侧补全，选中项落到默认页（不是空字符串）
    expect(normalizeLayout({ left: [], right: [], activeLeft: 'palette' }).activeLeft).toBe(
      DEFAULT_ACTIVE_LEFT,
    );
    // 正常情况原样保留
    expect(normalizeLayout({ left: ['palette', 'tree'], activeLeft: 'tree' }).activeLeft).toBe('tree');
    expect(
      normalizeLayout({ left: ['palette', 'tree', 'recent'], activeLeft: 'recent' }).activeLeft,
    ).toBe('recent');
  });

  it('右侧页签的选中项：缺 activeRight 的旧存档迁到检查器，检查器不在右栏时退到第一页', () => {
    // 旧存档（页签化之前没有 activeRight）→ 默认检查器
    expect(
      normalizeLayout({ left: ['palette', 'tree'], right: ['inspector', 'diagnostics', 'diff', 'exam'] })
        .activeRight,
    ).toBe('inspector');
    // 旧存档里检查器已经被搬到左栏 → 右栏第一页（诊断）
    expect(normalizeLayout({ left: ['palette', 'inspector'], right: ['diagnostics', 'tree'] }).activeRight).toBe(
      'diagnostics',
    );
    // 指向左栏页面 / 未知页面 → 回到默认检查器
    expect(
      normalizeLayout({
        left: ['palette', 'tree'],
        right: ['diagnostics', 'diff', 'inspector', 'exam'],
        activeRight: 'palette',
      }).activeRight,
    ).toBe('inspector');
    expect(
      normalizeLayout({ left: ['palette', 'tree'], right: ['inspector', 'diagnostics', 'diff', 'exam'], activeRight: 'nope' })
        .activeRight,
    ).toBe('inspector');
    // 合法选中项原样保留
    expect(
      normalizeLayout({ left: ['palette', 'tree'], right: ['inspector', 'diagnostics', 'diff', 'exam'], activeRight: 'exam' })
        .activeRight,
    ).toBe('exam');
    // 右栏被搬空 → 空串（渲染为空，不硬塞一个不在右栏的页面）
    expect(
      normalizeLayout({
        left: ['palette', 'tree', 'inspector', 'diagnostics', 'matrix', 'diff', 'exam'],
        right: [],
      })
        .activeRight,
    ).toBe('');
  });

  it('跨栏移动过的页面不会被"补回默认那一侧"', () => {
    // 用户把检查器拖到了左栏：它必须留在左栏，而不是因为"默认在右侧"被补回去
    const layout = normalizeLayout({ left: ['inspector', 'palette'], right: ['tree'] });
    expect(layout.left).toEqual(['inspector', 'palette', 'recent']);
    expect(layout.right).toEqual(['tree', 'diagnostics', 'diff', 'exam', 'matrix']);
    expect([...layout.left, ...layout.right].sort()).toEqual([...CARD_IDS].sort());
  });

  it('旧存档没有 matrix：补到右栏末尾，用户顺序 / activeRight / 宽度 / 折叠全部保留', () => {
    const layout = normalizeLayout({
      left: ['tree', 'palette'],
      right: ['exam', 'diff', 'diagnostics', 'inspector'],
      activeLeft: 'palette',
      activeRight: 'exam',
      collapsed: { diff: true, exam: true },
      weights: { inspector: 1.1, diagnostics: 1.4, diff: 1 },
      leftWidth: 260,
      rightWidth: 420,
    });
    expect(layout.left).toEqual(['tree', 'palette', 'recent']);
    expect(layout.right).toEqual(['exam', 'diff', 'diagnostics', 'inspector', 'matrix']);
    expect(layout.activeLeft).toBe('palette');
    expect(layout.activeRight).toBe('exam');
    expect(layout.leftWidth).toBe(260);
    expect(layout.rightWidth).toBe(420);
    expect(layout.collapsed).toEqual({ diff: true, exam: true });
    expect(layout.weights['inspector']).toBe(1.1);
    expect([...layout.left, ...layout.right].sort()).toEqual([...CARD_IDS].sort());
  });

  it('没有旧存档（null / 空对象）：按登记表顺序建默认布局，矩阵在连通性诊断之后', () => {
    expect(normalizeLayout(null).right).toEqual(['inspector', 'diagnostics', 'matrix', 'diff', 'exam']);
    expect(normalizeLayout({}).right).toEqual(['inspector', 'diagnostics', 'matrix', 'diff', 'exam']);
    expect(normalizeLayout(undefined).right).toEqual(['inspector', 'diagnostics', 'matrix', 'diff', 'exam']);
  });

  it('旧存档已经把矩阵拖到左栏：原样留在左栏，不会重复补到右栏', () => {
    const layout = normalizeLayout({
      left: ['palette', 'matrix', 'tree'],
      right: ['inspector', 'diagnostics', 'diff', 'exam'],
      activeLeft: 'matrix',
      activeRight: 'matrix',
    });
    expect(layout.left).toEqual(['palette', 'matrix', 'tree', 'recent']);
    expect(layout.right).toEqual(['inspector', 'diagnostics', 'diff', 'exam']);
    expect(layout.activeLeft).toBe('matrix');
    // activeRight 指向已搬去左栏的矩阵 → 回落默认的检查器
    expect(layout.activeRight).toBe('inspector');
    expect([...layout.left, ...layout.right].sort()).toEqual([...CARD_IDS].sort());
  });

  it('没有新存档时，用 FR-60 时代的分割比例还原两块权重', () => {
    const layout = normalizeLayout(null, 0.3);
    expect(layout.weights['inspector']).toBeCloseTo(0.3, 6);
    expect(layout.weights['diagnostics']).toBeCloseTo(0.7, 6);
  });

  it('存储键是稳定的（改键名等于丢掉所有人的布局）', () => {
    expect(LAYOUT_STORAGE_KEY).toBe('toposmith.ui.layout.v1');
    expect(LEGACY_SPLIT_KEY).toBe('toposmith.ui.sidebarSplit');
  });

  it('旧存档没有 recent：补到左栏末尾，用户顺序 / activeLeft / 宽度 / 折叠全部保留', () => {
    const layout = normalizeLayout({
      left: ['tree', 'palette'],
      right: ['exam', 'diff', 'diagnostics', 'inspector', 'matrix'],
      activeLeft: 'palette',
      activeRight: 'exam',
      collapsed: { diff: true, exam: true },
      weights: { inspector: 1.1, diagnostics: 1.4, diff: 1 },
      leftWidth: 260,
      rightWidth: 420,
    });
    expect(layout.left).toEqual(['tree', 'palette', 'recent']);
    expect(layout.right).toEqual(['exam', 'diff', 'diagnostics', 'inspector', 'matrix']);
    expect(layout.activeLeft).toBe('palette');
    expect(layout.activeRight).toBe('exam');
    expect(layout.leftWidth).toBe(260);
    expect(layout.rightWidth).toBe(420);
    expect(layout.collapsed).toEqual({ diff: true, exam: true });
    expect(layout.recentDevices).toEqual([]);
    expect([...layout.left, ...layout.right].sort()).toEqual([...CARD_IDS].sort());
  });

  it('旧存档里把最近拖到了右栏：原样留在右栏，不会重复补到左栏', () => {
    const layout = normalizeLayout({
      left: ['palette', 'tree'],
      right: ['inspector', 'recent', 'diagnostics', 'matrix', 'diff', 'exam'],
      activeRight: 'recent',
    });
    expect(layout.left).toEqual(['palette', 'tree']);
    expect(layout.right).toEqual(['inspector', 'recent', 'diagnostics', 'matrix', 'diff', 'exam']);
    expect(layout.activeRight).toBe('recent');
    expect([...layout.left, ...layout.right].sort()).toEqual([...CARD_IDS].sort());
  });
});

describe('最近设备（左栏「最近」页）', () => {
  it('记录：新看的提到最前、不重复、超上限丢掉最旧的，且不改原数组', () => {
    let list: string[] = [];
    expect(recordRecentDevice(list, '')).toEqual([]);
    list = recordRecentDevice(list, 'a');
    list = recordRecentDevice(list, 'b');
    expect(list).toEqual(['b', 'a']);
    // 再看 a：提到最前，而不是追加成重复项
    list = recordRecentDevice(list, 'a');
    expect(list).toEqual(['a', 'b']);
    expect(list).toHaveLength(2);
    // 原数组保持不被原地修改
    const frozen = ['x', 'y'];
    expect(recordRecentDevice(frozen, 'z')).toEqual(['z', 'x', 'y']);
    expect(frozen).toEqual(['x', 'y']);
    // 连续看 15 台：只保留最近 12 台，最新在前
    let many: string[] = [];
    for (let i = 0; i < RECENT_DEVICE_LIMIT + 3; i += 1) {
      many = recordRecentDevice(many, `dev-${i}`);
    }
    expect(many).toHaveLength(RECENT_DEVICE_LIMIT);
    expect(many[0]).toBe(`dev-${RECENT_DEVICE_LIMIT + 2}`);
    expect(many.at(-1)).toBe('dev-3');
  });

  it('读回存档时整理：非数组 / 非字符串 / 空串 / 重复被丢弃，顺序保持最近优先，超上限截断', () => {
    expect(normalizeRecentDevices(undefined)).toEqual([]);
    expect(normalizeRecentDevices(null)).toEqual([]);
    expect(normalizeRecentDevices('dev-pc')).toEqual([]);
    expect(normalizeRecentDevices(['a', 'a', '', 42, null, 'b', 'a'])).toEqual(['a', 'b']);
    const many = Array.from({ length: RECENT_DEVICE_LIMIT + 4 }, (_, i) => `d${i}`);
    expect(normalizeRecentDevices(many)).toHaveLength(RECENT_DEVICE_LIMIT);
    expect(normalizeRecentDevices(many).at(-1)).toBe(`d${RECENT_DEVICE_LIMIT - 1}`);
    // 自定义上限（测试 / 后续调整用）
    expect(normalizeRecentDevices(['a', 'b', 'c'], 2)).toEqual(['a', 'b']);
  });

  it('剔除已不存在的设备：保留其余设备的最近顺序', () => {
    expect(pruneRecentDevices(['a', 'b', 'c'], new Set(['c', 'a', 'x']))).toEqual(['a', 'c']);
    expect(pruneRecentDevices(['a', 'b'], [])).toEqual([]);
    expect(pruneRecentDevices([], new Set(['a']))).toEqual([]);
  });

  it('布局读写：默认空列表；旧存档缺省为空；坏项读回时整理；合法记录原样保留', () => {
    expect(defaultLayout().recentDevices).toEqual([]);
    expect(normalizeLayout(null).recentDevices).toEqual([]);
    expect(normalizeLayout({ left: ['palette', 'tree'], right: ['tree'] }).recentDevices).toEqual([]);
    const layout = normalizeLayout({
      left: ['palette', 'tree', 'recent'],
      right: ['inspector', 'diagnostics', 'matrix', 'diff', 'exam'],
      activeLeft: 'recent',
      recentDevices: ['dev-pc', 'dev-pc', 7, '', 'dev-sw'],
    });
    expect(layout.recentDevices).toEqual(['dev-pc', 'dev-sw']);
    expect(layout.activeLeft).toBe('recent');
    // 形状合法但设备已不在场景的 id 由 store 在读盘 / 场景变更时剔除（这里不越权判断）
    expect(normalizeLayout({ recentDevices: ['ghost'] }).recentDevices).toEqual(['ghost']);
  });
});
