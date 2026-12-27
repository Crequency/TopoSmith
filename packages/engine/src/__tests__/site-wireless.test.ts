/**
 * 3D 空间无线衰减单测（`measureSiteWireless`，Issue #12）
 *
 * 钉住：
 *  1. 材质表与 schema 一致；
 *  2. 无墙时与现有 `measureWireless` 的自由空间口径一致；
 *  3. 墙体 / 障碍物的穿墙衰减、高度判定、频率差异、共享边去重与确定性排序；
 *  4. 无线线缆筛选、无提供方跳过、site 缺省/覆盖语义、蜂窝频段映射与质量阈值；
 *  5. 空间层通过 `validateScenario` 校验。
 */

import { describe, expect, it } from 'vitest';
import { instantiate } from '@toposmith/catalog';
import {
  SCHEMA_VERSION,
  SITE_MATERIALS,
  SITE_MATERIAL_IDS,
  SITE_VERSION,
  deviceCenter,
  emptySite,
  omniCoverage,
  siteMaterialAttenuationDb,
  validateScenario,
  type Cable,
  type Device,
  type Scenario,
  type Site,
  type SiteObstacle,
  type SiteWall,
  type WifiBand,
  type WifiStandard,
} from '@toposmith/schema';
import { buildWorld, type World } from '../model';
import { measureWireless } from '../wireless';
import { SITE_WIRELESS_NOTES, measureSiteWireless } from '../site-wireless';

/* ────────────────────────────── 夹具 ────────────────────────────── */

const PORT_WLAN = 'port-wlan';

function placeCenter(device: Device, center: { x: number; y: number }): void {
  const current = deviceCenter(device);
  device.x += center.x - current.x;
  device.y += center.y - current.y;
}

function makeAp(
  id = 'dev-ap',
  name = 'AP',
  band: WifiBand = '5G',
  standard: WifiStandard = '802.11ax',
  channel = 149,
): Device {
  const device = instantiate('ap', id, name, 0, 0);
  device.wireless = {
    mode: 'ap',
    ssid: 'Lab',
    band,
    standard,
    channel,
    coverage: omniCoverage(500),
  };
  return device;
}

function makeClient(
  kind = 'pc-laptop',
  id = 'dev-lap',
  name = '笔记本',
  band: WifiBand = '5G',
  standard: WifiStandard = '802.11ax',
): Device {
  const device = instantiate(kind, id, name, 0, 0);
  device.wireless = { mode: 'sta', ssid: 'Lab', band, standard };
  return device;
}

function wirelessCable(id: string, aId: string, bId: string): Cable {
  return {
    id,
    type: 'wireless',
    lengthM: 0,
    a: { deviceId: aId, portId: PORT_WLAN },
    b: { deviceId: bId, portId: PORT_WLAN },
  };
}

function scenarioOf(devices: Device[], cables: Cable[], site?: Site): Scenario {
  return {
    schemaVersion: SCHEMA_VERSION,
    id: 'site-wireless-fixture',
    name: 'site wireless fixture',
    devices,
    cables,
    ...(site ? { site } : {}),
    updatedAt: '2026-12-27T00:00:00.000Z',
  };
}

function worldOf(devices: Device[], cables: Cable[], site?: Site): World {
  return buildWorld(scenarioOf(devices, cables, site));
}

function wall(overrides: Partial<SiteWall> = {}): SiteWall {
  return {
    id: 'wall-1',
    a: { x: 5, z: -2 },
    b: { x: 5, z: 2 },
    heightM: 2.8,
    thicknessM: 0.2,
    material: 'drywall',
    ...overrides,
  };
}

function obstacle(overrides: Partial<SiteObstacle> = {}): SiteObstacle {
  return {
    id: 'obs-1',
    kind: 'shelf',
    name: '货架 A',
    x: 5,
    z: 0,
    widthM: 1,
    depthM: 2,
    heightM: 2.8,
    material: 'wood',
    ...overrides,
  };
}

function siteOf(walls: SiteWall[] = [], obstacles: SiteObstacle[] = []): Site {
  return { version: SITE_VERSION, walls, obstacles };
}

