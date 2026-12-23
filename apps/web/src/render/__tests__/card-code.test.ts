/**
 * A2 设备卡短码（S-01…）单测
 *
 * 短码是反白标题条里的纯装饰：序号来自 world.ordered（1-based），每帧建一次表；
 * 其它皮肤不显示；长名称截断后不能压到短码上。
 */

import { beforeAll, describe, expect, it, vi } from 'vitest';
import { instantiate } from '@toposmith/catalog';
import { SCHEMA_VERSION, type Device, type Scenario } from '@toposmith/schema';
import { buildWorld, type World } from '@toposmith/anvil';
import { cardWidthOf } from '../../lib/geometry';
import { drawScene, formatCardCode } from '../draw';
import { DEFAULT_PALETTE, SKIN_MOTIFS, type CanvasPalette } from '../palette';

/** Node 没有 Path2D：图标描边只需要它存在，方法都是空操作 */
class Path2DStub {
  addPath(): void {}
  moveTo(): void {}
  lineTo(): void {}
  arc(): void {}
  ellipse(): void {}
  rect(): void {}
  arcTo(): void {}
  closePath(): void {}
}

beforeAll(() => {
  vi.stubGlobal('Path2D', Path2DStub);
});

interface TextCall {
  text: string;
  x: number;
  y: number;
  font: string;
  fillStyle: string;
  textAlign: string;
  textBaseline: string;
}

/** 只录音 fillText 的假 2D 上下文；save/restore 维护字体 / 颜色 / 对齐等状态 */
function makeFakeCtx(): { ctx: CanvasRenderingContext2D; calls: TextCall[] } {
  const calls: TextCall[] = [];
  const state: Record<string, unknown> = {};
  const stack: Record<string, unknown>[] = [];
  const measure = (text: string): number => {
    const match = /(\d+(?:\.\d+)?)px/.exec(String(state.font ?? ''));
    const size = match ? Number(match[1]) : 12;
    return text.length * size * 0.6;
  };
  const ctx = new Proxy({} as Record<string, unknown>, {
    get(_target, prop) {
      if (prop === 'measureText') return (text: string) => ({ width: measure(text) });
      if (prop === 'fillText') return (text: string, x: number, y: number) => {
        calls.push({
          text,
          x,
          y,
          font: String(state.font ?? ''),
          fillStyle: String(state.fillStyle ?? ''),
          textAlign: String(state.textAlign ?? 'start'),
          textBaseline: String(state.textBaseline ?? 'alphabetic'),
        });
      };
      if (prop === 'save') return () => { stack.push({ ...state }); };
      if (prop === 'restore') return () => { Object.assign(state, stack.pop() ?? {}); };
      return () => undefined;
    },
    set(_target, prop, value) {
      state[String(prop)] = value;
      return true;
    },
  });
  return { ctx: ctx as unknown as CanvasRenderingContext2D, calls };
}

function fixture(devices: Device[]): World {
  const scenario: Scenario = {
    schemaVersion: SCHEMA_VERSION,
    id: 'card-code-fixture',
    name: 'card code fixture',
    devices,
    cables: [],
    updatedAt: '2026-12-23T00:00:00.000Z',
  };
  return buildWorld(scenario);
}

function render(world: World, palette: CanvasPalette): TextCall[] {
  const { ctx, calls } = makeFakeCtx();
  drawScene(ctx, {
    world,
    camera: { x: 0, y: 0, k: 1 },
    width: 1600,
    height: 1000,
    selection: { devices: [], cables: [] },
    linkMode: false,
    linkDraft: null,
    hoverPort: null,
    hoverRackId: null,
    hoverDeviceId: null,
    activeLabelId: null,
    cursor: null,
    marquee: null,
    guides: { vertical: [], horizontal: [] },
    pathDeviceIds: [],
    pathLinkIds: [],
    pathStepByDevice: new Map(),
    flow: null,
    palette,
  });
  return calls;
}

const A2_PALETTE: CanvasPalette = { ...DEFAULT_PALETTE, motifs: SKIN_MOTIFS['a2-swiss'] };
const CODE_RE = /^S-\d+$/;

