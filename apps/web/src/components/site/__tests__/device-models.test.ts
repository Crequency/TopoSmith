/**
 * 程序化设备模型单测（Node / 无 WebGL）：纯映射 + Three.js 构建器。
 *
 * 覆盖：
 *  · device-model-key：全部显式 subtype 映射、未知回落 generic、标签表完整；
 *  · PRESETS 覆盖：所有预置场景里的每台设备都落到具体模型（非 generic）；
 *  · buildDeviceModel：19 个 key 都能返回非空 Group、包围盒在合理尺度内、
 *    锚点 / 向下延伸符合约定、主色跟随传入的设备色、材质无贴图；
 *  · 与 SiteScene.disposeObject 的兼容性：几何体 / 材质不跨模型共享，
 *    traverse 重复 dispose 不抛错。
 */
import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import type { DeviceKind, DeviceSubtype } from '@toposmith/schema';
import { PRESETS } from '../../../scenarios';
import {
  DEVICE_MODEL_KEYS,
  DEVICE_MODEL_LABELS,
  deviceModelKey,
  type DeviceModelKey,
} from '../device-model-key';
import {
  DEVICE_MODEL_METRICS,
  buildDeviceModel,
  deviceModelLabelOffsetY,
} from '../device-models';
import { readSitePalette, type SitePalette } from '../site-palette';

const DARK_PALETTE: SitePalette = readSitePalette();
const LIGHT_PALETTE: SitePalette = {
  ...DARK_PALETTE,
  mode: 'light',
  background: '#ffffff',
  ink: '#0f172a',
  inkMuted: '#64748b',
  cardBg: '#ffffff',
  cardBorder: '#e2e8f0',
};

/** 每个模型取用对应设备类型色作为主色（模拟 SiteScene 的 palette.device[kind]） */
const MODEL_KIND: Record<DeviceModelKey, DeviceKind> = {
  cloud: 'cloud',
  olt: 'olt',
  ont: 'ont',
  router: 'router',
  switch: 'switch',
  rack: 'rack',
  'rack-server': 'computer',
  desktop: 'computer',
  laptop: 'computer',
  tablet: 'mobile',
  phone: 'mobile',
  printer: 'embedded',
  nas: 'embedded',
  camera: 'embedded',
  ap: 'ap',
  'base-station-4g': 'base-station',
  'base-station-5g': 'base-station',
  iot: 'embedded',
  generic: 'switch',
};

/** 与 SiteScene.disposeObject 相同的遍历释放逻辑（略去 CSS2D 分支） */
function disposeObject(root: THREE.Object3D): void {
  root.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (mesh.geometry) mesh.geometry.dispose();
    const material = mesh.material;
    if (!material) return;
    const list = Array.isArray(material) ? material : [material];
    for (const item of list) item.dispose();
  });
}

function collectMaterials(root: THREE.Object3D): THREE.Material[] {
  const materials = new Set<THREE.Material>();
  root.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (!mesh.material) return;
    const list = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    for (const item of list) materials.add(item);
  });
  return [...materials];
}

function collectGeometryIds(root: THREE.Object3D): Set<THREE.BufferGeometry> {
  const geometries = new Set<THREE.BufferGeometry>();
  root.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (mesh.geometry) geometries.add(mesh.geometry);
  });
  return geometries;
}

describe('deviceModelKey：kind + subtype → 模型 key', () => {
  const cases: Array<[DeviceKind, DeviceSubtype | undefined, DeviceModelKey]> = [
    ['cloud', undefined, 'cloud'],
    ['olt', undefined, 'olt'],
    ['ont', undefined, 'ont'],
    ['router', undefined, 'router'],
    ['switch', undefined, 'switch'],
    ['rack', undefined, 'rack'],
    ['ap', undefined, 'ap'],
    ['computer', 'rack-server', 'rack-server'],
    ['computer', 'desktop', 'desktop'],
    ['computer', 'tower-workstation', 'desktop'],
    ['computer', 'mini-pc', 'desktop'],
    ['computer', 'laptop', 'laptop'],
    ['computer', 'tablet', 'tablet'],
    ['mobile', 'phone', 'phone'],
    ['mobile', 'tablet', 'tablet'],
    ['embedded', 'printer', 'printer'],
    ['embedded', 'nas', 'nas'],
    ['embedded', 'camera', 'camera'],
    ['embedded', 'iot', 'iot'],
    ['embedded', 'single-board', 'iot'],
    ['base-station', 'bs-4g', 'base-station-4g'],
    ['base-station', 'bs-5g', 'base-station-5g'],
  ];

  it.each(cases)('%s / %s → %s', (kind, subtype, expected) => {
    expect(deviceModelKey({ kind, subtype })).toBe(expected);
  });

  it('缺少 / 不认识的 subtype 回落 generic', () => {
    expect(deviceModelKey({ kind: 'computer' })).toBe('generic');
    expect(deviceModelKey({ kind: 'mobile' })).toBe('generic');
    expect(deviceModelKey({ kind: 'embedded' })).toBe('generic');
    expect(deviceModelKey({ kind: 'base-station' })).toBe('generic');
    expect(deviceModelKey({ kind: 'computer', subtype: 'phone' })).toBe('generic');
    expect(deviceModelKey({ kind: 'mobile', subtype: 'laptop' })).toBe('generic');
    expect(deviceModelKey({ kind: 'embedded', subtype: 'desktop' })).toBe('generic');
    expect(deviceModelKey({ kind: 'base-station', subtype: 'desktop' })).toBe('generic');
  });

  it('name 不影响映射（改名不会导致外观漂移）', () => {
    expect(deviceModelKey({ kind: 'computer', subtype: 'desktop', name: '旧名字' })).toBe('desktop');
    expect(deviceModelKey({ kind: 'base-station', subtype: 'bs-5g', name: '4G 基站' })).toBe('base-station-5g');
    expect(deviceModelKey({ kind: 'switch', name: '核心交换机' })).toBe('switch');
  });

  it('key 列表与标签表一一对应、无重复、无空文案', () => {
    expect(new Set(DEVICE_MODEL_KEYS).size).toBe(DEVICE_MODEL_KEYS.length);
    expect([...DEVICE_MODEL_KEYS].sort()).toEqual(Object.keys(DEVICE_MODEL_LABELS).sort());
    for (const key of DEVICE_MODEL_KEYS) {
      expect(DEVICE_MODEL_LABELS[key].trim().length, key).toBeGreaterThan(0);
    }
  });
});