/** AP 中心在 (0,0)，客户端中心在 (10 m, 0)，即 200 世界单位 */
function pair(
  apOptions: { band?: WifiBand; standard?: WifiStandard; channel?: number } = {},
  clientOptions: { band?: WifiBand; standard?: WifiStandard; kind?: string } = {},
): { ap: Device; client: Device } {
  const ap = makeAp(
    'dev-ap',
    'AP',
    apOptions.band ?? '5G',
    apOptions.standard ?? '802.11ax',
    apOptions.channel ?? 149,
  );
  const client = makeClient(
    clientOptions.kind ?? 'pc-laptop',
    'dev-client',
    '客户端',
    clientOptions.band ?? apOptions.band ?? '5G',
    clientOptions.standard ?? apOptions.standard ?? '802.11ax',
  );
  placeCenter(ap, { x: 0, y: 0 });
  placeCenter(client, { x: 200, y: 0 });
  return { ap, client };
}

function twoPointWorld(
  site?: Site,
  apOptions: { band?: WifiBand; standard?: WifiStandard; channel?: number } = {},
  clientOptions: { band?: WifiBand; standard?: WifiStandard; kind?: string } = {},
): { world: World; ap: Device; client: Device } {
  const { ap, client } = pair(apOptions, clientOptions);
  const world = worldOf([ap, client], [wirelessCable('cbl-1', ap.id, client.id)], site);
  return { world, ap, client };
}

/* ────────────────────────────── 测试 ────────────────────────────── */

describe('3D 空间无线：材质表（schema）', () => {
  it('六种材质齐全，参考衰减按频段递增且与 siteMaterialAttenuationDb 一致', () => {
    expect(SITE_MATERIAL_IDS).toEqual(['drywall', 'brick', 'concrete', 'glass', 'metal', 'wood']);
    for (const id of SITE_MATERIAL_IDS) {
      const meta = SITE_MATERIALS[id];
      expect(meta.id).toBe(id);
      expect(meta.label.length).toBeGreaterThan(0);
      expect(siteMaterialAttenuationDb(id, '2.4G')).toBe(meta.attenuationDb['2.4G']);
      expect(siteMaterialAttenuationDb(id, '5G')).toBe(meta.attenuationDb['5G']);
      expect(siteMaterialAttenuationDb(id, '6G')).toBe(meta.attenuationDb['6G']);
      expect(meta.attenuationDb['2.4G']).toBeGreaterThan(0);
      expect(meta.attenuationDb['5G']).toBeGreaterThanOrEqual(meta.attenuationDb['2.4G']);
      expect(meta.attenuationDb['6G']).toBeGreaterThanOrEqual(meta.attenuationDb['5G']);
    }
    expect(siteMaterialAttenuationDb('drywall', '2.4G')).toBe(4);
    expect(siteMaterialAttenuationDb('brick', '5G')).toBe(10);
    expect(siteMaterialAttenuationDb('concrete', '6G')).toBe(18);
  });
});

