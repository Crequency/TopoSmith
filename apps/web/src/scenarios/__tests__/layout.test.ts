/**
 * 预置场景排版不变量（Issue #8 方向 4）
 *
 * 预置坐标是产品内容，但**排版**必须是可验证的不变量：
 *   1. 用真实卡片足迹（`hitRect`：4U 152×86、8U 152×178、上架 250×86、机柜 310×1010/320）
 *      两两不相交；除「上架设备在自己机柜里」与「同一机柜内相邻 U 位（4U 卡片 6 间隙）」外，
 *      任意两件设备的间距至少 16（现在实际最小是 24）。
 *   2. 兄弟列对齐（x 相同）、列内等距；兄弟行对齐（y 相同）、行内等距；
 *      逻辑阶段列之间用 STAGE_GAP=96、强关联成对列（AP↔无线终端 / 两楼层交换机）用 PAIR_GAP=160。
 *      例外：office 已被用户手工微调（非自动网格），其坐标 / 线缆标签按手工导出逐项锁定。
 *   3. 8U 框式设备保留 catalog 默认（OLT / 4G / 5G 基站卡片高 178）：它们自由摆放时不为
 *      「看起来矮一点」改成 4U —— 而是让坐标按真实高度留出 24 间隙；其余卡片一律 86。
 *   4. 上架设备用与 UI 相同的 rackMountPosition，全部 4U、宽 250、落在机柜内容区里。
 *   5. 每个预置场景的设备数是登记表承诺的内容规模，不能被排版调整改掉。
 */

import { describe, expect, it } from 'vitest';
import { instantiate } from '@toposmith/catalog';
import {
  NODE_H,
  NODE_W,
  RACK_EQUIPMENT_W,
  cardHeightForUnits,
  cardHeightOf,
  cardWidthOf,
  type Device,
  type Scenario,
} from '@toposmith/schema';
import { RACK_W, hitRect, rackMountPosition } from '../../lib/geometry';
import { PRESETS, presetByKey } from '..';

interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

const scenarioOf = (key: string): Scenario => {
  const preset = presetByKey(key);
  if (!preset) throw new Error(`没有预置场景 ${key}`);
  return preset.build();
};

const deviceOf = (scenario: Scenario, id: string): Device => {
  const device = scenario.devices.find((item) => item.id === id);
  if (!device) throw new Error(`场景 ${scenario.id} 里没有设备 ${id}`);
  return device;
};

const rectOf = (device: Device): Rect => hitRect(device);

const overlap = (a: Rect, b: Rect): boolean =>
  a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;

const gapX = (a: Rect, b: Rect): number => Math.max(b.x - (a.x + a.w), a.x - (b.x + b.w));
const gapY = (a: Rect, b: Rect): number => Math.max(b.y - (a.y + a.h), a.y - (b.y + b.h));

/** 同一机柜内：机柜与它的柜内设备、或同柜的两台设备（4U 卡片之间 6 间隙是 U 几何决定的） */
const sameRackCluster = (a: Device, b: Device): boolean => {
  if (a.kind === 'rack' && b.mount?.rackId === a.id) return true;
  if (b.kind === 'rack' && a.mount?.rackId === b.id) return true;
  if (a.mount && b.mount && a.mount.rackId === b.mount.rackId) return true;
  return false;
};

/** 一列兄弟设备：x 对齐、自上而下（按真实高度）等距 */
const expectColumn = (scenario: Scenario, ids: string[], x: number, gap: number): void => {
  const rects = ids.map((id) => ({ id, rect: rectOf(deviceOf(scenario, id)) }));
  for (const { id, rect } of rects) expect(rect.x, `${id} 的列 x`).toBe(x);
  const sorted = [...rects].sort((a, b) => a.rect.y - b.rect.y);
  for (let i = 1; i < sorted.length; i += 1) {
    const upper = sorted[i - 1]!;
    const lower = sorted[i]!;
    expect(
      lower.rect.y - (upper.rect.y + upper.rect.h),
      `${upper.id} → ${lower.id} 的垂直间隙`,
    ).toBe(gap);
  }
};

