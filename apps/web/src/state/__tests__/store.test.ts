/**
 * store 行为单测
 *
 * zustand store 在 Node 下可直接驱动（localStorage / matchMedia 都有存在性判断），
 * 于是"选中的最后两台设备填入诊断""端口增删""机柜挂载"这些跨模块逻辑可以真正被断言，
 * 而不是只靠浏览器手点。
 */

import { beforeEach, describe, expect, it } from 'vitest';
import {
  DEFAULT_LABEL_RATIO,
  MAX_LABEL_RATIO,
  MIN_LABEL_RATIO,
  SITE_DEFAULT_WALL_HEIGHT_M,
  SITE_DEFAULT_WALL_THICKNESS_M,
  SITE_OBSTACLE_DEFAULTS,
  clampLabelRatio,
} from '@toposmith/schema';
import { buildSiteTemplate, siteTemplateByKey } from '../../components/site/templates';
import { DEFAULT_SETTINGS_SECTION, SCENARIO_STORAGE_KEY, useApp } from '../store';

const state = () => useApp.getState();
const addressOf = (deviceId: string) => state().world.addresses.get(deviceId)?.[0]?.ip ?? '';

beforeEach(() => {
  state().resetScenario();
});

describe('多选与连通性诊断联动（FR-35）', () => {
  it('保持点击顺序，并把最后两台填入诊断：先选中的是源设备', () => {
    state().selectOneDevice('dev-pc');
    state().toggleDevice('dev-nas');
    state().toggleDevice('dev-srv');

    const current = state();
    expect(current.selection.devices).toEqual(['dev-pc', 'dev-nas', 'dev-srv']);
    // 最后两台 = dev-nas（源）→ dev-srv（目标）
    expect(current.diag.srcId).toBe('dev-nas');
    expect(current.diag.dstIp).toBe(addressOf('dev-srv'));
    expect(current.diag.fromSelection).toEqual({ srcId: 'dev-nas', dstId: 'dev-srv' });
  });

  it('再次 Ctrl 点击会切换选中，并重新取"最后两台"', () => {
    state().selectOneDevice('dev-pc');
    state().toggleDevice('dev-nas');
    expect(state().diag.srcId).toBe('dev-pc');
    expect(state().diag.dstIp).toBe(addressOf('dev-nas'));

    // 再点一次 dev-pc 取消它 → 只剩 dev-nas，不再联动
    state().toggleDevice('dev-pc');
    expect(state().selection.devices).toEqual(['dev-nas']);
    expect(state().diag.fromSelection).toBeUndefined();
  });

  it('清空选择会移除"来自选中设备"标记', () => {
    state().selectOneDevice('dev-pc');
    state().toggleDevice('dev-nas');
    expect(state().diag.fromSelection).toBeDefined();
    state().clearSelection();
    expect(state().diag.fromSelection).toBeUndefined();
  });
});

describe('端口增删（FR-38）', () => {
  it('添加端口：名字按介质递增、id 唯一、默认速率与角色正确', () => {
    const before = state().world.devices.get('dev-sw')!.ports.length;
    state().addPort('dev-sw', { medium: 'rj45' });
    const ports = state().world.devices.get('dev-sw')!.ports;
    expect(ports.length).toBe(before + 1);
    const added = ports[ports.length - 1]!;
    expect(added.medium).toBe('rj45');
    expect(added.speedMbps).toBe(1000);
    expect(added.side).toBe('front');
    expect(new Set(ports.map((port) => port.id)).size).toBe(ports.length);
  });

  it('添加背面光口时带默认模块与角色', () => {
    state().addPort('dev-srv', { medium: 'sfp', side: 'rear' });
    const ports = state().world.devices.get('dev-srv')!.ports;
    const added = ports[ports.length - 1]!;
    expect(added.side).toBe('rear');
    expect(added.role).toBe('uplink');
    expect(added.module).toBe('SFP+ 10G');
  });

  it('给没有无线配置的设备加无线口 → 自动补上默认无线配置（FR-78）', () => {
    // dev-pc 是台式机：模板里只有电口，没有 wireless
    expect(state().world.devices.get('dev-pc')!.wireless).toBeUndefined();
    state().addPort('dev-pc', { medium: 'wifi' });
    const pc = state().world.devices.get('dev-pc')!;
    expect(pc.ports.some((port) => port.medium === 'wifi')).toBe(true);
    // 有射频就该有制式：否则会连出一条"速率 0、还找不到该改哪里"的无线关联
    expect(pc.wireless?.standard).toBe('802.11ax');
    expect(pc.wireless?.mode).toBe('sta');
    // SSID 留空由用户填（自动猜一个 SSID 只会在对端配错时更难查）
    expect(pc.wireless?.ssid).toBeUndefined();
  });

  it('已经有无线配置的设备加无线口 → 不动原有配置', () => {
    const before = state().world.devices.get('dev-laptop')!.wireless;
    state().addPort('dev-laptop', { medium: 'wifi' });
    const after = state().world.devices.get('dev-laptop')!.wireless;
    expect(after?.ssid).toBe(before?.ssid);
    expect(after?.standard).toBe(before?.standard);
  });

  it('删除端口会连带移除挂在其上的连线', () => {
    const attached = state().world.linksByPort.get('dev-sw:port-ge2') ?? [];
    expect(attached.length).toBe(1);
    state().removePort('dev-sw', 'port-ge2');

    const after = state();
    expect(after.world.devices.get('dev-sw')!.ports.some((p) => p.id === 'port-ge2')).toBe(false);
    expect(after.scenario.cables.some((cable) => cable.id === attached[0]!.id)).toBe(false);
  });

  it('删除端口会同时清掉绑在该端口上的三层接口', () => {
    state().removePort('dev-ont', 'port-ge1');
    const ont = state().world.devices.get('dev-ont')!;
    expect(ont.l3.interfaces.some((itf) => itf.portId === 'port-ge1')).toBe(false);
  });

  it('不允许删掉最后一个端口', () => {
    const pc = state().world.devices.get('dev-pc')!;
    expect(pc.ports.length).toBe(1);
    state().removePort('dev-pc', pc.ports[0]!.id);
    expect(state().world.devices.get('dev-pc')!.ports.length).toBe(1);
    expect(state().toast?.level).toBe('warn');
  });

  it('端口增删可撤销', () => {
    state().addPort('dev-sw', { medium: 'pon' });
    const withPort = state().world.devices.get('dev-sw')!.ports.length;
    state().undo();
    expect(state().world.devices.get('dev-sw')!.ports.length).toBe(withPort - 1);
  });
});

