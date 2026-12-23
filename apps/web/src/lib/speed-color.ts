/**
 * 链路速率 → 颜色（FR-34）
 *
 * 编码规则（用户指定）：**带宽越高越绿，越低越红**，锚点为
 * 「1 Gbps = 红」「10 Gbps = 绿」，色相在这两者之间**按对数刻度均匀分配**
 * （速率感知是倍率关系而非线性关系：1G→2.5G 的差异应当与 4G→10G 一样明显）。
 *
 * 超出 1G–10G 范围时用**亮度**继续区分，避免所有低速链路挤在同一个红色上：
 *   100M 比 1G 更暗更红；25G/100G 比 10G 更亮更绿。
 *
 * 本模块是纯函数，供连线标签（文字色 + 边框色）、连线本体与端口图元共用。
 *
 * 明暗模式（Skin 的 light/dark，与皮肤色相解耦）：
 *   · dark（默认）= 迁移前的数值，默认暗色观感不变（L60 / S68，范围外 L42–74）；
 *   · light = 更暗、更饱和的同一组色相，保证在浅色画布/标签底上可读：
 *     L25 / S85（慢速 L→16 / S88，快速 L→33 / S82；L≈25/S85 对白底 1G 11.6:1、
 *     2.5G 5.0:1、10G 5.7:1），对应 TECH-IMPLEMENTATION.md §4.3.4 的建议。
 *   色相锚点（1G=0° 红、10G=145° 绿）、对数刻度与"慢更暗 / 快更亮"的相对关系不变。
 */

import type { ResolvedMode } from '../skins/registry';

/** 色相锚点：1 Gbps */
const ANCHOR_LOW_MBPS = 1000;
/** 色相锚点：10 Gbps（一个十倍频程 = 整段红→绿） */
const ANCHOR_HIGH_MBPS = 10000;
const HUE_SPAN = 145; // 0 = 红，145 = 绿

export interface SpeedColor {
  /** 可直接用于 canvas / CSS 的颜色 */
  css: string;
  hue: number;
  lightness: number;
  saturation: number;
  /** 归一化位置：0 = 1G（红），1 = 10G（绿），负值更慢、>1 更快 */
  position: number;
  /** 生成这组 L/S 的明暗模式 */
  mode: ResolvedMode;
}

/**
 * 每个模式的 L/S 取值。只有亮度与饱和度随明暗模式变，色相与位置完全一致。
 *
 * dark  : 迁移前的原始数值（不改动，默认观感零回归）。
 * light : L25/S85 基准；慢速更暗（L−6/档，下限 16，S88），快速更亮（L+4/档，上限 33，S82）。
 */
interface SpeedTone {
  baseLightness: number;
  baseSaturation: number;
  slowLightnessStep: number;
  slowLightnessMin: number;
  slowSaturation: number;
  fastLightnessStep: number;
  fastLightnessMax: number;
  fastSaturation: number;
}

const SPEED_TONES: Record<ResolvedMode, SpeedTone> = {
  dark: {
    baseLightness: 60,
    baseSaturation: 68,
    slowLightnessStep: 18,
    slowLightnessMin: 42,
    slowSaturation: 72,
    fastLightnessStep: 7,
    fastLightnessMax: 74,
    fastSaturation: 66,
  },
  light: {
    baseLightness: 25,
    baseSaturation: 85,
    slowLightnessStep: 6,
    slowLightnessMin: 16,
    slowSaturation: 88,
    fastLightnessStep: 4,
    fastLightnessMax: 33,
    fastSaturation: 82,
  },
};

/** 默认模式：dark（与迁移前完全一致；测试与旧调用方无需传参） */
export const DEFAULT_SPEED_MODE: ResolvedMode = 'dark';

export function speedColorOf(
  speedMbps: number,
  mode: ResolvedMode = DEFAULT_SPEED_MODE,
): SpeedColor {
  const mbps = Math.max(1, speedMbps);
  // 对数刻度上的位置：1G → 0，10G → 1
  const position =
    Math.log10(mbps / ANCHOR_LOW_MBPS) / Math.log10(ANCHOR_HIGH_MBPS / ANCHOR_LOW_MBPS);

  const clamped = Math.min(1, Math.max(0, position));
  const hue = clamped * HUE_SPAN;

  // 范围之外靠亮度拉出层次（低速更暗，高速更亮）——方向在两种模式下一致，数值按模式取
  const tone = SPEED_TONES[mode];
  let lightness: number;
  let saturation: number;
  if (position < 0) {
    lightness = Math.max(tone.slowLightnessMin, tone.baseLightness + position * tone.slowLightnessStep);
    saturation = tone.slowSaturation;
  } else if (position > 1) {
    lightness = Math.min(tone.fastLightnessMax, tone.baseLightness + (position - 1) * tone.fastLightnessStep);
    saturation = tone.fastSaturation;
  } else {
    lightness = tone.baseLightness;
    saturation = tone.baseSaturation;
  }

  return {
    css: `hsl(${hue.toFixed(0)} ${saturation}% ${lightness.toFixed(0)}%)`,
    hue,
    lightness,
    saturation,
    position,
    mode,
  };
}

/** 实色（标签文字/边框、端口描边）；`mode` 缺省 = dark */
export function speedColor(speedMbps: number, mode: ResolvedMode = DEFAULT_SPEED_MODE): string {
  return speedColorOf(speedMbps, mode).css;
}

/** 半透明版本，用于连线本体（标签用实色，线体用弱化色）；`mode` 缺省 = dark */
export function speedColorAlpha(
  speedMbps: number,
  alpha: number,
  mode: ResolvedMode = DEFAULT_SPEED_MODE,
): string {
  const { hue, saturation, lightness } = speedColorOf(speedMbps, mode);
  return `hsl(${hue.toFixed(0)} ${saturation}% ${lightness}% / ${alpha})`;
}

/** 图例刻度：覆盖项目支持的主要速率档位 */
export const SPEED_LEGEND_STOPS = [100, 1000, 2500, 10000, 100000] as const;

export function legendLabel(mbps: number): string {
  if (mbps >= 1000) {
    const g = mbps / 1000;
    return `${Number.isInteger(g) ? g : g.toFixed(1)}G`;
  }
  return `${mbps}M`;
}
