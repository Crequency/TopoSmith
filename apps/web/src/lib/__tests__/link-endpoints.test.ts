/**
 * 连线端点（摆动物理用的廉价几何）单测。
 *
 * 关键断言：`linkEndpoints` 的 from/to 必须与 `linkPath` 完全一致 ——
 * 否则摆动的速度来源（端点中点）会和画出来的曲线脱节，表现为"拖动时线身抖"。
 */

import { describe, expect, it } from 'vitest';
import { instantiate } from '@toposmith/catalog';
import { SCHEMA_VERSION, deviceCenter, type Scenario } from '@toposmith/schema';
import { buildWorld } from '@toposmith/anvil';
import { linkEndpoints } from '../link-endpoints';
import { linkPath } from '../../render/draw';

function fixture() {
  const sw = instantiate('switch-8-1g', 'dev-sw', '交换机', 100, 100);
  const pc = instantiate('pc-desktop', 'dev-pc', '台式机', 520, 320);
  const scenario: Scenario = {
    schemaVersion: SCHEMA_VERSION,
    id: 'endpoints',
    name: 'endpoints',
    devices: [sw, pc],
    cables: [
      {
        id: 'c1',
        type: 'cat6',
        lengthM: 10,
        a: { deviceId: sw.id, portId: 'port-ge1' },
        b: { deviceId: pc.id, portId: 'port-ge1' },
      },
    ],
    updatedAt: '2026-09-17T00:00:00.000Z',
  };
  const world = buildWorld(scenario);
  return { sw, pc, world, link: world.links[0]! };
}

describe('连线端点（摆动物理用）', () => {
  it('from / to 与 linkPath 完全一致（同一套接入点口径）', () => {
    const { world, link } = fixture();
    const path = linkPath(world, link)!;
    const ends = linkEndpoints(world, link)!;
    expect(ends.from).toEqual(path.from);
    expect(ends.to).toEqual(path.to);
    expect(ends.span).toBeCloseTo(Math.hypot(path.to.x - path.from.x, path.to.y - path.from.y), 6);
  });

  it('无线关联取两张卡片中心（与 linkPath 的直线端点一致）', () => {
    const ap = instantiate('ap', 'dev-ap', 'AP', 100, 100);
    const phone = instantiate('mobile-phone', 'dev-phone', '手机', 500, 300);
    const scenario: Scenario = {
      schemaVersion: SCHEMA_VERSION,
      id: 'wireless-endpoints',
      name: 'wireless endpoints',
      devices: [ap, phone],
      cables: [
        {
          id: 'w1',
          type: 'wireless',
          lengthM: 1,
          a: { deviceId: ap.id, portId: ap.ports[0]!.id },
          b: { deviceId: phone.id, portId: phone.ports[0]!.id },
        },
      ],
      updatedAt: '2026-09-17T00:00:00.000Z',
    };
    const world = buildWorld(scenario);
    const link = world.links[0]!;
    const path = linkPath(world, link)!;
    const ends = linkEndpoints(world, link)!;
    expect(ends.from).toEqual(path.from);
    expect(ends.to).toEqual(path.to);
    expect(ends.from).toEqual(deviceCenter(ap));
  });

  it('设备不存在时返回 null（不抛）', () => {
    const { world } = fixture();
    const ghost = { ...world.links[0]!, a: { ...world.links[0]!.a, deviceId: 'dev-missing' } };
    expect(linkEndpoints(world, ghost)).toBeNull();
  });
});