describe('机柜容器（FR-36）', () => {
  const addRack = () => {
    state().addDevice('rack-24u', 100, 100);
    return state().selection.devices[0]!;
  };

  it('上架：写入挂载关系并把设备移动到对应 U 位', () => {
    const rackId = addRack();
    state().mountDevice('dev-srv', rackId);
    const server = state().world.devices.get('dev-srv')!;
    expect(server.mount).toEqual({ rackId, startU: 1 });
    const rack = state().world.devices.get(rackId)!;
    expect(server.x).toBeGreaterThan(rack.x);
    expect(server.y).toBeGreaterThan(rack.y);
  });

  it('多台设备按各自 U 数依次占用 U 位（默认 4U，所以第二台从第 5U 起）', () => {
    const rackId = addRack();
    state().mountDevice('dev-srv', rackId); // 4U → 1–4
    state().mountDevice('dev-sw', rackId); // 4U → 5–8
    expect(state().world.devices.get('dev-srv')!.mount?.startU).toBe(1);
    expect(state().world.devices.get('dev-sw')!.mount?.startU).toBe(5);
  });

  it('机柜移动时柜内设备一起移动（相对位置不变）', () => {
    const rackId = addRack();
    state().mountDevice('dev-srv', rackId);
    const server = state().world.devices.get('dev-srv')!;
    const rack = state().world.devices.get(rackId)!;
    const offset = { x: server.x - rack.x, y: server.y - rack.y };

    state().moveDevices([{ deviceId: rackId, x: rack.x + 200, y: rack.y + 120 }], {
      mergeKey: undefined,
    });

    const after = state().world.devices.get('dev-srv')!;
    const movedRack = state().world.devices.get(rackId)!;
    expect(after.x - movedRack.x).toBe(offset.x);
    expect(after.y - movedRack.y).toBe(offset.y);
  });

  it('把设备拖出机柜会自动下架', () => {
    const rackId = addRack();
    state().mountDevice('dev-srv', rackId);
    state().moveDevices([{ deviceId: 'dev-srv', x: 2000, y: 2000 }], { mergeKey: undefined });
    expect(state().world.devices.get('dev-srv')!.mount).toBeUndefined();
  });

  it('调低高度后放不下的设备自动下架', () => {
    const rackId = addRack();
    state().mountDevice('dev-srv', rackId); // 4U
    state().mountDevice('dev-sw', rackId); // 4U
    state().mountDevice('dev-olt', rackId); // 8U
    expect(state().world.ordered.filter((d) => d.mount?.rackId === rackId)).toHaveLength(3);

    // 机柜降到最小高度 8U：两台 4U 设备装得下，8U 的 OLT 装不下
    state().setRackHeight(rackId, 4); // 会被钳制到最小 8U
    const stillMounted = state().world.ordered.filter((d) => d.mount?.rackId === rackId);
    expect(stillMounted.map((d) => d.id).sort()).toEqual(['dev-srv', 'dev-sw']);
    expect(state().world.devices.get('dev-olt')!.mount).toBeUndefined();
  });

  it('翻转机柜不进入撤销历史（视角切换不是拓扑变更）', () => {
    const rackId = addRack();
    state().flipRack(rackId);
    expect(state().world.devices.get(rackId)!.rack?.flipped).toBe(true);
    // 撤销掉的应当是"添加机柜"，而不是把机柜翻回来
    state().undo();
    expect(state().world.devices.get(rackId)).toBeUndefined();
  });

  it('非机架式设备不能上架', () => {
    const rackId = addRack();
    state().mountDevice('dev-nas', rackId);
    expect(state().world.devices.get('dev-nas')!.mount).toBeUndefined();
    expect(state().toast?.level).toBe('warn');
  });

  it('删除机柜后柜内设备下架但保留在画布上', () => {
    const rackId = addRack();
    state().mountDevice('dev-srv', rackId);
    state().selectOneDevice(rackId);
    state().deleteSelection();
    const server = state().world.devices.get('dev-srv');
    expect(server).toBeDefined();
    expect(server!.mount).toBeUndefined();
  });
});

describe('多 U 设备（FR-39）', () => {
  const addRack = () => {
    state().addDevice('rack-24u', 100, 100);
    return state().selection.devices[0]!;
  };

  it('默认 4U（一张卡片 = 4U），OLT 作为框式设备默认 8U', () => {
    expect(state().world.devices.get('dev-srv')!.rackUnits).toBe(4);
    expect(state().world.devices.get('dev-sw')!.rackUnits).toBe(4);
    expect(state().world.devices.get('dev-olt')!.rackUnits).toBe(8);
  });

  it('后续设备会跳过被 8U 设备占用的 U 位，从第 9U 开始', () => {
    const rackId = addRack();
    state().mountDevice('dev-olt', rackId); // 8U → 1–8
    state().mountDevice('dev-srv', rackId); // 4U → 应从 9U 起
    expect(state().world.devices.get('dev-srv')!.mount?.startU).toBe(9);
  });

  it('把已上架设备从 4U 改成 8U 会重新找一个装得下的位置', () => {
    const rackId = addRack();
    state().mountDevice('dev-srv', rackId); // 4U → 1–4
    state().mountDevice('dev-sw', rackId); // 4U → 5–8
    expect(state().world.devices.get('dev-srv')!.mount?.startU).toBe(1);
    expect(state().world.devices.get('dev-sw')!.mount?.startU).toBe(5);

    state().setDeviceRackUnits('dev-srv', 8);
    const server = state().world.devices.get('dev-srv')!;
    expect(server.rackUnits).toBe(8);
    // 1–4U 放不下 8U，需绕开已占的 5–8U，落到 9U
    expect(server.mount?.startU).toBe(9);
  });

  it('机柜装不下新高度时自动下架并提示', () => {
    state().addDevice('rack-24u', 100, 100);
    const rackId = state().selection.devices[0]!;
    state().setRackHeight(rackId, 8); // 最小 8U 机柜
    state().mountDevice('dev-srv', rackId); // 4U → 占 1–4
    state().setDeviceRackUnits('dev-srv', 12); // 8U 机柜放不下 12U
    const server = state().world.devices.get('dev-srv')!;
    expect(server.rackUnits).toBe(12);
    expect(server.mount).toBeUndefined();
    expect(state().toast?.level).toBe('warn');
  });

  it('未上架设备也能改 U 高（卡片高度随之变化）', () => {
    state().setDeviceRackUnits('dev-olt', 12);
    const olt = state().world.devices.get('dev-olt')!;
    expect(olt.rackUnits).toBe(12);
    expect(olt.mount).toBeUndefined();
  });

  it('U 高钳制在 4–24（面板放不下更小的卡片）', () => {
    state().setDeviceRackUnits('dev-olt', 99);
    expect(state().world.devices.get('dev-olt')!.rackUnits).toBe(24);
    state().setDeviceRackUnits('dev-olt', 1);
    expect(state().world.devices.get('dev-olt')!.rackUnits).toBe(4);
  });

  it('设备翻转切换自身观察面；上架设备的观察面跟随机柜（FR-40）', () => {
    // 未上架：翻转自己
    state().flipDevice('dev-srv');
    expect(state().world.devices.get('dev-srv')!.flipped).toBe(true);
    state().flipDevice('dev-srv');
    expect(state().world.devices.get('dev-srv')!.flipped).toBe(false);

    // 上架后：翻转机柜即翻转柜内设备（设备自身标记不变）
    const rackId = addRack();
    state().mountDevice('dev-srv', rackId);
    state().flipRack(rackId);
    expect(state().world.devices.get(rackId)!.rack?.flipped).toBe(true);
    expect(state().world.devices.get('dev-srv')!.flipped).toBe(false);
  });
});