/** 一行兄弟设备：y 对齐；给了 gap 时还要求自左向右等距 */
const expectRow = (scenario: Scenario, ids: string[], y: number, gap?: number): void => {
  const rects = ids.map((id) => ({ id, rect: rectOf(deviceOf(scenario, id)) }));
  for (const { id, rect } of rects) expect(rect.y, `${id} 的行 y`).toBe(y);
  if (gap === undefined) return;
  const sorted = [...rects].sort((a, b) => a.rect.x - b.rect.x);
  for (let i = 1; i < sorted.length; i += 1) {
    const left = sorted[i - 1]!;
    const right = sorted[i]!;
    expect(right.rect.x - (left.rect.x + left.rect.w), `${left.id} → ${right.id} 的水平间隙`).toBe(gap);
  }
};

const EXPECTED_DEVICES: Record<string, number> = {
  home: 10,
  office: 15,
  datacenter: 12,
  ftth: 10,
  campus: 13,
  idc: 810,
  loop: 17,
  cellular: 16,
  animations: 23,
};

/** 自由摆放的 8U 框式设备：catalog 默认高度保留，不为排版改成 4U */
const TALL_DEVICES: Record<string, string[]> = {
  home: ['dev-olt'],
  office: ['dev-olt'],
  datacenter: ['dev-olt'],
  ftth: ['dev-olt'],
  campus: ['dev-olt'],
  idc: ['dev-olt'],
  loop: ['dev-olt'],
  cellular: ['dev-bs-4g', 'dev-bs-5g-a', 'dev-bs-5g-b'],
  animations: ['dev-cell', 'dev-mimo'],
};

const MOUNTED_PRESETS = ['office', 'datacenter', 'idc'] as const;

const CARD_GAP = 24;
const STAGE_GAP = 96;
const PAIR_GAP = 160;

/** 场景名 → 需要与注册表逐一对应的键 */
const KEYS = PRESETS.map((preset) => preset.key);

beforeEachGuard();
function beforeEachGuard(): void {
  // 用一次断言把登记表与测试表绑定：新增场景忘了补测试会在这里就红
  it('测试表覆盖登记表里的每个预置场景（含期望设备数与 8U 设备清单）', () => {
    expect([...KEYS].sort()).toEqual([...Object.keys(EXPECTED_DEVICES)].sort());
    expect([...KEYS].sort()).toEqual([...Object.keys(TALL_DEVICES)].sort());
  });
}

describe('预置场景设备规模（排版调整不改变内容规模）', () => {
  for (const key of KEYS) {
    it(`${key} 设备数为 ${EXPECTED_DEVICES[key]}，与登记表一致`, () => {
      expect(scenarioOf(key).devices.length).toBe(EXPECTED_DEVICES[key]);
    });
  }
});

describe('真实卡片足迹：无重叠 / 无近碰撞 / 机柜留白', () => {
  for (const key of KEYS) {
    it(`${key}：任意两张卡片/机柜不重叠，且（同柜除外）至少隔 16`, () => {
      const scenario = scenarioOf(key);
      const rows = scenario.devices.map((device) => ({ device, rect: rectOf(device) }));
      const problems: string[] = [];
      for (let i = 0; i < rows.length; i += 1) {
        for (let j = i + 1; j < rows.length; j += 1) {
          const a = rows[i]!;
          const b = rows[j]!;
          if (sameRackCluster(a.device, b.device)) {
            // 同柜设备只允许「机柜包住设备」；柜内两台设备之间仍不许相交
            if (a.device.kind !== 'rack' && b.device.kind !== 'rack' && overlap(a.rect, b.rect)) {
              problems.push(`柜内重叠：${a.device.id} × ${b.device.id}`);
            }
            continue;
          }
          if (overlap(a.rect, b.rect)) {
            problems.push(`重叠：${a.device.id} × ${b.device.id}`);
            continue;
          }
          if (Math.max(gapX(a.rect, b.rect), gapY(a.rect, b.rect)) < 16) {
            problems.push(`近碰撞：${a.device.id} × ${b.device.id}（dx=${gapX(a.rect, b.rect)} dy=${gapY(a.rect, b.rect)}）`);
          }
        }
      }
      expect(problems).toEqual([]);
    });
  }

  it('上架设备都在自己的机柜内容区里；自由设备不压进任何机柜外框', () => {
    for (const key of KEYS) {
      const scenario = scenarioOf(key);
      const racks = scenario.devices.filter((device) => device.kind === 'rack');
      for (const device of scenario.devices) {
        const rect = rectOf(device);
        if (device.mount) {
          const rack = scenario.devices.find((item) => item.id === device.mount!.rackId);
          expect(rack, `${key}/${device.id} 的机柜存在`).toBeDefined();
          const rackBox = rectOf(rack!);
          expect(rect.x, `${key}/${device.id} 在机柜左导轨内`).toBeGreaterThanOrEqual(rackBox.x);
          expect(rect.x + rect.w, `${key}/${device.id} 在机柜右导轨内`).toBeLessThanOrEqual(rackBox.x + rackBox.w);
          expect(rect.y, `${key}/${device.id} 在机柜顶栏下`).toBeGreaterThanOrEqual(rackBox.y);
          expect(rect.y + rect.h, `${key}/${device.id} 在机柜底栏上`).toBeLessThanOrEqual(rackBox.y + rackBox.h);
        } else if (device.kind !== 'rack') {
          for (const rack of racks) {
            expect(overlap(rect, rectOf(rack)), `${key}/${device.id} 不该压住 ${rack.id}`).toBe(false);
          }
        }
      }
    }
  });
});