describe('3D 空间无线：自由空间（无墙）', () => {
  it('无墙时与现有 measureWireless 的自由空间估算一致（mod rounding）', () => {
    const { world, ap, client } = twoPointWorld();
    const paths = measureSiteWireless(world);
    expect(paths).toHaveLength(1);
    const path = paths[0]!;

    expect(path.cableId).toBe('cbl-1');
    expect(path.apId).toBe(ap.id);
    expect(path.apName).toBe('AP');
    expect(path.clientId).toBe(client.id);
    expect(path.clientName).toBe('客户端');
    expect(path.band).toBe('5G');
    expect(path.frequencyMhz).toBe(5745);
    expect(path.obstructionLossDb).toBe(0);
    expect(path.penetrations).toEqual([]);
    expect(path.distanceM).toBeCloseTo(10.1, 1);

    const measured = measureWireless(world, deviceCenter(client)).signals.find(
      (signal) => signal.deviceId === ap.id,
    )!;
    expect(path.estimatedRssiDbm).toBe(measured.estimatedRssiDbm);

    // 同一公式：20·log10(max(1,d)) + 20·log10(f) − 27.55，RSSI = 20 dBm − FSPL
    const expectedFspl =
      20 * Math.log10(Math.max(1, path.distanceM)) + 20 * Math.log10(path.frequencyMhz) - 27.55;
    expect(path.freeSpaceLossDb).toBeCloseTo(expectedFspl, 2);
    expect(path.estimatedRssiDbm).toBe(Math.round(20 - path.freeSpaceLossDb));
  });

  it('质量档位与估算 RSSI 的阈值口径一致（excellent ≥ -55 / good ≥ -65 / fair ≥ -75 / weak）', () => {
    const ap = makeAp();
    placeCenter(ap, { x: 0, y: 0 });
    const distancesM = [5, 15, 35, 80, 150];
    const clients = distancesM.map((meters, index) => {
      const client = makeClient('pc-laptop', `dev-c${index}`, `客户端 ${index}`, '5G', '802.11ax');
      placeCenter(client, { x: meters * 20, y: 0 });
      return client;
    });
    const cables = clients.map((client, index) => wirelessCable(`cbl-${index}`, ap.id, client.id));
    const world = worldOf([ap, ...clients], cables);
    const paths = measureSiteWireless(world);

    const expectedQuality = (rssi: number) =>
      rssi >= -55 ? 'excellent' : rssi >= -65 ? 'good' : rssi >= -75 ? 'fair' : 'weak';
    expect(paths).toHaveLength(distancesM.length);
    for (const path of paths) {
      expect(path.quality).toBe(expectedQuality(path.estimatedRssiDbm));
    }
    expect(new Set(paths.map((path) => path.quality)).size).toBeGreaterThanOrEqual(2);
  });

  it('只计算无线线缆；有线线缆被忽略', () => {
    const { ap, client } = pair();
    const wired: Cable = {
      id: 'cbl-wired',
      type: 'cat6',
      lengthM: 5,
      a: { deviceId: ap.id, portId: 'port-ge1' },
      b: { deviceId: client.id, portId: 'port-ge1' },
    };
    const world = worldOf([ap, client], [wired, wirelessCable('cbl-wireless', ap.id, client.id)]);
    const paths = measureSiteWireless(world);
    expect(paths.map((path) => path.cableId)).toEqual(['cbl-wireless']);
  });

  it('没有无线线缆时返回空数组', () => {
    const { ap, client } = pair();
    const world = worldOf([ap, client], []);
    expect(measureSiteWireless(world)).toEqual([]);
  });
});