describe('节点 id 唯一性（FR-45）', () => {
  it('同一毫秒内连续添加同型号设备，id 必须互不相同', () => {
    state().clearScenario();
    const ids: string[] = [];
    for (let i = 0; i < 5; i += 1) {
      state().addDevice('pc-desktop', 100 + i * 40, 100);
      ids.push(state().selection.devices[0]!);
    }
    expect(new Set(ids).size).toBe(5);
    expect(state().world.ordered).toHaveLength(5);
    // world 是 Map，不会互相覆盖
    expect(new Set(state().world.ordered.map((d) => d.id)).size).toBe(5);
  });

  it('连续创建多条连线，id 也互不相同', () => {
    state().clearScenario();
    state().addDevice('switch-8-1g', 100, 100);
    const sw = state().selection.devices[0]!;
    const pcIds: string[] = [];
    for (let i = 0; i < 3; i += 1) {
      state().addDevice('pc-desktop', 400 + i * 200, 100);
      pcIds.push(state().selection.devices[0]!);
    }
    pcIds.forEach((pcId, index) => {
      state().clickPort(sw, `port-ge${index + 1}`);
      state().clickPort(pcId, 'port-ge1');
    });
    const cableIds = state().scenario.cables.map((cable) => cable.id);
    expect(cableIds).toHaveLength(3);
    expect(new Set(cableIds).size).toBe(3);
  });
});

describe('连线标签位置（FR-46）', () => {
  it('patchCable 保存的是弧长比例，拖动整段只记一条历史', () => {
    const cableId = state().scenario.cables[0]!.id;
    const before = state().scenario.cables.find((c) => c.id === cableId)!.labelRatio;

    // 模拟拖动：beginHistory 之后连续多次 patch，undo 应该一步回到原点
    state().beginHistory('调整标签位置');
    for (const ratio of [0.3, 0.2, 0.15]) {
      state().patchCable(cableId, { labelRatio: ratio });
    }
    state().commitHistory();

    expect(state().scenario.cables.find((c) => c.id === cableId)!.labelRatio).toBe(0.15);
    state().undo();
    expect(state().scenario.cables.find((c) => c.id === cableId)!.labelRatio).toBe(before);
    state().redo();
    expect(state().scenario.cables.find((c) => c.id === cableId)!.labelRatio).toBe(0.15);
  });

  it('标签位置是纯展示属性：改动它不改变任何诊断结论', () => {
    const cableId = state().scenario.cables[0]!.id;
    const linksBefore = state().world.links.map((link) => `${link.id}:${link.up}:${link.speedMbps}`);
    state().patchCable(cableId, { labelRatio: 0.1 });
    const linksAfter = state().world.links.map((link) => `${link.id}:${link.up}:${link.speedMbps}`);
    expect(linksAfter).toEqual(linksBefore);
  });

  it('非法比例（越界 / 非数字）在读回时被钳制或回落到默认值', () => {
    expect(clampLabelRatio(0.5)).toBe(0.5);
    expect(clampLabelRatio(-2)).toBe(MIN_LABEL_RATIO);
    expect(clampLabelRatio(7)).toBe(MAX_LABEL_RATIO);
    expect(clampLabelRatio(undefined)).toBe(DEFAULT_LABEL_RATIO);
    expect(clampLabelRatio(Number.NaN)).toBe(DEFAULT_LABEL_RATIO);
  });
});

describe('拖动设备的快速路径（FR-56）', () => {
  it('位置变化不影响任何派生数据：快速路径与完整重建结果一致', () => {
    const before = state().world;
    const linksBefore = before.links.map((l) => `${l.id}:${l.up}:${l.speedMbps}`);
    const addressesBefore = [...before.addresses.entries()]
      .map(([id, list]) => `${id}=${list.map((a) => a.ip).join(',')}`)
      .join('|');

    state().moveDevices([{ deviceId: 'dev-pc', x: 1234, y: 567 }], { label: '移动设备' });
    const after = state().world;

    // 坐标确实改了
    expect(after.devices.get('dev-pc')?.x).toBe(1234);
    // 而派生数据一模一样（这正是"位置可以走快路径"的依据）
    expect(after.links.map((l) => `${l.id}:${l.up}:${l.speedMbps}`)).toEqual(linksBefore);
    expect(
      [...after.addresses.entries()]
        .map(([id, list]) => `${id}=${list.map((a) => a.ip).join(',')}`)
        .join('|'),
    ).toBe(addressesBefore);
  });

  it('快速路径下世界里的设备对象与场景保持同一批引用（否则画布会画旧坐标）', () => {
    state().moveDevices([{ deviceId: 'dev-nas', x: 800, y: 900 }], { label: '移动设备' });
    const current = state();
    const fromWorld = current.world.devices.get('dev-nas');
    const fromScenario = current.scenario.devices.find((d) => d.id === 'dev-nas');
    expect(fromWorld).toBe(fromScenario);
    expect(fromWorld?.x).toBe(800);
  });

  it('拖动事务提交后落盘一次，撤销能回到拖动前', () => {
    const originX = state().scenario.devices.find((d) => d.id === 'dev-pc')!.x;
    state().beginHistory('移动设备');
    state().moveDevices([{ deviceId: 'dev-pc', x: originX + 40, y: 200 }], { label: '移动设备' });
    state().moveDevices([{ deviceId: 'dev-pc', x: originX + 80, y: 240 }], { label: '移动设备' });
    state().commitHistory();
    expect(state().scenario.devices.find((d) => d.id === 'dev-pc')!.x).toBe(originX + 80);
    state().undo();
    expect(state().scenario.devices.find((d) => d.id === 'dev-pc')!.x).toBe(originX);
  });
});

describe('预置场景载入（FR-54）', () => {
  it('载入会把整个场景换掉、清空选择与历史，并写入存档', () => {
    state().loadPreset('datacenter');
    const after = state();
    expect(after.scenario.name).toContain('机房机柜');
    expect(after.selection.devices).toHaveLength(0);
    expect(after.selection.cables).toHaveLength(0);
    expect(after.linkDraft).toBeNull();
    // 换场景是一次"重新开始"：不能撤销回上一个场景
    expect(after.history.canUndo).toBe(false);
    expect(after.scenario.devices.length).toBeGreaterThan(8);
  });

  it('每个预置场景都能载入，且载入后世界与场景一致', () => {
    for (const key of ['home', 'office', 'datacenter', 'ftth', 'campus']) {
      state().loadPreset(key);
      const current = state();
      expect(current.world.ordered).toHaveLength(current.scenario.devices.length);
      expect(current.world.links).toHaveLength(current.scenario.cables.length);
    }
  });

  it('未知 key 不会破坏当前场景，只给一条警告', () => {
    state().loadPreset('office');
    const before = state().scenario;
    state().loadPreset('nope-not-a-preset');
    expect(state().scenario).toBe(before);
    expect(state().toast?.level).toBe('warn');
  });
});

describe('网格吸附（FR-37）', () => {
  it('开启吸附时新设备落在 8 单位网格上', () => {
    state().setSnapEnabled(true);
    state().addDevice('pc-desktop', 103, 507);
    // ordered 按 id 排序，所以用"刚添加后被选中的那台"来断言
    const device = state().world.devices.get(state().selection.devices[0]!)!;
    expect(device.x % 8).toBe(0);
    expect(device.y % 8).toBe(0);
  });

  it('关闭吸附时保留原始落点', () => {
    state().setSnapEnabled(false);
    state().addDevice('pc-desktop', 103, 507);
    const device = state().world.devices.get(state().selection.devices[0]!)!;
    expect(device.x).toBe(103);
    expect(device.y).toBe(507);
    state().setSnapEnabled(true);
  });
});