function measureCall(call: Pick<TextCall, 'font' | 'text'>): number {
  const match = /(\d+(?:\.\d+)?)px/.exec(call.font);
  const size = match ? Number(match[1]) : 12;
  return call.text.length * size * 0.6;
}

describe('formatCardCode', () => {
  it('S-01 起编，两位补零；≥100 自然扩位', () => {
    expect(formatCardCode(1)).toBe('S-01');
    expect(formatCardCode(9)).toBe('S-09');
    expect(formatCardCode(12)).toBe('S-12');
    expect(formatCardCode(99)).toBe('S-99');
    expect(formatCardCode(100)).toBe('S-100');
    expect(formatCardCode(810)).toBe('S-810');
  });
});

describe('A2 设备卡短码', () => {
  // 故意乱序传入：编号必须跟 world.ordered（按 id 字典序）一致，而不是传入顺序
  const a = instantiate('cloud', 'dev-a', '云出口', 100, 120);
  const b = instantiate('router', 'dev-b', '核心路由', 420, 120);
  const c = instantiate('switch-8-1g', 'dev-c', '接入交换', 740, 120);
  const world = fixture([c, a, b]);

  it('A2 在反白标题条右侧画出 S-01…，用标题条文字色与等宽字体', () => {
    const calls = render(world, A2_PALETTE);
    const codes = calls.filter((call) => CODE_RE.test(call.text));
    expect(codes.map((call) => call.text)).toEqual(['S-01', 'S-02', 'S-03']);

    const ink = SKIN_MOTIFS['a2-swiss'].cardTitleInk;
    for (const [index, device] of world.ordered.entries()) {
      const call = codes[index] as TextCall;
      expect(call.fillStyle).toBe(ink);
      expect(call.textAlign).toBe('right');
      expect(call.textBaseline).toBe('middle');
      expect(call.font).toContain(A2_PALETTE.fontMono);
      // 右对齐点 = 卡片右缘内缩 12；y = 24 世界单位高的标题条中线
      expect(call.x).toBeCloseTo(device.x + cardWidthOf(device) - 12, 6);
      expect(call.y).toBeCloseTo(device.y + 12, 6);
      // 短码整体落在标题条内
      const left = call.x - measureCall(call);
      expect(left).toBeGreaterThan(device.x);
      expect(call.y - 5).toBeGreaterThanOrEqual(device.y);
      expect(call.y + 5).toBeLessThanOrEqual(device.y + 24);
    }
  });

  it('长名称截断成 …，且不压到短码上', () => {
    const longName = '超长设备名称'.repeat(12);
    const long = instantiate('switch-8-1g', 'dev-long', longName, 100, 120);
    const calls = render(fixture([long]), A2_PALETTE);
    const codeCall = calls.find((call) => CODE_RE.test(call.text));
    const nameCall = calls.find((call) => call.text.startsWith('超长'));
    expect(codeCall?.text).toBe('S-01');
    expect(nameCall).toBeTruthy();
    expect(nameCall?.text).not.toBe(longName);
    expect(nameCall?.text.endsWith('…')).toBe(true);
    const nameRight = (nameCall as TextCall).x + measureCall(nameCall as TextCall);
    const codeLeft = (codeCall as TextCall).x - measureCall(codeCall as TextCall);
    // 名称与短码之间至少保留 6 世界单位的间隔
    expect(nameRight).toBeLessThanOrEqual(codeLeft - 6 + 1e-6);
  });

  it('其它皮肤（cardCode=none）不画短码；反白卡头但 cardCode=none 也不画（数据驱动）', () => {
    for (const skin of ['a1-survey', 'c1-workbench', 'b2-rackface', 'b4-blueprint', 'b1-oscilloscope'] as const) {
      const calls = render(world, { ...DEFAULT_PALETTE, motifs: SKIN_MOTIFS[skin] });
      expect(calls.filter((call) => CODE_RE.test(call.text))).toEqual([]);
    }
    const inverseNoCode: CanvasPalette = {
      ...DEFAULT_PALETTE,
      motifs: { ...SKIN_MOTIFS['a2-swiss'], cardCode: 'none' },
    };
    expect(render(world, inverseNoCode).filter((call) => CODE_RE.test(call.text))).toEqual([]);
  });
});