describe('PRESETS 设备覆盖：每个预置设备都映射到具体模型', () => {
  it('所有预置场景中的设备都是非 generic 模型', () => {
    const missing: string[] = [];
    const covered = new Set<DeviceModelKey>();
    let deviceCount = 0;
    for (const preset of PRESETS) {
      const scenario = preset.build();
      for (const device of scenario.devices) {
        deviceCount += 1;
        const key = deviceModelKey(device);
        covered.add(key);
        if (key === 'generic') {
          missing.push(`${preset.key}/${device.id} (${device.kind}/${device.subtype ?? '无 subtype'})`);
        }
      }
    }
    expect(deviceCount).toBeGreaterThan(0);
    expect(missing, `以下预置设备没有具体模型：\n${missing.join('\n')}`).toEqual([]);
    // 当前预置场景应覆盖全部 18 个具体模型（generic 只做运行期兜底）
    const expected = DEVICE_MODEL_KEYS.filter((key) => key !== 'generic');
    for (const key of expected) {
      expect(covered.has(key), `预置场景应覆盖模型 ${key}（${DEVICE_MODEL_LABELS[key]}）`).toBe(true);
    }
  });
});

describe('buildDeviceModel：19 个程序化模型', () => {
  describe.each(DEVICE_MODEL_KEYS.map((key) => [key] as const))('%s', (key) => {
    const palette = DARK_PALETTE;
    const color = palette.device[MODEL_KIND[key]];
    const group = buildDeviceModel(key, color, palette);

    it('返回非空 THREE.Group，name / userData 标记模型 key', () => {
      expect(group).toBeInstanceOf(THREE.Group);
      expect(group.children.length).toBeGreaterThan(0);
      expect(group.name).toBe(`device-model:${key}`);
      expect(group.userData.deviceModelKey).toBe(key);
      const meshes = group.children.filter((child) => (child as THREE.Mesh).isMesh);
      expect(meshes.length).toBeGreaterThan(0);
    });

    it('包围盒在合理尺度内（米制，10–30m 场景可读）', () => {
      const box = new THREE.Box3().setFromObject(group);
      const size = box.getSize(new THREE.Vector3());
      expect(Number.isFinite(size.x)).toBe(true);
      expect(Number.isFinite(size.y)).toBe(true);
      expect(Number.isFinite(size.z)).toBe(true);
      // 任何单个设备都不应超过 1.2m 宽 / 深，也不应高过 1.8m
      expect(size.x).toBeGreaterThan(0.05);
      expect(size.x).toBeLessThanOrEqual(1.2);
      expect(size.z).toBeGreaterThan(0.05);
      expect(size.z).toBeLessThanOrEqual(1.2);
      expect(size.y).toBeGreaterThan(0.08);
      expect(size.y).toBeLessThanOrEqual(1.85);
      // 向下延伸不超过 0.5m（锚点在高度 ≥1m 时不会插进地面太深）
      expect(box.min.y).toBeGreaterThanOrEqual(-0.5);
      // 最低点 / 最高点与 DEVICE_MODEL_METRICS 的声明一致
      const metrics = DEVICE_MODEL_METRICS[key];
      expect(Math.abs(box.min.y - metrics.minY)).toBeLessThanOrEqual(0.03);
      expect(Math.abs(box.max.y - metrics.heightM)).toBeLessThanOrEqual(0.03);
      const radius = Math.max(Math.abs(box.min.x), Math.abs(box.max.x), Math.abs(box.min.z), Math.abs(box.max.z));
      expect(radius).toBeLessThanOrEqual(metrics.radiusM + 0.06);
    });

    it('标签高度与关键尺度符合约定', () => {
      const metrics = DEVICE_MODEL_METRICS[key];
      expect(deviceModelLabelOffsetY(key)).toBe(metrics.labelOffsetY);
      expect(metrics.labelOffsetY).toBeGreaterThan(metrics.heightM);
      const box = new THREE.Box3().setFromObject(group);
      const size = box.getSize(new THREE.Vector3());
      if (key === 'rack') {
        expect(size.y).toBeGreaterThanOrEqual(1.0);
        expect(size.y).toBeLessThanOrEqual(1.4);
      }
      if (key === 'ap') {
        // 圆盘直径约 0.5m，且锚点在吊顶面（向下挂）
        expect(size.x).toBeGreaterThanOrEqual(0.45);
        expect(size.x).toBeLessThanOrEqual(0.65);
        expect(box.max.y).toBeLessThanOrEqual(0.01);
        expect(metrics.origin).toBe('ceiling');
      }
      if (key === 'base-station-4g' || key === 'base-station-5g') {
        expect(size.y).toBeGreaterThanOrEqual(1.2);
        expect(size.y).toBeLessThanOrEqual(1.85);
      }
    });

    it('主色跟随传入的设备色，材质全部是无贴图 MeshStandardMaterial', () => {
      const expectedHex = new THREE.Color(color).getHexString();
      const materials = collectMaterials(group);
      expect(materials.length).toBeGreaterThan(0);
      expect(materials.length).toBeLessThanOrEqual(14);
      let hasBodyColor = false;
      for (const material of materials) {
        expect(material).toBeInstanceOf(THREE.MeshStandardMaterial);
        const standard = material as THREE.MeshStandardMaterial;
        expect(standard.map).toBeNull();
        expect(Number.isFinite(standard.color.r)).toBe(true);
        expect(Number.isFinite(standard.roughness)).toBe(true);
        if (standard.color.getHexString() === expectedHex) hasBodyColor = true;
      }
      expect(hasBodyColor, `${key} 应有一处使用传入的设备主色`).toBe(true);
    });

    it('浅色 / 深色皮肤都能构建（材质颜色为有限值）', () => {
      for (const skin of [DARK_PALETTE, LIGHT_PALETTE]) {
        const skinGroup = buildDeviceModel(key, skin.device[MODEL_KIND[key]], skin);
        expect(skinGroup.children.length).toBeGreaterThan(0);
        for (const material of collectMaterials(skinGroup)) {
          const standard = material as THREE.MeshStandardMaterial;
          expect([standard.color.r, standard.color.g, standard.color.b].every(Number.isFinite)).toBe(true);
          expect([standard.emissive.r, standard.emissive.g, standard.emissive.b].every(Number.isFinite)).toBe(true);
        }
      }
    });

    it('跨模型不共享几何体 / 材质；重复 traverse dispose 不抛错', () => {
      const other = buildDeviceModel(key, color, palette);
      const a = collectGeometryIds(group);
      const b = collectGeometryIds(other);
      for (const geometry of a) expect(b.has(geometry)).toBe(false);
      const matsA = new Set(collectMaterials(group));
      for (const material of collectMaterials(other)) expect(matsA.has(material)).toBe(false);

      expect(() => {
        disposeObject(other);
        disposeObject(other); // 同一 Group 内共享几何体 / 材质会触发重复 dispose，应安全
      }).not.toThrow();
    });
  });

  it('非法 / 空颜色回落到兜底色而不抛错', () => {
    for (const bad of ['', '   ', 'var(--skin-device-ont)', 'not-a-color']) {
      const group = buildDeviceModel('ont', bad, DARK_PALETTE);
      expect(group.children.length).toBeGreaterThan(0);
      for (const material of collectMaterials(group)) {
        const standard = material as THREE.MeshStandardMaterial;
        expect([standard.color.r, standard.color.g, standard.color.b].every(Number.isFinite)).toBe(true);
      }
    }
  });

  it('不同模型具有可区分的外观（几何体 / 子节点数），不是同一个方块', () => {
    const signatures = new Set<string>();
    for (const key of DEVICE_MODEL_KEYS) {
      const palette = DARK_PALETTE;
      const group = buildDeviceModel(key, palette.device[MODEL_KIND[key]], palette);
      let meshCount = 0;
      group.traverse((obj) => {
        if ((obj as THREE.Mesh).isMesh) meshCount += 1;
      });
      const box = new THREE.Box3().setFromObject(group);
      const size = box.getSize(new THREE.Vector3());
      signatures.add(`${meshCount}|${size.x.toFixed(2)}|${size.y.toFixed(2)}|${size.z.toFixed(2)}`);
    }
    // 19 个模型至少应有多数互不相同的几何签名（generic 与个别小盒子可能接近）
    expect(signatures.size).toBeGreaterThanOrEqual(15);
  });
});
