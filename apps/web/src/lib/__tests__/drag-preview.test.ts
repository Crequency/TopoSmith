/** 拖动预览世界单测：坐标取整、机柜带柜、与 store.moveDevices 的语义一致 */

import { describe, expect, it } from 'vitest';
import { SCHEMA_VERSION, type Scenario } from '@toposmith/schema';
import { instantiate } from '@toposmith/catalog';
import { buildWorld, type World } from '@toposmith/anvil';
import { dragMoves, previewWorld } from '../drag-preview';

function fixture(): World {
  const rack = instantiate('rack-24u', 'dev-rack', '机柜 A', 100, 100);
  const server = instantiate('server-rack', 'dev-srv', '服务器', 120, 140);
  const sw = instantiate('switch-8-1g', 'dev-sw', '交换机', 400, 200);
  const pc = instantiate('pc-desktop', 'dev-pc', '台式机', 700, 400);
  const scenario: Scenario = {
    schemaVersion: SCHEMA_VERSION,
    id: 'drag',
    name: 'drag',
    devices: [rack, server, sw, pc],
    cables: [],
    updatedAt: '2026-09-17T00:00:00.000Z',
  };
  server.mount = { rackId: rack.id, startU: 1 };
  sw.mount = { rackId: rack.id, startU: 5 };
  return buildWorld(scenario);
}

describe('拖动预览世界', () => {
  it('只替换被移动的设备坐标，其他设备对象与链路数据原样复用', () => {
    const world = fixture();
    const preview = previewWorld(world, [{ deviceId: 'dev-rack', x: 400, y: 300 }]);
    expect(preview.devices.get('dev-rack')?.x).toBe(400);
    expect(preview.devices.get('dev-rack')?.y).toBe(300);
    // 未被移动、也不在机柜里的设备是**同一个对象**（不是每帧深拷贝）
    expect(preview.devices.get('dev-pc')).toBe(world.devices.get('dev-pc'));
    // 柜内设备跟随机柜走，因此是克隆出来的新对象
    expect(preview.devices.get('dev-sw')).not.toBe(world.devices.get('dev-sw'));
    // 派生数据复用
    expect(preview.links).toBe(world.links);
    expect(preview.addresses).toBe(world.addresses);
    // 入参没有被改动
    expect(world.devices.get('dev-rack')?.x).toBe(100);
  });

  it('移动机柜时柜内设备跟着走，位移与机柜相同', () => {
    const world = fixture();
    const rack = world.devices.get('dev-rack')!;
    const server = world.devices.get('dev-srv')!;
    const sw = world.devices.get('dev-sw')!;
    const preview = previewWorld(world, [{ deviceId: 'dev-rack', x: rack.x + 37, y: rack.y - 12 }]);
    expect(preview.devices.get('dev-srv')?.x).toBe(server.x + 37);
    expect(preview.devices.get('dev-srv')?.y).toBe(server.y - 12);
    expect(preview.devices.get('dev-sw')?.x).toBe(sw.x + 37);
    expect(preview.devices.get('dev-sw')?.y).toBe(sw.y - 12);
  });

  it('坐标取整：与 store.moveDevices 一致（在像素网格上落位）', () => {
    const world = fixture();
    const preview = previewWorld(world, [{ deviceId: 'dev-sw', x: 410.6, y: 199.4 }]);
    expect(preview.devices.get('dev-sw')?.x).toBe(411);
    expect(preview.devices.get('dev-sw')?.y).toBe(199);
  });

  it('拖动中不改变 mount（下架是松手时 store 的副作用）', () => {
    const world = fixture();
    const preview = previewWorld(world, [{ deviceId: 'dev-srv', x: 2000, y: 2000 }]);
    expect(preview.devices.get('dev-srv')?.mount).toEqual({ rackId: 'dev-rack', startU: 1 });
    expect(world.devices.get('dev-srv')?.mount).toEqual({ rackId: 'dev-rack', startU: 1 });
  });

  it('没有可移动的设备时原样返回同一个 World（不分配）', () => {
    const world = fixture();
    expect(previewWorld(world, [])).toBe(world);
    expect(previewWorld(world, [{ deviceId: 'dev-missing', x: 1, y: 2 }])).toBe(world);
  });

  it('dragMoves 把起点 + 位移 + 吸附补偿换算成落位坐标', () => {
    const moves = dragMoves(
      [
        { deviceId: 'a', x: 10, y: 20 },
        { deviceId: 'b', x: 30, y: 40 },
      ],
      5,
      -3,
      2,
      1,
    );
    expect(moves).toEqual([
      { deviceId: 'a', x: 17, y: 18 },
      { deviceId: 'b', x: 37, y: 38 },
    ]);
  });
});