describe('高度决策：8U 框式设备保留 catalog 默认，其余一律 4U', () => {
  it('catalog 默认未被改动（OLT / 4G / 5G 基站仍是 rackableU=8，标准设备=4U）', () => {
    expect(instantiate('olt', 't-olt', 'OLT', 0, 0).rackUnits).toBe(8);
    expect(instantiate('bs-4g', 't-4g', '4G', 0, 0).rackUnits).toBe(8);
    expect(instantiate('bs-5g', 't-5g', '5G', 0, 0).rackUnits).toBe(8);
    expect(instantiate('server-rack', 't-srv', 'SRV', 0, 0).rackUnits).toBe(4);
    expect(instantiate('switch-24-1g', 't-sw', 'SW', 0, 0).rackUnits).toBe(4);
    expect(cardHeightForUnits(4)).toBe(NODE_H);
    expect(cardHeightForUnits(8)).toBe(178);
  });

  for (const key of KEYS) {
    it(`${key}：高卡清单 = [${TALL_DEVICES[key]!.join(', ')}]，高 178；其余 86`, () => {
      const scenario = scenarioOf(key);
      const tall = scenario.devices.filter((device) => cardHeightOf(device) > NODE_H);
      expect(tall.map((device) => device.id).sort()).toEqual([...TALL_DEVICES[key]!].sort());
      for (const device of scenario.devices) {
        if (TALL_DEVICES[key]!.includes(device.id)) {
          expect(device.rackUnits, `${device.id} 保留 8U`).toBe(8);
          expect(cardHeightOf(device), `${device.id} 卡片高`).toBe(cardHeightForUnits(8));
          expect(device.mount, `${device.id} 是自由摆放的`).toBeUndefined();
        } else {
          expect(cardHeightOf(device), `${device.id} 应为标准 4U 高`).toBe(NODE_H);
        }
      }
    });
  }
});