describe('链路聚合开关（FR-66）', () => {
  const bondedIds = () =>
    state()
      .scenario.cables.filter((cable) => cable.bonded)
      .map((cable) => cable.id)
      .sort();

  it('勾选一次就把「同一对设备之间」的所有线缆标成聚合，并且只记一条历史', () => {
    state().loadPreset('loop');
    expect(bondedIds()).toEqual([]);
    expect(state().world.loops).toHaveLength(3);

    state().setBonded('cbl-redundant-1', true);

    // 聚合是"一对设备之间的组"：同对端的另一根必须一起标上
    expect(bondedIds()).toEqual(['cbl-redundant-1', 'cbl-redundant-2']);
    // 双上行聚合成一条逻辑链路 → 少一处环（另外两处是自环跳线与无线中继）
    expect(state().world.loops).toHaveLength(2);
    // 不会误伤别的链路（别的线缆一根都没被标上）
    expect(state().scenario.cables.find((cable) => cable.id === 'cbl-core-a')?.bonded).toBeUndefined();
    expect(bondedIds()).toHaveLength(2);

    // 一次撤销回到"三处环"的原始状态
    state().undo();
    expect(bondedIds()).toEqual([]);
    expect(state().world.loops).toHaveLength(3);
  });

  it('解除聚合会把整组标记清掉，不会留下单成员聚合', () => {
    state().loadPreset('loop');
    state().setBonded('cbl-redundant-2', true);
    expect(bondedIds()).toEqual(['cbl-redundant-1', 'cbl-redundant-2']);

    state().setBonded('cbl-redundant-2', false);
    expect(bondedIds()).toEqual([]);
    expect(state().world.loops).toHaveLength(3);
  });

  it('聚合不改变可达性：办公段到服务器段依然通', () => {
    state().loadPreset('loop');
    state().setBonded('cbl-redundant-1', true);
    expect(state().world.loops).toHaveLength(2);
    state().setDiagSrc('dev-pc1');
    state().setDiagDst('192.168.20.10');
    state().runDiag('ping');
    expect(state().diag.result?.ok).toBe(true);
  });
});

describe('侧栏布局与命令菜单（FR-69 / FR-70 / FR-71）', () => {
  const layout = () => state().uiLayout;

  it('拖侧栏宽度：改的是使用偏好，不进拓扑的撤销栈（落盘由端到端验证）', () => {
    state().setSidebarWidth('left', 300);
    expect(layout().leftWidth).toBe(300);
    expect(state().history.canUndo).toBe(false);
  });

  it('宽度被夹在合法区间内（存档/脚本直接写入也安全）', () => {
    state().setSidebarWidth('left', 10);
    expect(layout().leftWidth).toBeGreaterThanOrEqual(180);
    state().setSidebarWidth('left', 100000);
    expect(layout().leftWidth).toBeLessThanOrEqual(560);
  });

  it('页面可以在本侧栏内换位，也可以换到另一侧栏', () => {
    state().moveCard('tree', 'left', 0);
    expect(layout().left[0]).toBe('tree');

    state().moveCard('tree', 'right', 0);
    expect(layout().right[0]).toBe('tree');
    expect(layout().left).not.toContain('tree');

    // 页面不会重复、也不会丢（登记的 7 页一个都不能少）
    const all = [...layout().left, ...layout().right];
    expect(new Set(all).size).toBe(all.length);
    // 登记表新增了「场景对比」，这里按登记表长度断言（不再写死 4）
    expect(all).toHaveLength(layout().left.length + layout().right.length);
    expect(all).toHaveLength(8);
  });

  it('最近页是左栏第三页：默认顺序、切换、换位与跨栏搬运都按页签处理', () => {
    state().resetLayout();
    expect(layout().left).toEqual(['palette', 'tree', 'recent']);

    state().setActiveTab('recent');
    expect(layout().activeLeft).toBe('recent');

    // 同侧换位：选中的页签保持选中
    state().moveCard('recent', 'left', 0);
    expect(layout().left).toEqual(['recent', 'palette', 'tree']);
    expect(layout().activeLeft).toBe('recent');

    // 跨栏搬运：选中的页面在新一侧继续选中，原侧落回第一页
    state().moveCard('recent', 'right', 0);
    expect(layout().right[0]).toBe('recent');
    expect(layout().left).not.toContain('recent');
    expect(layout().activeRight).toBe('recent');
    expect(layout().activeLeft).toBe('palette');

    state().resetLayout();
    expect(layout().left).toEqual(['palette', 'tree', 'recent']);
    expect(layout().activeLeft).toBe('palette');
  });

  it('矩阵页是右栏独立页签：默认顺序、切换与重置都包含它', () => {
    state().resetLayout();
    expect(layout().right).toEqual(['inspector', 'diagnostics', 'matrix', 'diff', 'exam']);
    state().setActiveTab('matrix');
    expect(layout().activeRight).toBe('matrix');
    state().moveCard('matrix', 'left', 0);
    expect(layout().left[0]).toBe('matrix');
    expect(layout().activeLeft).toBe('matrix');
    expect(layout().right).not.toContain('matrix');
    state().resetLayout();
    expect(layout().right).toEqual(['inspector', 'diagnostics', 'matrix', 'diff', 'exam']);
    expect(layout().activeRight).toBe('inspector');
  });

  it('折叠状态可切换（右栏堆叠面板）；默认只有场景对比收起', () => {
    expect(layout().collapsed).toEqual({ diff: true, exam: true });
    state().toggleCardCollapsed('diagnostics');
    expect(layout().collapsed['diagnostics']).toBe(true);
    state().toggleCardCollapsed('diagnostics');
    expect(layout().collapsed['diagnostics']).toBeUndefined();
  });

  it('左侧栏页签：默认停在设备目录，切换后记住，且只接受左栏里真实存在的页面', () => {
    // 上一个用例把节点树搬到右栏了：先回到默认布局，用例之间不互相依赖
    state().resetLayout();
    expect(layout().activeLeft).toBe('palette');
    state().setActiveTab('tree');
    expect(layout().activeLeft).toBe('tree');
    // 搬到右栏的页面不能再被选中（它已经不在左栏里了）
    state().setActiveTab('palette');
    state().moveCard('palette', 'right', 0);
    state().setActiveTab('palette');
    expect(layout().activeLeft).not.toBe('palette');
    expect(layout().left).toContain(layout().activeLeft);
  });

  it('右侧栏页签：默认停在检查器，setActiveTab 同时处理左右两侧且互不影响', () => {
    state().resetLayout();
    expect(layout().activeRight).toBe('inspector');

    state().setActiveTab('diagnostics');
    expect(layout().activeRight).toBe('diagnostics');
    expect(layout().activeLeft).toBe('palette');

    state().setActiveTab('tree');
    expect(layout().activeLeft).toBe('tree');
    expect(layout().activeRight).toBe('diagnostics');

    // 不在任何一侧的页面被忽略（不能把选中项写成不存在的页面）
    state().setActiveTab('nope');
    expect(layout().activeLeft).toBe('tree');
    expect(layout().activeRight).toBe('diagnostics');
  });

  it('moveCard：选中的页面搬到另一侧时在新一侧继续选中；被搬空的一侧落回兜底页', () => {
    state().resetLayout();

    // 右栏选中的诊断搬到左栏 → 左栏选中诊断，右栏回到默认检查器
    state().setActiveTab('diagnostics');
    state().moveCard('diagnostics', 'left', layout().left.length);
    expect(layout().left).toContain('diagnostics');
    expect(layout().activeLeft).toBe('diagnostics');
    expect(layout().activeRight).toBe('inspector');

    // 再把选中的诊断搬回右栏 → 右栏选中诊断，左栏落回第一页
    state().setActiveTab('diagnostics');
    state().moveCard('diagnostics', 'right', 0);
    expect(layout().right[0]).toBe('diagnostics');
    expect(layout().activeRight).toBe('diagnostics');
    expect(layout().left).toContain(layout().activeLeft);
    expect(layout().activeLeft).not.toBe('diagnostics');

    // 把右栏选中的检查器搬走 → 右栏不再有检查器，选中项退到右栏第一页
    state().setActiveTab('inspector');
    state().moveCard('inspector', 'left', 0);
    expect(layout().right).not.toContain('inspector');
    expect(layout().right).toContain(layout().activeRight);
    expect(layout().activeRight).not.toBe('inspector');

    // 同侧换位不改变选中项
    state().resetLayout();
    state().setActiveTab('exam');
    state().moveCard('exam', 'right', 0);
    expect(layout().right[0]).toBe('exam');
    expect(layout().activeRight).toBe('exam');
  });

  it('分割比例以权重形式保存（FR-60 的行为被推广）', () => {
    state().setCardWeights({ inspector: 3, diagnostics: 1 });
    expect(layout().weights).toEqual({ inspector: 3, diagnostics: 1 });
    // 其余卡片仍保留自己的权重（只改被拖的那一对）
    state().setCardWeights({ inspector: 1.1, diagnostics: 1.4 });
    expect(layout().weights['inspector']).toBe(1.1);
  });

  it('重置布局：页面顺序、选中页签与折叠回到默认，宽度保留（宽度是当前窗口下的体感）', () => {
    state().setSidebarWidth('left', 320);
    state().moveCard('tree', 'right', 0);
    state().toggleCardCollapsed('tree');
    state().setActiveTab('diagnostics');
    state().resetLayout();
    expect(layout().right).toEqual(['inspector', 'diagnostics', 'matrix', 'diff', 'exam']);
    expect(layout().left).toEqual(['palette', 'tree', 'recent']);
    expect(layout().activeLeft).toBe('palette');
    expect(layout().activeRight).toBe('inspector');
    // 重置回默认布局：场景对比恢复默认折叠
    expect(layout().collapsed).toEqual({ diff: true, exam: true });
    expect(layout().leftWidth).toBe(320);
  });

  it('拖拽现场状态：begin / target / end 三步，落点为空时不改布局', () => {
    expect(state().draggingCard).toBeNull();
    state().beginCardDrag('tree', 'left');
    expect(state().draggingCard).toEqual({ cardId: 'tree', side: 'left' });
    state().setCardDropTarget({ side: 'right', index: 1 });
    expect(state().cardDropTarget).toEqual({ side: 'right', index: 1 });
    state().endCardDrag();
    expect(state().draggingCard).toBeNull();
    expect(state().cardDropTarget).toBeNull();
  });

  it('命令菜单：打开 / 关闭 / 切换（Ctrl+Shift+P 走的是切换语义）', () => {
    expect(state().paletteOpen).toBe(false);
    state().openPalette();
    expect(state().paletteOpen).toBe(true);
    state().togglePalette();
    expect(state().paletteOpen).toBe(false);
    state().togglePalette();
    expect(state().paletteOpen).toBe(true);
    state().closePalette();
    expect(state().paletteOpen).toBe(false);
  });
});

