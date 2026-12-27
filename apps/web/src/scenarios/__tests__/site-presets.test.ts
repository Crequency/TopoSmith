/**
 * 内置 3D 空间（home / office / campus，Issue #12 / D-82）。
 *
 * 预置场景现在不只是 2D 拓扑：home / office / campus 自带真实比例的 `site` 与
 * `devicePlacements`。这里钉住三件事：① 落位覆盖覆盖全部设备且在 footprint 内；
 * ② site 能通过 schema 校验；③ 无线链路确实穿过预期的墙/隔断（材质 × 频段）。
 */
import { describe, expect, it } from 'vitest';
import { SITE_MATERIALS, validateScenario } from '@toposmith/schema';
import { buildWorld, measureSiteWireless } from '@toposmith/anvil';
import { presetByKey } from '..';

const FOOTPRINT: Record<string, { widthM: number; depthM: number }> = {
  home: { widthM: 14, depthM: 10 },
  office: { widthM: 18, depthM: 12 },
  campus: { widthM: 30, depthM: 20 },
};

/** 预期穿墙/障碍衰减（dB）：按无线链路 id 锁定，保证墙体/材质/落位改动不会悄悄失效。 */
const EXPECTED_OBSTRUCTION_DB: Record<string, Record<string, number>> = {
  home: { 'cbl-wifi-laptop': 9, 'cbl-wifi-phone': 9 }, // 玻璃 3 + 干墙 6（5G）
  office: { 'cbl-wifi-laptop': 3, 'cbl-wifi-phone': 6 }, // 玻璃 3 / 干墙 6（5G）
  campus: {
    'cbl-wifi-phone': 4, // 2.4G 干墙 4
    'cbl-wifi-laptop': 9, // 5G 干墙 6 + 玻璃 3（多墙）
    'cbl-wifi-tablet': 7, // 6G 干墙 7
    'cbl-wifi-tablet-bad': 0, // 同一房间，无穿墙
  },
};

const EXPECTED_PENETRATION_COUNT: Record<string, Record<string, number>> = {
  home: { 'cbl-wifi-laptop': 2, 'cbl-wifi-phone': 2 },
  office: { 'cbl-wifi-laptop': 1, 'cbl-wifi-phone': 1 },
  campus: { 'cbl-wifi-phone': 1, 'cbl-wifi-laptop': 2, 'cbl-wifi-tablet': 1, 'cbl-wifi-tablet-bad': 0 },
};

const PRESET_KEYS = ['home', 'office', 'campus'] as const;

describe('内置 3D 预置场景（FR-100 / D-82）', () => {
  for (const key of PRESET_KEYS) {
    it(`${key}：site 通过校验、全部设备有 3D 落位且落在 footprint 内`, () => {
      const scenario = presetByKey(key)!.build();
      const site = scenario.site!;
      expect(site.version).toBe(1);
      expect(site.walls.length).toBeGreaterThan(3);
      expect(site.obstacles.length).toBeGreaterThan(2);
      expect(validateScenario(scenario).ok).toBe(true);

      const footprint = FOOTPRINT[key]!;
      for (const device of scenario.devices) {
        const placement = site.devicePlacements?.[device.id];
        expect(placement, `${key}/${device.id} 应有 3D 落位`).toBeDefined();
        expect(Number.isFinite(placement!.x)).toBe(true);
        expect(Number.isFinite(placement!.z)).toBe(true);
        expect(placement!.x).toBeGreaterThanOrEqual(0);
        expect(placement!.x).toBeLessThanOrEqual(footprint.widthM);
        expect(placement!.z).toBeGreaterThanOrEqual(0);
        expect(placement!.z).toBeLessThanOrEqual(footprint.depthM);
      }
      // 没有“悬空”的落位：placement 的 key 必须是当前设备
      const ids = new Set(scenario.devices.map((device) => device.id));
      expect(Object.keys(site.devicePlacements ?? {}).every((id) => ids.has(id))).toBe(true);
    });
  }

  for (const key of PRESET_KEYS) {
    it(`${key}：无线链路按预期穿墙（材质 × 频段），2D 拓扑行为不变`, () => {
      const scenario = presetByKey(key)!.build();
      const site = scenario.site!;
      const world = buildWorld(scenario);
      const paths = measureSiteWireless(world, site);
      const expectedLoss = EXPECTED_OBSTRUCTION_DB[key]!;
      const expectedCount = EXPECTED_PENETRATION_COUNT[key]!;
      expect(paths.map((path) => path.cableId).sort()).toEqual(Object.keys(expectedLoss).sort());
      for (const path of paths) {
        expect(path.obstructionLossDb, `${key}/${path.cableId} 穿墙衰减`).toBe(expectedLoss[path.cableId]);
        expect(path.penetrations, `${key}/${path.cableId} 穿透次数`).toHaveLength(expectedCount[path.cableId]!);
        for (const hit of path.penetrations) {
          const material = SITE_MATERIALS[hit.material];
          expect(material, `${key}/${path.cableId} 材质 ${hit.material}`).toBeDefined();
          expect(hit.attenuationDb).toBe(material.attenuationDb[path.band]);
        }
        // 估算 RSSI 严格等于自由空间估算再减去穿透衰减（取整后）
        expect(path.estimatedRssiDbm).toBe(Math.round(20 - path.freeSpaceLossDb - path.obstructionLossDb));
      }
      // 2D 拓扑与推演不被 site 影响：设备数 / 链路数保持登记值
      expect(world.ordered.length).toBe(scenario.devices.length);
      expect(world.links.length).toBe(scenario.cables.length);
    });
  }
});