describe('机柜与上架几何（office / datacenter / idc）', () => {
  it('上架设备位置 = rackMountPosition，全部 4U、面板宽 250', () => {
    for (const key of MOUNTED_PRESETS) {
      const scenario = scenarioOf(key);
      const mounted = scenario.devices.filter((device) => device.mount);
      expect(mounted.length, `${key} 有上架设备`).toBeGreaterThan(0);
      for (const device of mounted) {
        const rack = deviceOf(scenario, device.mount!.rackId);
        expect(device.rackUnits, `${key}/${device.id} 4U`).toBe(4);
        expect(cardWidthOf(device), `${key}/${device.id} 上架宽`).toBe(RACK_EQUIPMENT_W);
        expect(cardWidthOf(device)).toBe(250);
        const expected = rackMountPosition(rack, device.mount!.startU, 4);
        expect({ x: device.x, y: device.y }, `${key}/${device.id} 落位与 UI 一致`).toEqual(expected);
      }
    }
  });

  it('office：12U 机柜（320 高）里 2 台，1U 交换机 + 9U 服务器（中间留 4U）', () => {
    const scenario = scenarioOf('office');
    const rack = deviceOf(scenario, 'dev-rack');
    expect(rack.rack?.heightU).toBe(12);
    const box = rectOf(rack);
    expect({ x: box.x, y: box.y, w: box.w, h: box.h }).toEqual({ x: 472, y: 64, w: RACK_W, h: 320 });
    const starts = scenario.devices
      .filter((device) => device.mount?.rackId === rack.id)
      .map((device) => device.mount!.startU)
      .sort((a, b) => a - b);
    expect(starts).toEqual([1, 9]);
  });

  it('datacenter：42U 机柜（1010 高）里 4 台，交换机 1U + 服务器 5/9/13U，柜外三台让开机柜', () => {
    const scenario = scenarioOf('datacenter');
    const rack = deviceOf(scenario, 'dev-rack');
    expect(rack.rack?.heightU).toBe(42);
    const box = rectOf(rack);
    expect({ x: box.x, y: box.y, w: box.w, h: box.h }).toEqual({ x: 296, y: 48, w: RACK_W, h: 1010 });
    const starts = scenario.devices
      .filter((device) => device.mount?.rackId === rack.id)
      .map((device) => device.mount!.startU)
      .sort((a, b) => a - b);
    expect(starts).toEqual([1, 5, 9, 13]);
    // 柜外三台垂直居中于机柜，且不在机柜里
    expectColumn(scenario, ['dev-nas', 'dev-admin', 'dev-laptop'], 702, CARD_GAP);
  });

  it('idc：机柜网格列距 350（间隙 40）、行距 1098（间隙 88）；三机房同距；汇聚 / 出口列对齐', () => {
    const scenario = scenarioOf('idc');
    const racks = scenario.devices.filter((device) => device.kind === 'rack');
    expect(racks).toHaveLength(72);
    const boxes = racks.map((rack) => rectOf(rack));
    expect(new Set(boxes.map((box) => box.w))).toEqual(new Set([RACK_W]));
    expect(new Set(boxes.map((box) => box.h))).toEqual(new Set([1010]));
    const xs = [...new Set(boxes.map((box) => box.x))].sort((a, b) => a - b);
    const ys = [...new Set(boxes.map((box) => box.y))].sort((a, b) => a - b);
    expect(xs).toHaveLength(12);
    for (let i = 1; i < xs.length; i += 1) expect(xs[i]! - xs[i - 1]!).toBe(350);
    expect(ys).toHaveLength(6);
    for (let i = 1; i < ys.length; i += 1) expect(ys[i]! - ys[i - 1]!).toBe(1098);
    expect(RACK_W + 40).toBe(350);
    expect(1010 + 88).toBe(1098);
    // 每机房 24 柜、每行 12 柜：A1/A13/B1/C24 的位置（room origin = 48 + room*2196）
    const pos = (id: string) => {
      const rect = rectOf(deviceOf(scenario, id));
      return { x: rect.x, y: rect.y };
    };
    expect(pos('dev-rack-A1')).toEqual({ x: 0, y: 48 });
    expect(pos('dev-rack-A13')).toEqual({ x: 0, y: 1146 });
    expect(pos('dev-rack-B1')).toEqual({ x: 0, y: 2244 });
    expect(pos('dev-rack-C24')).toEqual({ x: 3850, y: 5538 });
    // 汇聚列：每机房两台，分别与本机房第 1 / 第 2 行机柜顶对齐（偏移 320）；列 x=-376
    for (const [letter, room] of [['A', 0], ['B', 1], ['C', 2]] as const) {
      const agg1 = rectOf(deviceOf(scenario, `dev-agg-${letter}-1`));
      const agg2 = rectOf(deviceOf(scenario, `dev-agg-${letter}-2`));
      expect(agg1.x, `dev-agg-${letter}-1 列 x`).toBe(-376);
      expect(agg2.x, `dev-agg-${letter}-2 列 x`).toBe(-376);
      expect(agg1.y).toBe(48 + room * 2196 + 320);
      expect(agg2.y).toBe(48 + room * 2196 + 1098 + 320);
    }
    // 出口 / 核心 / 办公列：从 y=48 起，每台 24 间隙（含 OLT 8U 之后的光猫 360）
    expectColumn(
      scenario,
      ['dev-cloud', 'dev-olt', 'dev-ont', 'dev-router', 'dev-core-1', 'dev-core-2', 'dev-office-sw', 'dev-office-pc1', 'dev-office-pc2'],
      -752,
      CARD_GAP,
    );
    expectColumn(scenario, ['dev-office-ap', 'dev-office-lap', 'dev-office-phone'], -576, CARD_GAP);
    // 出口列与汇聚列、汇聚列与机柜区之间都是 224（三段留出线缆 / 机柜门空间）
    const exitCol = rectOf(deviceOf(scenario, 'dev-cloud'));
    const agg = rectOf(deviceOf(scenario, 'dev-agg-A-1'));
    const firstRack = rectOf(deviceOf(scenario, 'dev-rack-A1'));
    expect(agg.x - (exitCol.x + exitCol.w)).toBe(224);
    expect(firstRack.x - (agg.x + agg.w)).toBe(224);
    // 办公室不再压进机柜：手机右边缘在机柜区左侧
    expect(rectOf(deviceOf(scenario, 'dev-office-phone')).x + NODE_W).toBeLessThan(0);
  });
});