describe('最近设备（「最近」页）', () => {
  const recent = () => state().uiLayout.recentDevices;

  beforeEach(() => {
    state().resetLayout();
    state().clearRecentDevices();
  });

  it('默认没有记录；选中设备按最近优先记录，再次查看会提到最前而不是重复追加', () => {
    expect(recent()).toEqual([]);
    state().selectOneDevice('dev-pc');
    state().selectOneDevice('dev-nas');
    state().selectOneDevice('dev-sw');
    expect(recent()).toEqual(['dev-sw', 'dev-nas', 'dev-pc']);

    state().selectOneDevice('dev-pc');
    expect(recent()).toEqual(['dev-pc', 'dev-sw', 'dev-nas']);
    expect(new Set(recent()).size).toBe(recent().length);
  });

  it('多选按点选顺序记录（最后点选的排最前）；端口选择也算查看', () => {
    state().selectOneDevice('dev-pc');
    state().toggleDevice('dev-nas');
    state().toggleDevice('dev-srv');
    expect(recent()).toEqual(['dev-srv', 'dev-nas', 'dev-pc']);

    const port = state().world.devices.get('dev-pc')?.ports[0];
    expect(port).toBeDefined();
    state().selectPort('dev-pc', port!.id);
    expect(recent()).toEqual(['dev-pc', 'dev-srv', 'dev-nas']);
    // 端口选择本身不改"设备"选中集合（只是端口）
    expect(state().selection.devices).toEqual([]);
  });

  it('清空选择 / 只选线缆 / 选 null 都不改最近记录', () => {
    state().selectOneDevice('dev-pc');
    state().selectOneDevice('dev-nas');
    expect(recent()).toEqual(['dev-nas', 'dev-pc']);

    state().clearSelection();
    expect(recent()).toEqual(['dev-nas', 'dev-pc']);

    state().selectOneCable('cbl-sw-pc');
    expect(recent()).toEqual(['dev-nas', 'dev-pc']);

    state().selectOneDevice(null);
    expect(recent()).toEqual(['dev-nas', 'dev-pc']);
  });

  it('最近记录属于使用偏好：不进撤销历史、不改拓扑、也不改选择集', () => {
    const scenarioBefore = state().scenario;
    expect(state().history.canUndo).toBe(false);
    state().selectOneDevice('dev-pc');
    expect(state().scenario).toBe(scenarioBefore);
    expect(state().history.canUndo).toBe(false);
    expect(state().selection.devices).toEqual(['dev-pc']);

    state().clearRecentDevices();
    expect(recent()).toEqual([]);
    expect(state().scenario).toBe(scenarioBefore);
    expect(state().history.canUndo).toBe(false);
    expect(state().selection.devices).toEqual(['dev-pc']);
  });

  it('最近记录上限 12 台：继续查看新设备会丢掉最旧的那台', () => {
    // 家庭场景只有 10 台设备：先加 3 台凑够 13 台
    const known = new Set(state().scenario.devices.map((device) => device.id));
    for (let i = 0; i < 3; i += 1) {
      state().addDevice('pc-desktop', 100 + i * 40, 900);
    }
    const added = state().scenario.devices
      .filter((device) => !known.has(device.id))
      .map((device) => device.id);
    expect(added).toHaveLength(3);

    const ids = state().scenario.devices.map((device) => device.id);
    expect(ids.length).toBeGreaterThanOrEqual(13);
    for (const id of ids.slice(0, 13)) state().selectOneDevice(id);

    expect(recent()).toHaveLength(12);
    expect(recent()[0]).toBe(ids[12]);
    expect(recent()).not.toContain(ids[0]);
    // 最新在前、旧的依次靠后
    expect(recent()[1]).toBe(ids[11]);
  });

  it('删除设备后自动从最近记录剔除，其余设备的顺序保留', () => {
    state().selectOneDevice('dev-pc');
    state().selectOneDevice('dev-nas');
    state().selectOneDevice('dev-sw');
    state().selectOneDevice('dev-pc');
    expect(recent()).toEqual(['dev-pc', 'dev-sw', 'dev-nas']);

    state().deleteSelection();
    expect(state().world.devices.has('dev-pc')).toBe(false);
    expect(recent()).toEqual(['dev-sw', 'dev-nas']);
    expect(state().selection.devices).toEqual([]);
  });

  it('换预置 / 导入 / 清空拓扑时剔除已不存在的设备，仍存在的记录保留', () => {
    state().selectOneDevice('dev-pc');
    state().selectOneDevice('dev-nas');
    expect(recent()).toEqual(['dev-nas', 'dev-pc']);

    // 换到办公网：没有 dev-pc，但仍有 dev-nas → 只剔除 dev-pc
    state().loadPreset('office');
    expect(recent()).toEqual(['dev-nas']);

    // 在办公网记录两台新设备
    state().selectOneDevice('dev-rack');
    state().selectOneDevice('dev-printer');
    expect(recent()).toEqual(['dev-printer', 'dev-rack', 'dev-nas']);

    // 导入只保留 dev-printer 的场景：其余记录被剔除
    const imported = JSON.parse(state().exportJson());
    imported.devices = imported.devices.filter(
      (device: { id: string }) => device.id === 'dev-printer',
    );
    imported.cables = [];
    expect(state().importJson(JSON.stringify(imported))).toBeNull();
    expect(recent()).toEqual(['dev-printer']);

    // 清空拓扑：最近记录随之清空（没有设备可列）
    state().clearScenario();
    expect(recent()).toEqual([]);
  });

  it('换预置场景后，若记录仍在场景里就保持原顺序（不清空历史）', () => {
    state().selectOneDevice('dev-pc');
    state().selectOneDevice('dev-nas');
    state().loadPreset('office');
    // dev-pc 不在办公网、dev-nas 在 → 剩下 dev-nas
    expect(recent()).toEqual(['dev-nas']);
    // 再回家庭场景：dev-nas 仍在，记录继续保留
    state().loadPreset('home');
    expect(recent()).toEqual(['dev-nas']);
  });

  it('重置布局保留最近记录（最近记录不是布局）', () => {
    state().selectOneDevice('dev-pc');
    state().moveCard('recent', 'right', 0);
    state().resetLayout();
    expect(state().uiLayout.left).toEqual(['palette', 'tree', 'recent']);
    expect(recent()).toEqual(['dev-pc']);
  });
});

