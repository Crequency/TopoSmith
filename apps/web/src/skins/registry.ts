/**
 * Skin 注册表（纯元数据，不携带色值表 —— 12 套 token 全在 skins.css 里，避免进 JS 预算）。
 *
 * 默认外观：A1 测绘图 + 跟随系统（见 lib/appearance.ts）。
 * 这里的 preview 色值只用于“外观”弹窗里的迷你示意图，不是运行时 token。
 */

export const SKIN_IDS = [
  'a1-survey',
  'c1-workbench',
  'b2-rackface',
  'b4-blueprint',
  'a2-swiss',
  'b1-oscilloscope',
] as const;

export type SkinId = (typeof SKIN_IDS)[number];

export type AppearanceMode = 'auto' | 'light' | 'dark';
export type ResolvedMode = 'light' | 'dark';

export interface Appearance {
  skin: SkinId;
  mode: AppearanceMode;
}

export const DEFAULT_SKIN: SkinId = 'a1-survey';
export const DEFAULT_APPEARANCE: Appearance = { skin: DEFAULT_SKIN, mode: 'auto' };

export interface SkinPreview {
  /** 画布底 */
  bg: string;
  /** 侧栏 / 顶栏 */
  panel: string;
  /** 设备卡片 */
  card: string;
  /** 卡片主文字 */
  ink: string;
  /** 主强调 / 链路 */
  accent: string;
  /** 弱线 / 网格 */
  line: string;
  /** 警示 / 选中 */
  alert: string;
}

export interface SkinMeta {
  id: SkinId;
  label: string;
  labelEn: string;
  blurb: string;
  tag: '主推' | '备选';
  /** 卡片上的 4 个代表色 */
  swatches: [string, string, string, string];
  preview: { light: SkinPreview; dark: SkinPreview };
}

export const SKINS: SkinMeta[] = [
  {
    id: 'a1-survey',
    label: 'A1 测绘图',
    labelEn: 'SURVEY DRAFT',
    blurb: '纸面 · 墨线 · 测绘蓝 · 朱批',
    tag: '主推',
    swatches: ['#F4EFE2', '#1C2B3A', '#2F5D8A', '#C2452D'],
    preview: {
      light: { bg: '#F1EADB', panel: '#F7F2E5', card: '#FFFDF6', ink: '#1C2B3A', accent: '#2F5D8A', line: '#B9AE97', alert: '#C2452D' },
      dark: { bg: '#17324F', panel: '#122A43', card: '#1F4166', ink: '#EDE8DA', accent: '#8FB4D6', line: '#3D5C7C', alert: '#E9876B' },
    },
  },
  {
    id: 'c1-workbench',
    label: 'C1 工位',
    labelEn: 'WORKBENCH',
    blurb: '铝壳 · 石墨画布 · 状态色',
    tag: '主推',
    swatches: ['#181A1E', '#24272C', '#EDEFF2', '#4F6EFF'],
    preview: {
      light: { bg: '#EAEDF0', panel: '#F7F7F4', card: '#FFFFFF', ink: '#17191D', accent: '#2B4CFF', line: '#C7CCD2', alert: '#C2410C' },
      dark: { bg: '#181A1E', panel: '#1F2227', card: '#24272C', ink: '#EDEFF2', accent: '#4F6EFF', line: '#343A42', alert: '#F87171' },
    },
  },
  {
    id: 'b2-rackface',
    label: 'B2 机架面牌',
    labelEn: 'RACK FACE',
    blurb: '垫板 · 黑面牌 · 橙位号 · 白胶带',
    tag: '主推',
    swatches: ['#BFBDB4', '#1A1D20', '#E8551D', '#F4F2EA'],
    preview: {
      light: { bg: '#BFBDB4', panel: '#E4E2DB', card: '#1A1D20', ink: '#F2F1EC', accent: '#E8551D', line: '#8E8C85', alert: '#B3261E' },
      dark: { bg: '#232629', panel: '#34373A', card: '#1A1D20', ink: '#F2F1EC', accent: '#E8551D', line: '#4A4D50', alert: '#FF6B6B' },
    },
  },
  {
    id: 'b4-blueprint',
    label: 'B4 蓝图工作台',
    labelEn: 'BLUEPRINT',
    blurb: '蓝晒图纸 · 校核章 · 线型编码',
    tag: '备选',
    swatches: ['#F4EFE2', '#123A5E', '#C4402B', '#3E6B45'],
    preview: {
      light: { bg: '#F4EFE2', panel: '#ECE9DF', card: '#FBF8EF', ink: '#123A5E', accent: '#1D6F9C', line: '#C4BCA7', alert: '#C4402B' },
      dark: { bg: '#0F2F4A', panel: '#0B2740', card: '#173E5C', ink: '#EDE8DA', accent: '#8FC3D6', line: '#34536E', alert: '#EF7259' },
    },
  },
  {
    id: 'a2-swiss',
    label: 'A2 瑞士网格',
    labelEn: 'SWISS GRID',
    blurb: '黑白红黄 · 零圆角 · 硬偏移',
    tag: '备选',
    swatches: ['#FFFFFF', '#111110', '#E2231A', '#F5C400'],
    preview: {
      light: { bg: '#F7F6F1', panel: '#EFEEE9', card: '#FFFFFF', ink: '#111110', accent: '#E2231A', line: '#C9C8C2', alert: '#F5C400' },
      dark: { bg: '#111110', panel: '#161614', card: '#1C1C1A', ink: '#F7F6F1', accent: '#E2231A', line: '#2D2C28', alert: '#F5C400' },
    },
  },
  {
    id: 'b1-oscilloscope',
    label: 'B1 示波器台',
    labelEn: 'OSCILLOSCOPE',
    blurb: '磷光 CRT · CH 通道 · 刻度',
    tag: '备选',
    swatches: ['#0B120E', '#9FE8B0', '#E9AA39', '#8B93A0'],
    preview: {
      light: { bg: '#E9EFE6', panel: '#DDE4DC', card: '#F7FAF4', ink: '#16251C', accent: '#1A7A4C', line: '#B7C2B8', alert: '#B36B00' },
      dark: { bg: '#0B120E', panel: '#0F1712', card: '#131F18', ink: '#D7F5E4', accent: '#9FE8B0', line: '#26382D', alert: '#E9AA39' },
    },
  },
];

export function skinMetaOf(id: SkinId): SkinMeta {
  return SKINS.find((skin) => skin.id === id) ?? SKINS[0]!;
}

export function isSkinId(value: unknown): value is SkinId {
  return typeof value === 'string' && (SKIN_IDS as readonly string[]).includes(value);
}

export function isAppearanceMode(value: unknown): value is AppearanceMode {
  return value === 'auto' || value === 'light' || value === 'dark';
}