describe('兄弟分组对齐与等距（逐场景）', () => {
  it('home：三列；接入列 / 汇聚列 / 终端列等距 24，光猫与交换机同排', () => {
    const scenario = scenarioOf('home');
    expectColumn(scenario, ['dev-cloud', 'dev-olt', 'dev-ont'], 48, CARD_GAP);
    expectColumn(scenario, ['dev-sw', 'dev-ap'], 296, CARD_GAP);
    expectColumn(scenario, ['dev-pc', 'dev-nas', 'dev-srv', 'dev-laptop', 'dev-phone'], 544, CARD_GAP);
    expectRow(scenario, ['dev-cloud', 'dev-pc'], 48);
    expectRow(scenario, ['dev-ont', 'dev-sw'], 360, STAGE_GAP);
    // 列间逻辑阶段间隙 96；OLT 8U 之后的光猫在 360（158+178+24）
    expect(rectOf(deviceOf(scenario, 'dev-olt')).x + NODE_W).toBe(200);
    expect(rectOf(deviceOf(scenario, 'dev-sw')).x - 200).toBe(STAGE_GAP);
    expect(rectOf(deviceOf(scenario, 'dev-pc')).x - (296 + NODE_W)).toBe(STAGE_GAP);
    expect(rectOf(deviceOf(scenario, 'dev-ont')).y).toBe(360);
  });

  it('office（用户手工微调）：设备坐标与线缆标签位置逐项锁定，不再套自动网格', () => {
    const scenario = scenarioOf('office');
    // 手工场景是产品内容：坐标以用户导出为准；这里逐台锁定，防止后续排版重构误改
    const expected: [string, number, number][] = [
      ['dev-cloud', 32, -64],
      ['dev-olt', 32, 126],
      ['dev-ont', 32, 408],
      ['dev-router', 272, 392],
      ['dev-rack', 472, 64],
      ['dev-ap', 912, 63],
      ['dev-pc1', 912, 204],
      ['dev-pc2', 912, 346],
      ['dev-nas', 912, 487],
      ['dev-laptop', 1232, 64],
      ['dev-phone', 1232, 205],
      ['dev-printer', 1232, 347],
      ['dev-camera', 1232, 488],
    ];
    for (const [id, x, y] of expected) {
      expect({ x: deviceOf(scenario, id).x, y: deviceOf(scenario, id).y }, `${id} 的手工坐标`).toEqual({ x, y });
    }
    // 上架设备由机柜 + startU 推导（1U 交换机 / 9U 服务器）
    expect(deviceOf(scenario, 'dev-sw').mount).toEqual({ rackId: 'dev-rack', startU: 1 });
    expect(deviceOf(scenario, 'dev-srv').mount).toEqual({ rackId: 'dev-rack', startU: 9 });
    // 12 条线缆的标签锚点保留用户手工值；未拖动的线缆不写 labelRatio
    const ratios = Object.fromEntries(scenario.cables.map((cable) => [cable.id, cable.labelRatio]));
    expect(ratios).toEqual({
      'cbl-backbone': 0.18665218643851095,
      'cbl-pon': 0.2584183875547953,
      'cbl-ont-rt': undefined,
      'cbl-rt-office': 0.35413939725886684,
      'cbl-rt-guest': 0.45071596123377006,
      'cbl-rt-srv': 0.19494258466294456,
      'cbl-sw-ap': 0.6655493725753572,
      'cbl-sw-nas': 0.6413690396788084,
      'cbl-sw-pc1': 0.6695944470530124,
      'cbl-sw-pc2': 0.673205805267335,
      'cbl-sw-printer': 0.8037552800036417,
      'cbl-sw-camera': 0.8220730209372837,
      'cbl-srv-sfp': 0.2530298222280591,
      'cbl-wifi-laptop': undefined,
      'cbl-wifi-phone': undefined,
    });
  });

  it('datacenter：接入列等距 24（OLT 8U 下推），机柜两侧各 96，柜外三台等距 24', () => {
    const scenario = scenarioOf('datacenter');
    expectColumn(scenario, ['dev-cloud', 'dev-olt', 'dev-ont', 'dev-router'], 48, CARD_GAP);
    expectColumn(scenario, ['dev-nas', 'dev-admin', 'dev-laptop'], 702, CARD_GAP);
    const rack = rectOf(deviceOf(scenario, 'dev-rack'));
    expect(rack.x - (rectOf(deviceOf(scenario, 'dev-router')).x + NODE_W)).toBe(STAGE_GAP);
    expect(702 - (rack.x + rack.w)).toBe(STAGE_GAP);
    expect(rectOf(deviceOf(scenario, 'dev-router')).y).toBe(470);
  });

  it('ftth：接入列等距 24；终端列五台等距 24；A 户手机与光猫/路由器同排、B 户台式机与 B 户光猫同排', () => {
    const scenario = scenarioOf('ftth');
    expectColumn(scenario, ['dev-cloud', 'dev-olt', 'dev-ont-a', 'dev-ont-b'], 48, CARD_GAP);
    expectColumn(scenario, ['dev-pc-a', 'dev-lap-a', 'dev-phone-a', 'dev-pc-b', 'dev-phone-b'], 544, CARD_GAP);
    expectRow(scenario, ['dev-ont-a', 'dev-router-a', 'dev-phone-a'], 360, STAGE_GAP);
    expectRow(scenario, ['dev-ont-b', 'dev-pc-b'], 470);
    expect(rectOf(deviceOf(scenario, 'dev-router-a')).x).toBe(296);
  });

  it('campus：接入行对齐；三台 AP 与终端逐行对应、隔 160；配错 SSID 的平板在最下方', () => {
    const scenario = scenarioOf('campus');
    expectColumn(scenario, ['dev-cloud', 'dev-olt', 'dev-ont'], 48, CARD_GAP);
    expectColumn(scenario, ['dev-sw', 'dev-pc'], 544, CARD_GAP);
    expectColumn(scenario, ['dev-ap-n', 'dev-ap-ac', 'dev-ap-be'], 792, CARD_GAP);
    expectColumn(scenario, ['dev-phone', 'dev-laptop', 'dev-tablet', 'dev-tablet-bad'], 1104, CARD_GAP);
    expectRow(scenario, ['dev-ont', 'dev-router', 'dev-sw', 'dev-ap-n'], 360, STAGE_GAP);
    expectRow(scenario, ['dev-ap-n', 'dev-phone'], 360, PAIR_GAP);
    expectRow(scenario, ['dev-ap-ac', 'dev-laptop'], 470, PAIR_GAP);
    expectRow(scenario, ['dev-ap-be', 'dev-tablet'], 580, PAIR_GAP);
    expectRow(scenario, ['dev-pc', 'dev-laptop'], 470);
    expect(rectOf(deviceOf(scenario, 'dev-tablet-bad')).y).toBe(690);
    // 配错 SSID 的平板仍落在 AP-2 的 30 m 覆盖圈内（无线 600 世界单位）
    const apAc = rectOf(deviceOf(scenario, 'dev-ap-ac'));
    const bad = rectOf(deviceOf(scenario, 'dev-tablet-bad'));
    const dx = apAc.x + apAc.w / 2 - (bad.x + bad.w / 2);
    const dy = apAc.y + apAc.h / 2 - (bad.y + bad.h / 2);
    expect(Math.hypot(dx, dy)).toBeLessThan(30 * 20);
  });

  it('loop：接入链对齐；服务器 + 核心列等距 24；一 / 二楼两列等距 24、两楼层隔 160 与两行对齐', () => {
    const scenario = scenarioOf('loop');
    expectColumn(scenario, ['dev-cloud', 'dev-olt', 'dev-ont'], 48, CARD_GAP);
    expectColumn(scenario, ['dev-srv', 'dev-srv2', 'dev-sw-core'], 544, CARD_GAP);
    expectColumn(scenario, ['dev-sw-a', 'dev-ap1', 'dev-pc1', 'dev-printer', 'dev-laptop'], 792, CARD_GAP);
    expectColumn(scenario, ['dev-sw-b', 'dev-ap2', 'dev-pc2', 'dev-camera', 'dev-phone'], 1104, CARD_GAP);
    expectRow(scenario, ['dev-ont', 'dev-router', 'dev-sw-core', 'dev-sw-a'], 360, STAGE_GAP);
    expectRow(scenario, ['dev-sw-a', 'dev-sw-b'], 360, PAIR_GAP);
    expectRow(scenario, ['dev-ap1', 'dev-ap2'], 470, PAIR_GAP);
    expectRow(scenario, ['dev-pc1', 'dev-pc2'], 580, PAIR_GAP);
    expectRow(scenario, ['dev-printer', 'dev-camera'], 690, PAIR_GAP);
    expectRow(scenario, ['dev-laptop', 'dev-phone'], 800, PAIR_GAP);
  });

  it('cellular：回传行等距 96；基站列（混 8U/4U）等距 24；4G 基站与 5G 扇区内手机同排', () => {
    const scenario = scenarioOf('cellular');
    expectRow(scenario, ['dev-cloud', 'dev-core', 'dev-sw-agg', 'dev-sw-acc'], 48, STAGE_GAP);
    expectColumn(scenario, ['dev-bs-5g-a', 'dev-phone-5g-off', 'dev-bs-5g-b', 'dev-phone-5g-in'], 1040, CARD_GAP);
    expectColumn(scenario, ['dev-phone-4g-a', 'dev-phone-4g-b', 'dev-laptop-wifi'], 720, CARD_GAP);
    expectColumn(scenario, ['dev-phone-5g', 'dev-cpe'], 1600, CARD_GAP);
    expectRow(scenario, ['dev-bs-5g-a', 'dev-phone-5g', 'dev-tablet-out'], 158);
    expectRow(scenario, ['dev-cpe', 'dev-pc'], 268, CARD_GAP);
    expectRow(scenario, ['dev-phone-5g-in', 'dev-bs-4g', 'dev-phone-4g-a'], 672);
    expect(rectOf(deviceOf(scenario, 'dev-bs-4g')).x).toBe(544);
    expect(rectOf(deviceOf(scenario, 'dev-phone-4g-a')).x - (544 + NODE_W)).toBe(CARD_GAP);
  });

  it('animations：3×3 网格（列距 1152 / 行距 960）；单终端统一偏移 (320,160)；MIMO 三台同列等距 24；顶行等距 144', () => {
    const scenario = scenarioOf('animations');
    const providerIds = ['dev-waves', 'dev-ripple', 'dev-beam', 'dev-stream', 'dev-line', 'dev-cell', 'dev-em', 'dev-mimo', 'dev-pulse'];
    const expectedX = [304, 1456, 2608];
    const expectedY = [800, 1760, 2720];
    providerIds.forEach((id, index) => {
      const rect = rectOf(deviceOf(scenario, id));
      expect({ x: rect.x, y: rect.y }, `${id} 的九宫格位置`).toEqual({
        x: expectedX[index % 3]!,
        y: expectedY[Math.floor(index / 3)]!,
      });
    });
    for (const animation of ['waves', 'ripple', 'beam', 'stream', 'line', 'cell', 'em', 'pulse']) {
      const provider = rectOf(deviceOf(scenario, `dev-${animation}`));
      const peer = rectOf(deviceOf(scenario, `dev-${animation}-peer`));
      expect(peer.x - provider.x, `${animation} 终端 x 偏移`).toBe(320);
      expect(peer.y - provider.y, `${animation} 终端 y 偏移`).toBe(160);
    }
    expectColumn(scenario, ['dev-mimo-peer-1', 'dev-mimo-peer-2', 'dev-mimo-peer-3'], 1856, CARD_GAP);
    for (const id of ['dev-mimo-peer-1', 'dev-mimo-peer-2', 'dev-mimo-peer-3']) {
      expect(rectOf(deviceOf(scenario, id)).x - rectOf(deviceOf(scenario, 'dev-mimo')).x).toBe(400);
    }
    expectRow(scenario, ['dev-ont', 'dev-sw'], 48, 144);
    expect(rectOf(deviceOf(scenario, 'dev-cloud')).x + NODE_W + 144).toBe(1456);
    expect(rectOf(deviceOf(scenario, 'dev-sw')).x).toBe(1752);
  });
});