describe('全页设置的状态（FR-87 重构）', () => {
  beforeEach(() => {
    state().closeSettings();
  });

  it('默认关闭且分类是外观；openSettings() 打开到默认分类「外观」', () => {
    expect(state().settingsOpen).toBe(false);
    expect(state().settingsSection).toBe('appearance');
    expect(DEFAULT_SETTINGS_SECTION).toBe('appearance');
    state().openSettings();
    expect(state().settingsOpen).toBe(true);
    expect(state().settingsSection).toBe('appearance');
  });

  it('openSettings(section) 可直接打开指定分类（命令 / 菜单入口用）', () => {
    state().openSettings('shortcuts');
    expect(state().settingsOpen).toBe(true);
    expect(state().settingsSection).toBe('shortcuts');
    state().closeSettings();
    state().openSettings('about');
    expect(state().settingsOpen).toBe(true);
    expect(state().settingsSection).toBe('about');
  });

  it('setSettingsSection 只切分类，不改变打开状态，也不会把页面关掉', () => {
    state().openSettings();
    state().setSettingsSection('interaction');
    expect(state().settingsOpen).toBe(true);
    expect(state().settingsSection).toBe('interaction');
    state().setSettingsSection('general');
    expect(state().settingsOpen).toBe(true);
    expect(state().settingsSection).toBe('general');
  });

  it('closeSettings 关闭页面并把分类复位：再次打开仍回到默认「外观」', () => {
    state().openSettings('about');
    state().closeSettings();
    expect(state().settingsOpen).toBe(false);
    expect(state().settingsSection).toBe('appearance');
    state().openSettings();
    expect(state().settingsSection).toBe('appearance');
  });

  it('打开 / 切换 / 关闭设置页不改用户偏好、拓扑与撤销历史', () => {
    state().setAppearance({ skin: 'b2-rackface', mode: 'dark' });
    state().setWirelessAnimation({ mode: 'unified', style: 'ripple' });
    const settingsBefore = state().settings;
    const scenarioBefore = state().scenario;
    state().openSettings('general');
    state().setSettingsSection('about');
    state().closeSettings();
    expect(state().settings).toBe(settingsBefore);
    expect(state().scenario).toBe(scenarioBefore);

    expect(state().history.canUndo).toBe(false);
    state().resetSettings();
  });
});

/* ────────────────────────────── 3D 空间（Issue #12） ────────────────────────────── */

/** 安装一个最小 localStorage 替身，验证持久化；结束后恢复原状（Node 下通常没有 localStorage） */
function installFakeStorage(): { map: Map<string, string>; restore: () => void } {
  const original = (globalThis as { localStorage?: Storage }).localStorage;
  const map = new Map<string, string>();
  const fake = {
    getItem: (key: string) => map.get(key) ?? null,
    setItem: (key: string, value: string) => {
      map.set(key, String(value));
    },
    removeItem: (key: string) => {
      map.delete(key);
    },
    clear: () => map.clear(),
    key: (index: number) => [...map.keys()][index] ?? null,
    get length() {
      return map.size;
    },
  } as Storage;
  Object.defineProperty(globalThis, 'localStorage', {
    value: fake,
    configurable: true,
    writable: true,
  });
  return {
    map,
    restore: () => {
      if (original === undefined) Reflect.deleteProperty(globalThis, 'localStorage');
      else {
        Object.defineProperty(globalThis, 'localStorage', {
          value: original,
          configurable: true,
          writable: true,
        });
      }
    },
  };
}

const savedScenario = (map: Map<string, string>) =>
  JSON.parse(map.get(SCENARIO_STORAGE_KEY) ?? 'null') as {
    site?: { version: number; walls: unknown[]; obstacles: unknown[] };
  };

