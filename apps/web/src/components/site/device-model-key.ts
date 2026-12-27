/**
 * 设备类型 → 程序化 3D 模型 key（纯函数，不依赖 three / DOM）。
 *
 * 模型 key 是建模侧的稳定契约：3D 画布按 key 选择 `buildDeviceModel` 的构建器，
 * 标签 / 测试 / 文档按 key 做映射。设备种类（DeviceKind）只有 11 种，
 * 但 3D 外观要能区分光猫、台式机、手机、打印机等具体形态，所以这里把
 * `kind + subtype` 折叠成 19 个模型 key；无法识别时回落到 `generic`。
 *
 * 预置场景覆盖由 `__tests__/device-models.test.ts` 钉住：全部 PRESETS 设备都必须
 * 落到非 generic 的具体模型，避免新增设备类型后静默退回方块。
 */

import type { DeviceKind, DeviceSubtype } from '@toposmith/schema';

export type DeviceModelKey =
  | 'cloud'
  | 'olt'
  | 'ont'
  | 'router'
  | 'switch'
  | 'rack'
  | 'rack-server'
  | 'desktop'
  | 'laptop'
  | 'tablet'
  | 'phone'
  | 'printer'
  | 'nas'
  | 'camera'
  | 'ap'
  | 'base-station-4g'
  | 'base-station-5g'
  | 'iot'
  | 'generic';

/** 全部模型 key（稳定顺序：网络设备 → 机柜 → 终端 → 嵌入式 → 无线 → 兜底） */
export const DEVICE_MODEL_KEYS: readonly DeviceModelKey[] = [
  'cloud',
  'olt',
  'ont',
  'router',
  'switch',
  'rack',
  'rack-server',
  'desktop',
  'laptop',
  'tablet',
  'phone',
  'printer',
  'nas',
  'camera',
  'ap',
  'base-station-4g',
  'base-station-5g',
  'iot',
  'generic',
] as const;

/** 模型 key → 中文名称（图例 / 无障碍文案 / 测试错误信息共用） */
export const DEVICE_MODEL_LABELS: Record<DeviceModelKey, string> = {
  cloud: '云 / 互联网',
  olt: 'OLT 局端',
  ont: '光猫',
  router: '路由器',
  switch: '交换机',
  rack: '机柜',
  'rack-server': '机架式服务器',
  desktop: '台式机',
  laptop: '笔记本',
  tablet: '平板',
  phone: '手机',
  printer: '打印机',
  nas: 'NAS',
  camera: '摄像头',
  ap: '无线 AP',
  'base-station-4g': '4G 基站',
  'base-station-5g': '5G 基站',
  iot: 'IoT 传感器',
  generic: '通用设备',
};

/**
 * 把设备的 kind + subtype 折叠成模型 key。
 *
 * 明确支持的 subtype 之外的组合一律回落 `generic`（不猜测名称，避免改名导致外观漂移）。
 * 目前 catalog 里所有模板都能落到具体模型：
 *  · computer.mini-pc → desktop（迷你主机按台式机建模，体量由调用方缩放）
 *  · embedded.single-board → iot（单板机与 IoT 同为小盒子 + 天线）
 */
export function deviceModelKey(device: {
  kind: DeviceKind;
  subtype?: DeviceSubtype;
  name?: string;
}): DeviceModelKey {
  switch (device.kind) {
    case 'cloud':
      return 'cloud';
    case 'olt':
      return 'olt';
    case 'ont':
      return 'ont';
    case 'router':
      return 'router';
    case 'switch':
      return 'switch';
    case 'rack':
      return 'rack';
    case 'ap':
      return 'ap';
    case 'computer':
      switch (device.subtype) {
        case 'rack-server':
          return 'rack-server';
        case 'desktop':
        case 'tower-workstation':
        case 'mini-pc':
          return 'desktop';
        case 'laptop':
          return 'laptop';
        case 'tablet':
          return 'tablet';
        default:
          return 'generic';
      }
    case 'mobile':
      switch (device.subtype) {
        case 'phone':
          return 'phone';
        case 'tablet':
          return 'tablet';
        default:
          return 'generic';
      }
    case 'embedded':
      switch (device.subtype) {
        case 'printer':
          return 'printer';
        case 'nas':
          return 'nas';
        case 'camera':
          return 'camera';
        case 'iot':
        case 'single-board':
          return 'iot';
        default:
          return 'generic';
      }
    case 'base-station':
      switch (device.subtype) {
        case 'bs-4g':
          return 'base-station-4g';
        case 'bs-5g':
          return 'base-station-5g';
        default:
          return 'generic';
      }
    default: {
      // 穷尽检查：DeviceKind 新增成员而这里没处理时，把它的 kind 赋给 never 会在编译期报错
      const unknownKind: never = device.kind;
      void unknownKind;
      return 'generic';
    }
  }
}