describe('3D 空间无线：墙体与障碍物', () => {
  it('穿过一面 2.4G 石膏板墙：+4 dB，穿透点落在墙面上', () => {
    const { world: noWallWorld } = twoPointWorld(undefined, {
      band: '2.4G',
      standard: '802.11n',
      channel: 6,
    });
    const noWall = measureSiteWireless(noWallWorld)[0]!;

    const { world } = twoPointWorld(siteOf([wall()]), {
      band: '2.4G',
      standard: '802.11n',
      channel: 6,
    });
    const path = measureSiteWireless(world)[0]!;

    expect(path.band).toBe('2.4G');
    expect(path.penetrations).toHaveLength(1);
    const hit = path.penetrations[0]!;
    expect(hit.kind).toBe('wall');
    expect(hit.id).toBe('wall-1');
    expect(hit.material).toBe('drywall');
    expect(hit.attenuationDb).toBe(4);
    expect(hit.label).toContain('石膏板');
    // 墙在 x=5 m、射线中点；AP 高 2.6 m、客户端高 1.1 m → y = 1.85 m
    expect(hit.point.x).toBeCloseTo(5, 2);
    expect(hit.point.y).toBeCloseTo(1.85, 2);
    expect(hit.point.z).toBeCloseTo(0, 2);
    expect(path.obstructionLossDb).toBe(4);
    expect(path.estimatedRssiDbm).toBe(noWall.estimatedRssiDbm - 4);
  });

  it('墙体厚度只用于显示，不改变衰减结果', () => {
    const { world: thin } = twoPointWorld(siteOf([wall({ thicknessM: 0.05 })]), {
      band: '2.4G',
      standard: '802.11n',
      channel: 6,
    });
    const { world: thick } = twoPointWorld(siteOf([wall({ thicknessM: 0.8 })]), {
      band: '2.4G',
      standard: '802.11n',
      channel: 6,
    });
    const a = measureSiteWireless(thin)[0]!;
    const b = measureSiteWireless(thick)[0]!;
    expect(b.obstructionLossDb).toBe(a.obstructionLossDb);
    expect(b.estimatedRssiDbm).toBe(a.estimatedRssiDbm);
    expect(b.penetrations).toEqual(a.penetrations);
  });

  it('多面墙按射线方向依次累加（顺序与墙体 id 无关）', () => {
    const { world: noWallWorld } = twoPointWorld(undefined, {
      band: '2.4G',
      standard: '802.11n',
      channel: 6,
    });
    const noWall = measureSiteWireless(noWallWorld)[0]!;

    const first = wall({ id: 'wall-z', a: { x: 3, z: -2 }, b: { x: 3, z: 2 }, material: 'drywall' });
    const second = wall({ id: 'wall-a', a: { x: 7, z: -2 }, b: { x: 7, z: 2 }, material: 'brick' });
    const { world } = twoPointWorld(siteOf([second, first]), {
      band: '2.4G',
      standard: '802.11n',
      channel: 6,
    });
    const path = measureSiteWireless(world)[0]!;

    expect(path.penetrations.map((hit) => hit.id)).toEqual(['wall-z', 'wall-a']);
    expect(path.penetrations.map((hit) => hit.material)).toEqual(['drywall', 'brick']);
    expect(path.penetrations.map((hit) => hit.attenuationDb)).toEqual([4, 8]);
    expect(path.obstructionLossDb).toBe(12);
    expect(path.estimatedRssiDbm).toBe(noWall.estimatedRssiDbm - 12);
  });

  it('障碍物盒子：射线穿过一次加一次材质衰减，并从进入点记录', () => {
    const { world: noWallWorld } = twoPointWorld(undefined, {
      band: '2.4G',
      standard: '802.11n',
      channel: 6,
    });
    const noWall = measureSiteWireless(noWallWorld)[0]!;

    const { world } = twoPointWorld(siteOf([], [obstacle()]), {
      band: '2.4G',
      standard: '802.11n',
      channel: 6,
    });
    const path = measureSiteWireless(world)[0]!;

    expect(path.penetrations).toHaveLength(1);
    const hit = path.penetrations[0]!;
    expect(hit.kind).toBe('obstacle');
    expect(hit.id).toBe('obs-1');
    expect(hit.label).toBe('货架 A');
    expect(hit.material).toBe('wood');
    expect(hit.attenuationDb).toBe(3);
    // 盒子 x ∈ [4.5, 5.5]，射线从 x=0 射入 → 进入点 x=4.5，y 在 AP 与客户端高度之间
    expect(hit.point.x).toBeCloseTo(4.5, 2);
    expect(hit.point.y).toBeCloseTo(1.925, 2);
    expect(hit.point.z).toBeCloseTo(0, 2);
    expect(path.obstructionLossDb).toBe(3);
    expect(path.estimatedRssiDbm).toBe(noWall.estimatedRssiDbm - 3);
  });

  it('障碍物无 name 时用类型名作为 label', () => {
    const { world } = twoPointWorld(siteOf([], [obstacle({ kind: 'rack', name: undefined })]), {
      band: '2.4G',
      standard: '802.11n',
      channel: 6,
    });
    expect(measureSiteWireless(world)[0]!.penetrations[0]!.label).toBe('机柜');
  });

  it('墙体高度太低（射线从墙顶上方飞过）→ 不产生衰减', () => {
    const { world: noWallWorld } = twoPointWorld(undefined, {
      band: '2.4G',
      standard: '802.11n',
      channel: 6,
    });
    const noWall = measureSiteWireless(noWallWorld)[0]!;

    const { world } = twoPointWorld(siteOf([wall({ heightM: 1.0 })]), {
      band: '2.4G',
      standard: '802.11n',
      channel: 6,
    });
    const path = measureSiteWireless(world)[0]!;
    expect(path.penetrations).toEqual([]);
    expect(path.obstructionLossDb).toBe(0);
    expect(path.estimatedRssiDbm).toBe(noWall.estimatedRssiDbm);
  });

  it('障碍物高度太低 → 不产生衰减', () => {
    const { world } = twoPointWorld(siteOf([], [obstacle({ heightM: 1.0 })]), {
      band: '2.4G',
      standard: '802.11n',
      channel: 6,
    });
    const path = measureSiteWireless(world)[0]!;
    expect(path.penetrations).toEqual([]);
    expect(path.obstructionLossDb).toBe(0);
  });

  it('墙段不跨射线（z 方向错开）→ 不产生衰减', () => {
    const { world } = twoPointWorld(
      siteOf([wall({ a: { x: 5, z: 3 }, b: { x: 5, z: 5 } })]),
      { band: '2.4G', standard: '802.11n', channel: 6 },
    );
    expect(measureSiteWireless(world)[0]!.penetrations).toEqual([]);
  });

  it('共享端点的两段墙只计一次（不重复计衰减）', () => {
    const left = wall({ id: 'wall-1', a: { x: 5, z: -2 }, b: { x: 5, z: 0 } });
    const right = wall({ id: 'wall-2', a: { x: 5, z: 0 }, b: { x: 5, z: 2 } });
    const { world } = twoPointWorld(siteOf([right, left]), {
      band: '2.4G',
      standard: '802.11n',
      channel: 6,
    });
    const path = measureSiteWireless(world)[0]!;
    expect(path.penetrations).toHaveLength(1);
    expect(path.penetrations[0]!.id).toBe('wall-1');
    expect(path.obstructionLossDb).toBe(4);
  });
});