describe('3D 空间的状态与编辑（Issue #12）', () => {
  // home 预置现在自带 3D 站点（D-82）；这一组测试关注“从没有 site 开始”的编辑语义，
  // 所以先重置到 home 再去掉 site（保留设备与拓扑）。
  const resetToNoSite = () => {
    state().resetScenario();
    state().loadScenario({ ...state().scenario, site: undefined });
  };

  beforeEach(() => {
    resetToNoSite();
    state().closeSite();
  });

  it('openSite 一次性物化缺失的 3D 落位，不重建 2D World / 不改 updatedAt / 不记历史；closeSite 只切换', () => {
    expect(state().siteOpen).toBe(false);
    expect(state().scenario.site).toBeUndefined();
    const updatedAt = state().scenario.updatedAt;
    const deviceIds = state().scenario.devices.map((device) => device.id).sort();
    state().openSite();
    expect(state().siteOpen).toBe(true);
    expect(Object.keys(state().scenario.site!.devicePlacements ?? {}).sort()).toEqual(deviceIds);
    expect(state().world.scenario).toBe(state().scenario);
    expect(state().scenario.updatedAt).toBe(updatedAt);
    expect(state().history.canUndo).toBe(false);
    const scenarioAfterOpen = state().scenario;
    state().closeSite();
    expect(state().siteOpen).toBe(false);
    expect(state().scenario).toBe(scenarioAfterOpen);
    expect(state().history.canUndo).toBe(false);
  });

  it('首次编辑自动补 emptySite：加墙用默认材质/高度/厚度，id 为 site-wall-N 且唯一', () => {
    expect(state().scenario.site).toBeUndefined();
    const beforeWorld = state().world;
    const updatedAt = state().scenario.updatedAt;

    const first = state().addSiteWall({ x: 0, z: 0 }, { x: 3, z: 0 });
    expect(first).toBe('site-wall-1');
    const site = state().scenario.site!;
    expect(site.version).toBe(1);
    expect(site.walls).toHaveLength(1);
    expect(site.walls[0]).toEqual({
      id: 'site-wall-1',
      a: { x: 0, z: 0 },
      b: { x: 3, z: 0 },
      heightM: SITE_DEFAULT_WALL_HEIGHT_M,
      thicknessM: SITE_DEFAULT_WALL_THICKNESS_M,
      material: 'drywall',
    });

    // 空间编辑不重建世界：设备索引原样复用，只把 world.scenario 指向新场景
    const afterWorld = state().world;
    expect(afterWorld.devices).toBe(beforeWorld.devices);
    expect(afterWorld.scenario).toBe(state().scenario);
    expect(afterWorld.scenario.site).toBe(site);
    // 空间层不参与 2D 推演：不改 updatedAt，避免把 2D 诊断结果误标为"已过期"
    expect(state().scenario.updatedAt).toBe(updatedAt);

    const second = state().addSiteWall({ x: 0, z: 0 }, { x: 0, z: 2 });
    expect(second).toBe('site-wall-2');
    expect(state().scenario.site!.walls.map((wall) => wall.id)).toEqual([
      'site-wall-1',
      'site-wall-2',
    ]);
  });

  it('过短的墙 / 非有限坐标被拒绝，不产生 site 与历史', () => {
    expect(state().addSiteWall({ x: 0, z: 0 }, { x: 0.05, z: 0 })).toBeNull();
    expect(state().scenario.site).toBeUndefined();
    expect(state().history.canUndo).toBe(false);

    expect(state().addSiteWall({ x: Number.NaN, z: 0 }, { x: 1, z: 0 })).toBeNull();
    expect(state().scenario.site).toBeUndefined();
    expect(state().history.canUndo).toBe(false);
    expect(state().toast?.level).toBe('warn');
  });

  it('加障碍物：尺寸取草稿，高度/材质取 SITE_OBSTACLE_DEFAULTS，id 为 site-obstacle-N', () => {
    const wallId = state().addSiteWall({ x: 0, z: 0 }, { x: 4, z: 0 });
    expect(wallId).toBe('site-wall-1');

    const first = state().addSiteObstacle({ kind: 'rack', x: 2, z: 3, widthM: 1.2, depthM: 0.9 });
    const second = state().addSiteObstacle({ kind: 'shelf', x: 1, z: 1, widthM: 2, depthM: 0.6 });
    expect(first).toBe('site-obstacle-1');
    expect(second).toBe('site-obstacle-2');

    const rack = state().scenario.site!.obstacles[0]!;
    expect(rack).toEqual({
      id: 'site-obstacle-1',
      kind: 'rack',
      x: 2,
      z: 3,
      widthM: 1.2,
      depthM: 0.9,
      heightM: SITE_OBSTACLE_DEFAULTS.rack.heightM,
      material: SITE_OBSTACLE_DEFAULTS.rack.material,
    });
    expect(state().scenario.site!.obstacles[1]).toMatchObject({
      kind: 'shelf',
      widthM: 2,
      depthM: 0.6,
      heightM: SITE_OBSTACLE_DEFAULTS.shelf.heightM,
      material: SITE_OBSTACLE_DEFAULTS.shelf.material,
    });

    // 非法尺寸不写入
    const before = state().scenario;
    expect(state().addSiteObstacle({ kind: 'rack', x: 0, z: 0, widthM: 0, depthM: 1 })).toBeNull();
    expect(state().scenario).toBe(before);
  });

  it('修改墙体材质/高度/厚度可撤销、重做；非法材质被忽略', () => {
    const id = state().addSiteWall({ x: 0, z: 0 }, { x: 3, z: 0 })!;
    state().updateSiteWall(id, { material: 'brick' });
    expect(state().scenario.site!.walls[0]!.material).toBe('brick');

    state().updateSiteWall(id, { heightM: 4.2, thicknessM: 0.3 });
    expect(state().scenario.site!.walls[0]).toMatchObject({
      material: 'brick',
      heightM: 4.2,
      thicknessM: 0.3,
    });

    // 非法材质不会把墙改成非法值
    state().updateSiteWall(id, { material: 'unobtainium' as never });
    expect(state().scenario.site!.walls[0]!.material).toBe('brick');

    state().undo(); // 撤销高度/厚度调整
    expect(state().scenario.site!.walls[0]).toMatchObject({
      material: 'brick',
      heightM: SITE_DEFAULT_WALL_HEIGHT_M,
      thicknessM: SITE_DEFAULT_WALL_THICKNESS_M,
    });
    state().undo(); // 撤销材质
    expect(state().scenario.site!.walls[0]!.material).toBe('drywall');
    state().redo();
    expect(state().scenario.site!.walls[0]!.material).toBe('brick');
  });

  it('修改障碍物材质/尺寸可撤销；越界尺寸被钳制', () => {
    const id = state().addSiteObstacle({ kind: 'rack', x: 2, z: 3, widthM: 0.8, depthM: 0.8 })!;
    state().updateSiteObstacle(id, { material: 'wood' });
    expect(state().scenario.site!.obstacles[0]!.material).toBe('wood');

    state().updateSiteObstacle(id, { widthM: 1.5, heightM: 1.0, depthM: -3 });
    expect(state().scenario.site!.obstacles[0]).toMatchObject({
      material: 'wood',
      widthM: 1.5,
      heightM: 1.0,
      depthM: 0.05,
    });

    state().undo();
    expect(state().scenario.site!.obstacles[0]).toMatchObject({
      material: 'wood',
      widthM: 0.8,
      heightM: SITE_OBSTACLE_DEFAULTS.rack.heightM,
    });
    state().undo();
    expect(state().scenario.site!.obstacles[0]!.material).toBe(
      SITE_OBSTACLE_DEFAULTS.rack.material,
    );
    state().redo();
    expect(state().scenario.site!.obstacles[0]!.material).toBe('wood');
  });

  it('删除选中的墙 / 障碍物可撤销、重做', () => {
    const wallId = state().addSiteWall({ x: 0, z: 0 }, { x: 4, z: 0 })!;
    const obstacleId = state().addSiteObstacle({
      kind: 'shelf',
      x: 2,
      z: 2,
      widthM: 2,
      depthM: 0.6,
    })!;

    state().removeSiteElement('wall', wallId);
    expect(state().scenario.site!.walls).toEqual([]);
    expect(state().scenario.site!.obstacles).toHaveLength(1);
    state().undo();
    expect(state().scenario.site!.walls).toHaveLength(1);
    expect(state().scenario.site!.obstacles).toHaveLength(1);
    state().redo();
    expect(state().scenario.site!.walls).toEqual([]);

    state().removeSiteElement('obstacle', obstacleId);
    expect(state().scenario.site!.obstacles).toEqual([]);
    state().undo();
    expect(state().scenario.site!.obstacles).toHaveLength(1);

    // 删除不存在的元素不会新增历史
    const historyLabel = state().history.undoLabel;
    state().removeSiteElement('wall', 'site-wall-999');
    expect(state().history.undoLabel).toBe(historyLabel);
  });

  it('应用模板替换整个空间层并记入历史（可撤销/重做），且不重建世界', () => {
    state().addSiteWall({ x: 0, z: 0 }, { x: 2, z: 0 });
    const beforeWorld = state().world;
    const office = buildSiteTemplate('office');
    state().applySiteTemplate(office, siteTemplateByKey('office').name);
    expect(state().scenario.site?.walls).toEqual(office.walls);
    expect(state().scenario.site?.obstacles).toEqual(office.obstacles);
    expect(Object.keys(state().scenario.site?.devicePlacements ?? {}).sort()).toEqual(
      state().scenario.devices.map((device) => device.id).sort(),
    );
    expect(state().world.devices).toBe(beforeWorld.devices);
    expect(state().world.scenario).toBe(state().scenario);
    expect(state().history.undoLabel).toContain('办公室');

    state().undo();
    expect(state().scenario.site!.walls).toHaveLength(1);
    expect(state().scenario.site!.obstacles).toHaveLength(0);
    state().redo();
    expect(state().scenario.site?.walls).toEqual(office.walls);
    expect(state().scenario.site?.obstacles).toEqual(office.obstacles);

    // 首次应用空模板也会初始化 site；撤销后回到"没有 site"的原始状态
    resetToNoSite();
    expect(state().scenario.site).toBeUndefined();
    state().applySiteTemplate(buildSiteTemplate('empty'), siteTemplateByKey('empty').name);
    expect(state().scenario.site).toMatchObject({ version: 1, walls: [], obstacles: [] });
    expect(Object.keys(state().scenario.site!.devicePlacements ?? {})).toHaveLength(
      state().scenario.devices.length,
    );
    state().undo();
    expect(state().scenario.site).toBeUndefined();
  });

  it('内置预置的 devicePlacements 经空间编辑 / 撤销 / 导出后保留', () => {
    state().resetScenario(); // home 自带 site + devicePlacements
    const placements = state().scenario.site?.devicePlacements;
    expect(Object.keys(placements ?? {}).length).toBeGreaterThan(0);
    const before = structuredClone(placements);

    state().addSiteWall({ x: 0, z: 0 }, { x: 2, z: 0 });
    expect(state().scenario.site?.devicePlacements).toEqual(before);
    state().undo();
    expect(state().scenario.site?.devicePlacements).toEqual(before);
    state().redo();
    expect(state().scenario.site?.devicePlacements).toEqual(before);
    expect(JSON.parse(state().exportJson()).site.devicePlacements).toEqual(before);
  });

  it('位置独立：2D 拖动不改 3D 落位；3D 移动不改 2D x/y', () => {
    resetToNoSite();
    state().openSite(); // 从当前 2D 位置一次性物化 placements
    const target = state().scenario.devices.find((device) => device.id === 'dev-pc')!;
    const placementBefore = { ...state().scenario.site!.devicePlacements![target.id] };
    const xBefore = target.x;
    const yBefore = target.y;

    state().moveDevices(
      [{ deviceId: target.id, x: xBefore + 40, y: yBefore + 20 }],
      { label: '移动设备' },
    );
    expect(state().scenario.devices.find((device) => device.id === 'dev-pc')!.x).toBe(xBefore + 40);
    expect(state().scenario.site!.devicePlacements![target.id]).toEqual(placementBefore);

    state().moveSiteDevice('dev-pc', { x: 9.5, z: 7.25 });
    const moved = state().scenario.devices.find((device) => device.id === 'dev-pc')!;
    expect(moved.x).toBe(xBefore + 40);
    expect(moved.y).toBe(yBefore + 20);
    expect(state().scenario.site!.devicePlacements!['dev-pc']).toEqual({
      ...placementBefore,
      x: 9.5,
      z: 7.25,
    });
  });

  it('逻辑拓扑变化同步落位：2D 新增设备自动补 3D 落位；删除设备级联清 placement 与线缆', () => {
    resetToNoSite();
    state().openSite();
    const beforeIds = new Set(state().scenario.devices.map((device) => device.id));
    state().addDevice('ap', 123, 456);
    const added = state().scenario.devices.find((device) => !beforeIds.has(device.id))!;
    expect(added).toBeDefined();
    expect(Object.keys(state().scenario.site!.devicePlacements ?? {})).toContain(added.id);

    // 删除一台带线缆的设备：设备与线缆都从逻辑层消失，placement 同步剔除
    const victimId = state().scenario.cables[0]!.a.deviceId;
    const cablesBefore = state().scenario.cables.length;
    state().deleteSiteDevice(victimId);
    expect(state().scenario.devices.some((device) => device.id === victimId)).toBe(false);
    expect(state().scenario.site!.devicePlacements![victimId]).toBeUndefined();
    expect(state().scenario.cables.length).toBeLessThan(cablesBefore);
    expect(
      state().scenario.cables.some(
        (cable) => cable.a.deviceId === victimId || cable.b.deviceId === victimId,
      ),
    ).toBe(false);
  });

  it('空间层拓扑 → 逻辑层：3D 新增设备进入逻辑设备集合，2D 布局位置不按 3D 坐标反推；3D 删除同步移除', () => {
    resetToNoSite();
    state().openSite();
    const beforeCount = state().scenario.devices.length;
    const id = state().addSiteDevice('pc-laptop', { x: 8.5, z: 3.25 });
    expect(id).toBeTruthy();
    expect(state().scenario.devices.length).toBe(beforeCount + 1);
    const added = state().scenario.devices.find((device) => device.id === id)!;
    expect(state().scenario.site!.devicePlacements![id!]).toEqual({ x: 8.5, z: 3.25 });
    // 2D 位置是独立默认槽位，不是 3D 坐标 × 20
    expect(added.x).not.toBe(170);
    expect(added.y).not.toBe(65);
    const xBefore = added.x;
    const yBefore = added.y;
    state().moveSiteDevice(id!, { x: 5.25, z: 4.5 });
    expect(state().scenario.devices.find((device) => device.id === id)!.x).toBe(xBefore);
    expect(state().scenario.devices.find((device) => device.id === id)!.y).toBe(yBefore);

    state().deleteSiteDevice(id!);
    expect(state().scenario.devices.some((device) => device.id === id)).toBe(false);
    expect(state().scenario.site!.devicePlacements![id!]).toBeUndefined();
  });

  it('空间编辑自动落盘 localStorage；撤销/模板/导入导出都带上 site', () => {
    const { map, restore } = installFakeStorage();
    try {
      state().addSiteWall({ x: 0, z: 0 }, { x: 5, z: 0 });
      expect(savedScenario(map).site?.walls).toHaveLength(1);

      state().undo();
      expect(savedScenario(map).site).toBeUndefined();

      const house = buildSiteTemplate('house');
      state().applySiteTemplate(house, siteTemplateByKey('house').name);
      expect(savedScenario(map).site?.walls).toHaveLength(house.walls.length);
      expect(savedScenario(map).site?.obstacles).toHaveLength(house.obstacles.length);

      // 导出 JSON 含 site（含物化落位）；清空后导入回来仍保留（schema 校验通过）
      const exported = state().exportJson();
      const exportedSite = JSON.parse(exported).site;
      expect(exportedSite.walls).toEqual(house.walls);
      expect(exportedSite.obstacles).toEqual(house.obstacles);
      expect(Object.keys(exportedSite.devicePlacements ?? {})).toHaveLength(
        state().scenario.devices.length,
      );
      state().clearScenario();
      expect(state().scenario.site).toBeUndefined();
      expect(state().importJson(exported)).toBeNull();
      expect(state().scenario.site).toEqual(exportedSite);
    } finally {
      restore();
    }
  });
});
