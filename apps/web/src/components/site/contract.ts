/**
 * 3D 空间工作区（Issue #12）共享契约：shell / 3D 画布 / 测试都按这里对接。
 * 画布只负责 Three.js 渲染与指针交互，不读取 store；shell 负责状态、持久化与信号面板。
 * 设备在平面视图可选中/拖动落位（onMoveDevice）与点击放置（onAddDevice）；
 * 设备落位是空间层坐标，单向由这里写入 devicePlacements，不改 2D 布局。
 */
import type {
  Cable,
  Site,
  SiteObstacleKind,
  SitePoint,
} from '@toposmith/schema';
import type { SiteWirelessPath, World } from '@toposmith/anvil';

export type SiteViewMode = 'plan' | '3d';
export type SiteTool = 'select' | 'wall' | 'shelf' | 'rack' | 'block' | 'device';

export interface SiteSelection {
  kind: 'wall' | 'obstacle' | 'device';
  id: string;
}

/** 画布回调：一次拖拽完成后的落点（米；障碍物 rect 的 x/z 是中心）。 */
export interface SiteObstacleDraft {
  kind: SiteObstacleKind;
  x: number;
  z: number;
  widthM: number;
  depthM: number;
}

export interface SiteSceneProps {
  site: Site;
  world: World;
  cables: Cable[];
  /** 引擎算好的无线路径（用于 3D 波束与着色）；无链路时为空数组 */
  paths: SiteWirelessPath[];
  view: SiteViewMode;
  tool: SiteTool;
  selected: SiteSelection | null;
  showSignals: boolean;
  /** 平面模式：指针拖拽完成 → 新墙段；3D 模式不触发 */
  onAddWall: (a: SitePoint, b: SitePoint) => void;
  onAddObstacle: (draft: SiteObstacleDraft) => void;
  /** 平面模式：设备工具点击放置 → 落点（米）；模板由 shell 决定 */
  onAddDevice: (point: SitePoint) => void;
  /** 平面模式：拖动设备 → 新的 3D 落位（只改空间层坐标，不改 2D 布局） */
  onMoveDevice: (deviceId: string, point: SitePoint) => void;
  onSelect: (selection: SiteSelection | null) => void;
}

/** 3D 场景的默认空空间，供工作区与测试共用（不依赖 store）。 */
export function emptySelection(): SiteSelection | null {
  return null;
}