describe('3D 空间无线：频段与频率', () => {
  it('同一面墙在不同频段取对应材质衰减，频点越高自由空间损耗越大', () => {
    const cases: Array<{
      band: WifiBand;
      standard: WifiStandard;
      channel: number;
      attenuation: number;
      frequency: number;
    }> = [
      { band: '2.4G', standard: '802.11n', channel: 6, attenuation: 4, frequency: 2437 },
      { band: '5G', standard: '802.11ax', channel: 149, attenuation: 6, frequency: 5745 },
      { band: '6G', standard: '802.11be', channel: 37, attenuation: 7, frequency: 6135 },
    ];
    const results = cases.map((item) => {
      const { world } = twoPointWorld(siteOf([wall({ material: 'drywall' })]), {
        band: item.band,
        standard: item.standard,
        channel: item.channel,
      });
      const path = measureSiteWireless(world)[0]!;
      expect(path.band).toBe(item.band);
      expect(path.frequencyMhz).toBe(item.frequency);
      expect(path.penetrations[0]!.attenuationDb).toBe(item.attenuation);
      expect(path.obstructionLossDb).toBe(item.attenuation);
      return path;
    });
    expect(results[0]!.freeSpaceLossDb).toBeLessThan(results[1]!.freeSpaceLossDb);
    expect(results[1]!.freeSpaceLossDb).toBeLessThan(results[2]!.freeSpaceLossDb);
    expect(results[0]!.estimatedRssiDbm).toBeGreaterThan(results[1]!.estimatedRssiDbm);
  });

  it('蜂窝制式映射到 5G 参考频段（材质衰减按 5G 列），频点仍按目录代表频点', () => {
    const bs = instantiate('bs-5g', 'dev-bs', '5G 基站', 0, 0);
    bs.wireless = { mode: 'ap', standard: 'nr', plmn: '46000', coverage: omniCoverage(500) };
    placeCenter(bs, { x: 0, y: 0 });
    const phone = makeClient('mobile-phone', 'dev-phone', '手机');
    phone.wireless = { mode: 'sta', standard: 'nr', plmn: '46000' };
    placeCenter(phone, { x: 400, y: 0 });
    const site = siteOf([wall({ id: 'wall-1', a: { x: 10, z: -2 }, b: { x: 10, z: 2 }, material: 'drywall' })]);
    const world = worldOf([bs, phone], [wirelessCable('cbl-nr', bs.id, phone.id)], site);
    const path = measureSiteWireless(world)[0]!;

    expect(path.band).toBe('5G');
    expect(path.frequencyMhz).toBe(3500);
    expect(path.penetrations[0]!.attenuationDb).toBe(6); // drywall 5G
    // 33 dBm 发射、NR 3.5 GHz、20 m + 6 dB 墙
    expect(path.estimatedRssiDbm).toBe(
      Math.round(33 - path.freeSpaceLossDb - path.obstructionLossDb),
    );

    const lte = instantiate('bs-4g', 'dev-bs4', '4G 基站', 0, 0);
    lte.wireless = { mode: 'ap', standard: 'lte', plmn: '46000', coverage: omniCoverage(500) };
    placeCenter(lte, { x: 0, y: 0 });
    const phone4 = makeClient('mobile-phone', 'dev-phone4', '4G 手机');
    phone4.wireless = { mode: 'sta', standard: 'lte', plmn: '46000' };
    placeCenter(phone4, { x: 200, y: 0 });
    const lteWorld = worldOf([lte, phone4], [wirelessCable('cbl-lte', lte.id, phone4.id)]);
    const ltePath = measureSiteWireless(lteWorld)[0]!;
    expect(ltePath.band).toBe('5G');
    expect(ltePath.frequencyMhz).toBe(1800);
    expect(ltePath.estimatedRssiDbm).toBe(Math.round(43 - ltePath.freeSpaceLossDb)); // 43 dBm 宏站
  });
});

