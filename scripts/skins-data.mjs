/**
 * 12 套 Skin 的基础色值（6 种设计语言 × 浅/深）。
 *
 * 这里只放"角色色"（surface / ink 阶梯、状态色、画布基色），
 * build-skins.mjs 负责推导完整的 43 个 Tailwind 色阶与 Canvas token。
 * 设计来源：2026-12-23 的六种设计语言 mockup（A1/A2/B1/B2/B4/C1），
 * 只作为视觉方向；正式 UI 仍沿用既有的字阶与几何。
 */

/** 一个 mode 的角色色。 */
export const SKINS = [
  {
    id: 'a1-survey',
    label: 'A1 测绘图',
    radius: { base: '0px', sm: '0px', md: '0px', lg: '0px', xl: '0px' },
    shadow: { float: 'none', toast: 'none', overlay: 'none' },
    fontSans:
      "'Helvetica Neue', Helvetica, Arial, 'PingFang SC', 'Hiragino Sans GB', 'Microsoft YaHei', 'Noto Sans SC', ui-sans-serif, system-ui, sans-serif",
    modes: {
      light: {
        bg: '#F1EADB', panel: '#F7F2E5', raised: '#E3DBC8', line: '#B8AE99',
        lineStrong: '#7C7464', inkStrong: '#152536', ink: '#24384B',
        inkSoft: '#3A4F62', inkMuted: '#4F6070', inkFaint: '#5F5A4C',
        accent: '#2F5D8A', warning: '#A8762A', danger: '#B33A25', success: '#3E6B45',
        canvas: { bg: '#F1EADB', cardBg: '#FFFDF6', cardBorder: '#D8D0BE', text: '#1C2B3A', selection: '#C2452D' },
      },
      dark: {
        bg: '#17324F', panel: '#122A43', raised: '#1D3B5A', line: '#3D5C7C',
        lineStrong: '#6E8CA8', inkStrong: '#F2EEE2', ink: '#E9E3D4',
        inkSoft: '#C3D2DF', inkMuted: '#A5B8CA', inkFaint: '#91A6B9',
        accent: '#5D93C0', warning: '#D3A24A', danger: '#E9876B', success: '#7FB78F',
        canvas: { bg: '#17324F', cardBg: '#1D3D5E', cardBorder: '#35577A', text: '#EDE8DA', selection: '#E9876B' },
      },
    },
  },
  {
    id: 'c1-workbench',
    label: 'C1 工位',
    radius: { base: '3px', sm: '2px', md: '4px', lg: '6px', xl: '8px' },
    shadow: {
      float: '0 2px 6px rgba(9, 11, 14, 0.18)',
      toast: '0 8px 20px rgba(9, 11, 14, 0.24)',
      overlay: '0 16px 40px rgba(9, 11, 14, 0.36)',
    },
    fontSans:
      "'Inter', 'SF Pro Text', 'Segoe UI', 'PingFang SC', 'Hiragino Sans GB', 'Microsoft YaHei', 'Noto Sans SC', ui-sans-serif, system-ui, sans-serif",
    modes: {
      light: {
        bg: '#EAEDF0', panel: '#F7F7F4', raised: '#DDE2E7', line: '#C2C8CF',
        lineStrong: '#818A95', inkStrong: '#14161A', ink: '#1E2228',
        inkSoft: '#3A4048', inkMuted: '#4F5761', inkFaint: '#5E6670',
        accent: '#2B4CFF', warning: '#C2410C', danger: '#D92D20', success: '#16794A',
        canvas: { bg: '#EAEDF0', cardBg: '#FFFFFF', cardBorder: '#C7CCD2', text: '#17191D', selection: '#2B4CFF' },
      },
      dark: {
        bg: '#181A1E', panel: '#1F2227', raised: '#2A2D33', line: '#3A3F47',
        lineStrong: '#6A737E', inkStrong: '#F3F5F8', ink: '#E6E9EE',
        inkSoft: '#B9C0C9', inkMuted: '#98A1AC', inkFaint: '#8A939E',
        accent: '#5B78FF', warning: '#F59E0B', danger: '#F87171', success: '#34D399',
        canvas: { bg: '#181A1E', cardBg: '#24272C', cardBorder: '#343A42', text: '#EDEFF2', selection: '#5B78FF' },
      },
    },
  },
  {
    id: 'b2-rackface',
    label: 'B2 机架面牌',
    radius: { base: '2px', sm: '2px', md: '3px', lg: '4px', xl: '6px' },
    shadow: {
      float: '0 1px 0 rgba(0, 0, 0, 0.28)',
      toast: '0 4px 0 rgba(0, 0, 0, 0.26)',
      overlay: '0 6px 0 rgba(0, 0, 0, 0.34)',
    },
    fontSans:
      "'Helvetica Neue', Helvetica, Arial, 'PingFang SC', 'Hiragino Sans GB', 'Microsoft YaHei', 'Noto Sans SC', ui-sans-serif, system-ui, sans-serif",
    modes: {
      light: {
        bg: '#D9D7CF', panel: '#E7E5DE', raised: '#CFCCC2', line: '#A9A69D',
        lineStrong: '#79766E', inkStrong: '#14171A', ink: '#1D2124',
        inkSoft: '#3A3F43', inkMuted: '#4F555A', inkFaint: '#5C6268',
        accent: '#E8551D', warning: '#B45309', danger: '#B3261E', success: '#2F7D4F',
        canvas: { bg: '#BFBDB4', cardBg: '#1A1D20', cardBorder: '#2F3236', text: '#F2F1EC', selection: '#E8551D' },
      },
      dark: {
        bg: '#232629', panel: '#2E3134', raised: '#3B3E41', line: '#4A4D50',
        lineStrong: '#7D8185', inkStrong: '#F6F4EE', ink: '#EBE7DE',
        inkSoft: '#C4C1B9', inkMuted: '#A6A39B', inkFaint: '#96938B',
        accent: '#FF6A2B', warning: '#F0A23A', danger: '#FF6B6B', success: '#5FBF8A',
        canvas: { bg: '#232629', cardBg: '#1A1D20', cardBorder: '#34373A', text: '#F2F1EC', selection: '#FF6A2B' },
      },
    },
  },
  {
    id: 'b4-blueprint',
    label: 'B4 蓝图工作台',
    radius: { base: '0px', sm: '0px', md: '0px', lg: '0px', xl: '0px' },
    shadow: { float: 'none', toast: 'none', overlay: 'none' },
    fontSans:
      "'Helvetica Neue', Helvetica, Arial, 'PingFang SC', 'Hiragino Sans GB', 'Microsoft YaHei', 'Noto Sans SC', ui-sans-serif, system-ui, sans-serif",
    modes: {
      light: {
        bg: '#F4EFE2', panel: '#ECE9DF', raised: '#E2DDD0', line: '#C4BCA7',
        lineStrong: '#8A826F', inkStrong: '#0F3354', ink: '#123A5E',
        inkSoft: '#33566F', inkMuted: '#4B657A', inkFaint: '#5C7183',
        accent: '#1D6F9C', warning: '#A8762A', danger: '#C4402B', success: '#3E6B45',
        canvas: { bg: '#F4EFE2', cardBg: '#FBF8EF', cardBorder: '#8EA6B8', text: '#123A5E', selection: '#C4402B' },
      },
      dark: {
        bg: '#0F2F4A', panel: '#0B2740', raised: '#173E5C', line: '#34536E',
        lineStrong: '#6285A1', inkStrong: '#F7F3E7', ink: '#EDE8DA',
        inkSoft: '#C3D6E3', inkMuted: '#A5BFD1', inkFaint: '#90AFC4',
        accent: '#5C9DB8', warning: '#D9A83A', danger: '#EF7259', success: '#74C493',
        canvas: { bg: '#0F2F4A', cardBg: '#173E5C', cardBorder: '#34536E', text: '#EDE8DA', selection: '#EF7259' },
      },
    },
  },
  {
    id: 'a2-swiss',
    label: 'A2 瑞士网格',
    radius: { base: '0px', sm: '0px', md: '0px', lg: '0px', xl: '0px' },
    shadow: {
      float: '2px 2px 0 rgba(17, 17, 16, 0.35)',
      toast: '3px 3px 0 rgba(17, 17, 16, 0.38)',
      overlay: '4px 4px 0 rgba(17, 17, 16, 0.35)',
    },
    fontSans:
      "'Helvetica Neue', Helvetica, Arial, 'PingFang SC', 'Hiragino Sans GB', 'Microsoft YaHei', 'Noto Sans SC', ui-sans-serif, system-ui, sans-serif",
    modes: {
      light: {
        bg: '#F7F6F1', panel: '#EFEEE9', raised: '#DFDED8', line: '#C7C6C0',
        lineStrong: '#8E8C86', inkStrong: '#0B0B0A', ink: '#111110',
        inkSoft: '#33322E', inkMuted: '#4A4945', inkFaint: '#5A5955',
        accent: '#E2231A', warning: '#C9A200', danger: '#E2231A', success: '#1F7A3D',
        canvas: { bg: '#F7F6F1', cardBg: '#FFFFFF', cardBorder: '#C9C8C2', text: '#111110', selection: '#E2231A' },
      },
      dark: {
        bg: '#111110', panel: '#161614', raised: '#232320', line: '#35342F',
        lineStrong: '#6E6C64', inkStrong: '#F7F6F1', ink: '#EDECE6',
        inkSoft: '#B9B7B0', inkMuted: '#9A9892', inkFaint: '#8C8A84',
        accent: '#FF4A3D', warning: '#F5C400', danger: '#FF4A3D', success: '#4FBE84',
        canvas: { bg: '#111110', cardBg: '#1C1C1A', cardBorder: '#2D2C28', text: '#F7F6F1', selection: '#FF4A3D' },
      },
    },
  },
  {
    id: 'b1-oscilloscope',
    label: 'B1 示波器台',
    radius: { base: '2px', sm: '2px', md: '3px', lg: '4px', xl: '6px' },
    shadow: {
      float: '0 2px 6px rgba(0, 0, 0, 0.28)',
      toast: '0 8px 20px rgba(0, 0, 0, 0.32)',
      overlay: '0 16px 40px rgba(0, 0, 0, 0.42)',
    },
    fontSans:
      "'DIN Alternate', 'Bahnschrift', 'Helvetica Neue', 'PingFang SC', 'Hiragino Sans GB', 'Microsoft YaHei', 'Noto Sans SC', ui-sans-serif, system-ui, sans-serif",
    modes: {
      light: {
        bg: '#E9EFE6', panel: '#DDE4DC', raised: '#CFD8CE', line: '#B4BFB5',
        lineStrong: '#74837A', inkStrong: '#0F1E16', ink: '#18281F',
        inkSoft: '#33463B', inkMuted: '#4D5F53', inkFaint: '#5B6C60',
        accent: '#1A7A4C', warning: '#A86400', danger: '#B3261E', success: '#1A7A4C',
        canvas: { bg: '#E9EFE6', cardBg: '#F7FAF4', cardBorder: '#B7C2B8', text: '#16251C', selection: '#A86400' },
      },
      dark: {
        bg: '#0B120E', panel: '#0F1712', raised: '#18231C', line: '#26382D',
        lineStrong: '#56705F', inkStrong: '#E8FBF0', ink: '#D7F5E4',
        inkSoft: '#A8D8BD', inkMuted: '#83B09A', inkFaint: '#7AA490',
        accent: '#4FBF8A', warning: '#E9AA39', danger: '#FF6B6B', success: '#5FE0A0',
        canvas: { bg: '#0B120E', cardBg: '#131F18', cardBorder: '#26382D', text: '#D7F5E4', selection: '#E9AA39' },
      },
    },
  },
];

/** 设备类型色（11 种）：语义固定，不随皮肤换色相。 */
export const DEVICE_COLORS = {
  ont: '#0284C7',
  router: '#16A34A',
  switch: '#9333EA',
  computer: '#D97706',
  mobile: '#E11D48',
  embedded: '#0D9488',
  ap: '#4F46E5',
  'base-station': '#A855F7',
  olt: '#0891B2',
  cloud: '#475569',
  rack: '#334155',
};

export const MONO_FONT =
  "ui-monospace, 'SFMono-Regular', 'JetBrains Mono', Menlo, Consolas, 'Liberation Mono', monospace";