describe('3D 空间无线：线缆、site 语义与确定性', () => {
  it('按 cableId 字典序输出，且同一输入结果完全确定', () => {
    const ap = makeAp();
    placeCenter(ap, { x: 0, y: 0 });
    const clientA = makeClient('pc-laptop', 'dev-a', 'A', '5G', '802.11ax');
    const clientB = makeClient('mobile-phone', 'dev-b', 'B', '5G', '802.11ax');
    placeCenter(clientA, { x: 200, y: 0 });
    placeCenter(clientB, { x: 0, y: 200 });
    const cables = [
      wirelessCable('cbl-z', ap.id, clientA.id),
      wirelessCable('cbl-a', ap.id, clientB.id),
    ];
    const world = worldOf([ap, clientA, clientB], cables);
    const first = measureSiteWireless(world);
    const second = measureSiteWireless(world);

    expect(first.map((path) => path.cableId)).toEqual(['cbl-a', 'cbl-z']);
    expect(JSON.stringify(first)).toBe(JSON.stringify(second));
  });

  it('没有提供方端点的无线线缆被优雅跳过（两端都是 STA / 端点缺失）', () => {
    const laptop = makeClient('pc-laptop', 'dev-lap', '笔记本');
    const phone = makeClient('mobile-phone', 'dev-phone', '手机');
    placeCenter(laptop, { x: 0, y: 0 });
    placeCenter(phone, { x: 200, y: 0 });
    const world = worldOf(
      [laptop, phone],
      [
        wirelessCable('cbl-sta-sta', laptop.id, phone.id),
        wirelessCable('cbl-missing', laptop.id, 'dev-not-found'),
      ],
    );
    expect(() => measureSiteWireless(world)).not.toThrow();
    expect(measureSiteWireless(world)).toEqual([]);
  });

  it('site 缺省回退 scenario.site；显式传入的 site 覆盖 scenario.site；都没有时只算自由空间', () => {
    const { ap, client } = pair();
    const cable = wirelessCable('cbl-1', ap.id, client.id);
    const site = siteOf([wall({ material: 'brick' })]);

    const withScenarioSite = worldOf([ap, client], [cable], site);
    const fromScenario = measureSiteWireless(withScenarioSite)[0]!;
    expect(fromScenario.obstructionLossDb).toBe(10); // 默认 5G 下砖墙 10 dB

    const overridden = measureSiteWireless(withScenarioSite, emptySite())[0]!;
    expect(overridden.obstructionLossDb).toBe(0);
    expect(overridden.penetrations).toEqual([]);

    const noSite = worldOf([ap, client], [cable]);
    expect(measureSiteWireless(noSite)[0]!.obstructionLossDb).toBe(0);
    expect(measureSiteWireless(noSite, emptySite())[0]!.obstructionLossDb).toBe(0);

    const explicit = measureSiteWireless(noSite, site)[0]!;
    expect(explicit.obstructionLossDb).toBe(10);
    expect(explicit.penetrations[0]!.id).toBe('wall-1');
  });

  it('口径说明披露规划级估算、厚度忽略、无反射/绕射、不改关联判定', () => {
    expect(SITE_WIRELESS_NOTES.length).toBeGreaterThanOrEqual(5);
    const text = SITE_WIRELESS_NOTES.join('\n');
    expect(text).toContain('规划级估算');
    expect(text).toContain('厚度');
    expect(text).toContain('反射');
    expect(text).toContain('不改变引擎现有的无线关联判定');
    expect(text).toContain('excellent');
    expect(text).toContain('weak');
  });
});

describe('3D 空间无线：schema 校验', () => {
  it('带 site 的场景通过 validateScenario；非法材质被拒绝', () => {
    const { ap, client } = pair();
    const scenario = scenarioOf(
      [ap, client],
      [wirelessCable('cbl-1', ap.id, client.id)],
      siteOf([wall()], [obstacle()]),
    );
    expect(validateScenario(scenario).ok).toBe(true);

    const bad = scenarioOf(
      [ap, client],
      [wirelessCable('cbl-1', ap.id, client.id)],
      siteOf([wall({ material: 'plasma' as never })]),
    );
    const result = validateScenario(bad);
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.errors.some((error) => error.includes('material'))).toBe(true);
    }
  });
});
