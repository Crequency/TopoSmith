/**
 * 程序化设备 3D 模型（Three.js 低模，零外部资源）。
 *
 * 每个模型 key 对应一个可辨认的低模：由 Box / Cylinder / Sphere / Torus 等基础几何体
 * 拼装，颜色来自调用方传入的设备类型色 + 当前皮肤调色板（SitePalette），
 * 在浅色 / 深色皮肤下都能读。模型坐标单位为米，与 Site 空间一致。
 *
 * ── 签名与锚点约定 ──
 *   buildDeviceModel(key, color, palette): THREE.Group
 *   · color 通常传 palette.device[device.kind]；模型主色由它派生（基色 / 暗部 / 高光）。
 *   · palette 提供中性件（金属、屏幕、LED、强调色）与明暗模式判断。
 *   · 绝大多数模型的锚点在**底面中心**（几何体全部在 y ≥ 0；AP 是吊顶安装，
 *     锚点在吊顶面、盘体向下伸约 0.2m）。高度 / 向下延伸 / 标签建议高度见
 *     DEVICE_MODEL_METRICS，调用方据此决定摆放与标签位置。
 *
 * ── 释放（与 SiteScene.disposeObject 的配合）──
 *   · 几何体与材质都**不跨模型共享**：每次 buildDeviceModel 新建自己的缓存，
 *     只在同一个 Group 内复用（例如一排相同尺寸的端口共用一份 BoxGeometry）。
 *   · 因此按 SiteScene 现有的遍历方式（对每个 mesh 调 geometry.dispose() 与
 *     material.dispose()）即可完整释放；同一 Group 内共享的几何体 / 材质可能被
 *     重复 dispose，Three.js 的 dispose 是幂等的（只派发 dispose 事件），安全。
 *   · 不要跨设备复用返回值，也不要从模块级缓存里拿几何体 / 材质。
 *
 * ── 材质 ──
 *   全部是 MeshStandardMaterial（无贴图、无外部资源）；LED 用小球的 emissive 表示。
 *   单个模型材质数经缓存后约 5–10 个，不随端口数量线性增长。
 */
import * as THREE from 'three';
import type { DeviceModelKey } from './device-model-key';
import { opaqueCssColor, type SitePalette } from './site-palette';

export { DEVICE_MODEL_KEYS, DEVICE_MODEL_LABELS, deviceModelKey } from './device-model-key';
export type { DeviceModelKey } from './device-model-key';

const FALLBACK_COLOR = '#64748b';
const BLACK = new THREE.Color('#000000');
const WHITE = new THREE.Color('#ffffff');
const SCREEN_COLOR = '#0b1220';
const DARK_TRIM = '#0f172a';

/** 模型度量（相对锚点，米）：供 SiteScene 摆标签、取景与校验防呆 */
export interface DeviceModelMetrics {
  /** 模型最高点相对锚点的 y（米） */
  heightM: number;
  /** 模型最低点相对锚点的 y（米；≤ 0，全部模型向下不超过 0.5m） */
  minY: number;
  /** 建议的 CSS2D 标签高度（相对锚点，米） */
  labelOffsetY: number;
  /** 水平外接圆半径（米） */
  radiusM: number;
  /** 锚点语义：bottom = 底面中心；ceiling = 吊顶安装面（模型向下挂） */
  origin: 'bottom' | 'ceiling';
}

export const DEVICE_MODEL_METRICS: Record<DeviceModelKey, DeviceModelMetrics> = {
  cloud: { heightM: 0.54, minY: 0.0, labelOffsetY: 0.8, radiusM: 0.46, origin: 'bottom' },
  olt: { heightM: 0.46, minY: 0.0, labelOffsetY: 0.74, radiusM: 0.47, origin: 'bottom' },
  ont: { heightM: 0.55, minY: 0.0, labelOffsetY: 0.8, radiusM: 0.23, origin: 'bottom' },
  router: { heightM: 0.52, minY: 0.03, labelOffsetY: 0.78, radiusM: 0.29, origin: 'bottom' },
  switch: { heightM: 0.12, minY: 0.02, labelOffsetY: 0.38, radiusM: 0.38, origin: 'bottom' },
  rack: { heightM: 1.36, minY: 0.0, labelOffsetY: 1.64, radiusM: 0.49, origin: 'bottom' },
  'rack-server': { heightM: 0.17, minY: 0.0, labelOffsetY: 0.42, radiusM: 0.36, origin: 'bottom' },
  desktop: { heightM: 0.43, minY: 0.0, labelOffsetY: 0.7, radiusM: 0.39, origin: 'bottom' },
  laptop: { heightM: 0.3, minY: 0.0, labelOffsetY: 0.56, radiusM: 0.26, origin: 'bottom' },
  tablet: { heightM: 0.42, minY: 0.0, labelOffsetY: 0.68, radiusM: 0.21, origin: 'bottom' },
  phone: { heightM: 0.24, minY: 0.0, labelOffsetY: 0.46, radiusM: 0.11, origin: 'bottom' },
  printer: { heightM: 0.42, minY: 0.0, labelOffsetY: 0.68, radiusM: 0.31, origin: 'bottom' },
  nas: { heightM: 0.39, minY: 0.0, labelOffsetY: 0.64, radiusM: 0.26, origin: 'bottom' },
  camera: { heightM: 0.31, minY: 0.0, labelOffsetY: 0.57, radiusM: 0.18, origin: 'bottom' },
  ap: { heightM: 0.0, minY: -0.2, labelOffsetY: 0.22, radiusM: 0.28, origin: 'ceiling' },
  'base-station-4g': { heightM: 1.72, minY: 0.0, labelOffsetY: 1.96, radiusM: 0.26, origin: 'bottom' },
  'base-station-5g': { heightM: 1.72, minY: 0.0, labelOffsetY: 1.96, radiusM: 0.29, origin: 'bottom' },
  iot: { heightM: 0.36, minY: 0.0, labelOffsetY: 0.6, radiusM: 0.14, origin: 'bottom' },
  generic: { heightM: 0.33, minY: 0.0, labelOffsetY: 0.58, radiusM: 0.26, origin: 'bottom' },
};

/** 建议的标签高度（相对设备锚点，米）；等价于 DEVICE_MODEL_METRICS[key].labelOffsetY */
export function deviceModelLabelOffsetY(key: DeviceModelKey): number {
  return DEVICE_MODEL_METRICS[key].labelOffsetY;
}

/* ────────────────────────────── 构建工具 ────────────────────────────── */

interface Rotation {
  rx?: number;
  ry?: number;
  rz?: number;
}

interface MaterialSpec {
  color: string;
  roughness?: number;
  metalness?: number;
  emissive?: string;
  emissiveIntensity?: number;
  transparent?: boolean;
  opacity?: number;
  depthWrite?: boolean;
}

interface SphereOpts extends Rotation {
  widthSegments?: number;
  heightSegments?: number;
  sx?: number;
  sy?: number;
  sz?: number;
}

interface TorusOpts extends Rotation {
  radialSegments?: number;
  tubularSegments?: number;
}

function applyTransform(obj: THREE.Object3D, x: number, y: number, z: number, rot?: Rotation): void {
  obj.position.set(x, y, z);
  if (!rot) return;
  if (rot.rx) obj.rotation.x = rot.rx;
  if (rot.ry) obj.rotation.y = rot.ry;
  if (rot.rz) obj.rotation.z = rot.rz;
}

function safeColor(value: string | undefined): string {
  return opaqueCssColor(value ?? '', FALLBACK_COLOR);
}

/** 单个模型专用的构建工具：几何体 / 材质只在本次构建内缓存，不跨模型共享 */
class ModelKit {
  readonly group = new THREE.Group();
  readonly palette: SitePalette;
  readonly bodyColor: string;
  readonly bodyDark: string;
  readonly bodyLight: string;
  private readonly materials = new Map<string, THREE.MeshStandardMaterial>();
  private readonly geometries = new Map<string, THREE.BufferGeometry>();

  constructor(color: string, palette: SitePalette) {
    this.palette = palette;
    const base = new THREE.Color(safeColor(color));
    this.bodyColor = '#' + base.getHexString();
    this.bodyDark = '#' + base.clone().lerp(BLACK, 0.42).getHexString();
    this.bodyLight = '#' + base.clone().lerp(WHITE, 0.32).getHexString();
  }

  get bodySpec(): MaterialSpec {
    return { color: this.bodyColor, roughness: 0.55, metalness: 0.22 };
  }
  get bodyDarkSpec(): MaterialSpec {
    return { color: this.bodyDark, roughness: 0.62, metalness: 0.26 };
  }
  get bodyLightSpec(): MaterialSpec {
    return { color: this.bodyLight, roughness: 0.5, metalness: 0.16 };
  }
  get metalSpec(): MaterialSpec {
    return { color: safeColor(this.palette.inkMuted), roughness: 0.35, metalness: 0.78 };
  }
  get darkSpec(): MaterialSpec {
    return { color: DARK_TRIM, roughness: 0.7, metalness: 0.12 };
  }
  get screenSpec(): MaterialSpec {
    return {
      color: SCREEN_COLOR,
      roughness: 0.25,
      metalness: 0.1,
      emissive: safeColor(this.palette.accent),
      emissiveIntensity: 0.18,
    };
  }
  get paperSpec(): MaterialSpec {
    return { color: this.palette.mode === 'dark' ? '#e2e8f0' : '#ffffff', roughness: 0.9, metalness: 0.0 };
  }
  get glassSpec(): MaterialSpec {
    return {
      color: safeColor(this.palette.accent),
      roughness: 0.08,
      metalness: 0.05,
      transparent: true,
      opacity: 0.2,
      depthWrite: false,
    };
  }
  /** 发光强调色（LED 条 / 面板条），intensity 控制自发光强度 */
  accentSpec(intensity = 0.6): MaterialSpec {
    const color = safeColor(this.palette.accent);
    return { color, roughness: 0.4, metalness: 0.2, emissive: color, emissiveIntensity: intensity };
  }

  private material(spec: MaterialSpec): THREE.MeshStandardMaterial {
    const key = [
      spec.color,
      spec.roughness ?? 0.6,
      spec.metalness ?? 0.15,
      spec.emissive ?? '',
      spec.emissiveIntensity ?? 0,
      spec.transparent ? 1 : 0,
      spec.opacity ?? 1,
      spec.depthWrite === false ? 0 : 1,
    ].join('|');
    let material = this.materials.get(key);
    if (!material) {
      material = new THREE.MeshStandardMaterial({
        color: spec.color,
        roughness: spec.roughness ?? 0.6,
        metalness: spec.metalness ?? 0.15,
      });
      if (spec.emissive) {
        material.emissive.set(spec.emissive);
        material.emissiveIntensity = spec.emissiveIntensity ?? 1;
      }
      if (spec.transparent) {
        material.transparent = true;
        material.opacity = spec.opacity ?? 1;
        material.depthWrite = spec.depthWrite ?? true;
      }
      this.materials.set(key, material);
    }
    return material;
  }

  private geometry<T extends THREE.BufferGeometry>(key: string, make: () => T): T {
    let geo = this.geometries.get(key);
    if (!geo) {
      geo = make();
      this.geometries.set(key, geo);
    }
    return geo as T;
  }

  /** 子组：用于倾斜的屏幕盖板 / 面板天线等需要整体旋转的部件 */
  subgroup(parent: THREE.Object3D, x = 0, y = 0, z = 0, rot?: Rotation): THREE.Group {
    const group = new THREE.Group();
    applyTransform(group, x, y, z, rot);
    parent.add(group);
    return group;
  }

  box(
    parent: THREE.Object3D,
    width: number,
    height: number,
    depth: number,
    x: number,
    y: number,
    z: number,
    spec: MaterialSpec,
    rot?: Rotation,
  ): THREE.Mesh {
    const geometry = this.geometry(`box:${width}:${height}:${depth}`, () => new THREE.BoxGeometry(width, height, depth));
    const mesh = new THREE.Mesh(geometry, this.material(spec));
    applyTransform(mesh, x, y, z, rot);
    parent.add(mesh);
    return mesh;
  }

  cyl(
    parent: THREE.Object3D,
    radiusTop: number,
    radiusBottom: number,
    height: number,
    x: number,
    y: number,
    z: number,
    spec: MaterialSpec,
    rot?: Rotation,
    radialSegments = 16,
  ): THREE.Mesh {
    const geometry = this.geometry(
      `cyl:${radiusTop}:${radiusBottom}:${height}:${radialSegments}`,
      () => new THREE.CylinderGeometry(radiusTop, radiusBottom, height, radialSegments),
    );
    const mesh = new THREE.Mesh(geometry, this.material(spec));
    applyTransform(mesh, x, y, z, rot);
    parent.add(mesh);
    return mesh;
  }

  sphere(
    parent: THREE.Object3D,
    radius: number,
    x: number,
    y: number,
    z: number,
    spec: MaterialSpec,
    opts: SphereOpts = {},
  ): THREE.Mesh {
    const widthSegments = opts.widthSegments ?? 14;
    const heightSegments = opts.heightSegments ?? 10;
    const geometry = this.geometry(
      `sphere:${radius}:${widthSegments}:${heightSegments}`,
      () => new THREE.SphereGeometry(radius, widthSegments, heightSegments),
    );
    const mesh = new THREE.Mesh(geometry, this.material(spec));
    applyTransform(mesh, x, y, z, opts);
    mesh.scale.set(opts.sx ?? 1, opts.sy ?? 1, opts.sz ?? 1);
    parent.add(mesh);
    return mesh;
  }

  torus(
    parent: THREE.Object3D,
    radius: number,
    tube: number,
    x: number,
    y: number,
    z: number,
    spec: MaterialSpec,
    opts: TorusOpts = {},
  ): THREE.Mesh {
    const radialSegments = opts.radialSegments ?? 8;
    const tubularSegments = opts.tubularSegments ?? 28;
    const geometry = this.geometry(
      `torus:${radius}:${tube}:${radialSegments}:${tubularSegments}`,
      () => new THREE.TorusGeometry(radius, tube, radialSegments, tubularSegments),
    );
    const mesh = new THREE.Mesh(geometry, this.material(spec));
    applyTransform(mesh, x, y, z, opts);
    parent.add(mesh);
    return mesh;
  }

  /** 自发光小 LED 点 */
  led(parent: THREE.Object3D, x: number, y: number, z: number, color: string, size = 0.012): THREE.Mesh {
    const c = safeColor(color);
    return this.sphere(
      parent,
      size,
      x,
      y,
      z,
      { color: c, emissive: c, emissiveIntensity: 2.4, roughness: 0.3, metalness: 0.1 },
      { widthSegments: 8, heightSegments: 6 },
    );
  }
}

type ModelBuilder = (kit: ModelKit) => void;

/* ────────────────────────────── 网络设备 ────────────────────────────── */

/** 云：一团低模球体 + 发光数据节点 */
function buildCloud(k: ModelKit): void {
  const g = k.group;
  k.sphere(g, 0.24, 0, 0.26, 0, k.bodySpec, { widthSegments: 16, heightSegments: 12 });
  k.sphere(g, 0.18, -0.26, 0.24, 0.02, k.bodySpec, { widthSegments: 12, heightSegments: 8 });
  k.sphere(g, 0.19, 0.26, 0.23, -0.02, k.bodySpec, { widthSegments: 12, heightSegments: 8 });
  k.sphere(g, 0.15, -0.13, 0.37, 0.02, k.bodyLightSpec, { widthSegments: 12, heightSegments: 8 });
  k.sphere(g, 0.16, 0.13, 0.36, 0, k.bodyLightSpec, { widthSegments: 12, heightSegments: 8 });
  // 正面的发光节点：表达「云里跑着服务」，也在深色底上留出识别点
  k.led(g, -0.13, 0.23, 0.21, k.palette.accent, 0.024);
  k.led(g, 0.02, 0.2, 0.245, k.palette.path, 0.024);
  k.led(g, 0.15, 0.26, 0.19, k.palette.accent, 0.022);
}

/** OLT：框式机箱 + 5 块业务板卡 + 上联模块 + 状态灯 */
function buildOlt(k: ModelKit): void {
  const g = k.group;
  k.box(g, 0.78, 0.05, 0.48, 0, 0.025, 0, k.bodyDarkSpec); // 底座
  k.box(g, 0.74, 0.4, 0.44, 0, 0.25, 0, k.bodySpec); // 机箱
  k.box(g, 0.68, 0.04, 0.012, 0, 0.43, 0.226, k.bodyLightSpec); // 顶部面板条
  // 板卡插槽：深色凹槽 + 5 块卡面
  k.box(g, 0.66, 0.27, 0.012, 0, 0.24, 0.221, k.darkSpec);
  for (let i = 0; i < 5; i += 1) {
    const x = -0.24 + i * 0.12;
    k.box(g, 0.1, 0.23, 0.018, x, 0.245, 0.23, i % 2 === 0 ? k.bodyDarkSpec : k.bodyLightSpec);
    k.box(g, 0.06, 0.012, 0.008, x, 0.34, 0.242, k.darkSpec); // 拉手槽
    k.led(g, x + 0.03, 0.16, 0.242, i === 2 ? k.palette.warning : k.palette.path, 0.009);
  }
  // 右侧上联模块 + 状态灯列
  k.box(g, 0.08, 0.07, 0.03, 0.31, 0.14, 0.235, k.metalSpec);
  k.led(g, 0.32, 0.36, 0.235, k.palette.accent, 0.011);
  k.led(g, 0.32, 0.31, 0.235, k.palette.path, 0.011);
  k.led(g, 0.32, 0.26, 0.235, k.palette.path, 0.011);
  // 顶盖散热槽
  for (let i = 0; i < 3; i += 1) {
    k.box(g, 0.48, 0.006, 0.02, 0, 0.452, -0.1 + i * 0.1, k.darkSpec);
  }
}

/** 光猫：小盒子 + 2 根天线 + 端口 + LED */
function buildOnt(k: ModelKit): void {
  const g = k.group;
  k.box(g, 0.34, 0.17, 0.24, 0, 0.115, 0, k.bodySpec); // 机身（底 0.03，顶 0.20）
  k.box(g, 0.32, 0.012, 0.22, 0, 0.206, 0, k.bodyLightSpec); // 顶盖
  k.box(g, 0.28, 0.085, 0.012, 0, 0.12, 0.123, k.darkSpec); // 前面板
  for (let i = 0; i < 4; i += 1) {
    k.box(g, 0.036, 0.032, 0.014, -0.095 + i * 0.048, 0.115, 0.128, k.screenSpec); // RJ45
  }
  k.led(g, 0.105, 0.155, 0.127, k.palette.accent, 0.01); // 电源
  k.led(g, 0.135, 0.155, 0.127, k.palette.path, 0.01); // 链路
  k.led(g, 0.12, 0.085, 0.127, k.palette.warning, 0.009); // PON
  // 天线：从机身顶部后缘伸出，略微外倾
  for (const side of [-1, 1]) {
    k.cyl(g, 0.018, 0.02, 0.03, side * 0.11, 0.225, -0.08, k.bodyDarkSpec, undefined, 10);
    k.cyl(g, 0.009, 0.014, 0.32, side * 0.115, 0.4, -0.08, k.bodyDarkSpec, { rz: -side * 0.12 }, 10);
  }
}

/** 路由器：扁平机身 + 4 根天线 + 状态灯 */
function buildRouter(k: ModelKit): void {
  const g = k.group;
  k.box(g, 0.44, 0.13, 0.28, 0, 0.095, 0, k.bodySpec); // 底 0.03，顶 0.16
  k.box(g, 0.36, 0.008, 0.08, 0, 0.164, -0.03, k.bodyDarkSpec); // 顶部散热条
  k.box(g, 0.38, 0.06, 0.012, 0, 0.1, 0.142, k.darkSpec); // 前面板
  const ledColors = [k.palette.accent, k.palette.path, k.palette.path, k.palette.warning];
  for (let i = 0; i < 4; i += 1) {
    k.led(g, -0.15 + i * 0.05, 0.1, 0.151, ledColors[i]!, 0.01);
  }
  // 4 根天线：机身后缘，向两侧 / 后方微倾
  for (let i = 0; i < 4; i += 1) {
    const x = -0.16 + i * 0.106;
    const tilt = i < 2 ? 0.14 : -0.14;
    k.box(g, 0.034, 0.03, 0.034, x, 0.17, -0.11, k.bodyDarkSpec); // 铰链座
    k.cyl(g, 0.009, 0.014, 0.34, x, 0.335, -0.115, k.bodyDarkSpec, { rz: tilt, rx: -0.08 }, 10);
  }
}

/** 交换机：扁平机身 + 一排电口 + 2 个 SFP + 每口链路灯 */
function buildSwitch(k: ModelKit): void {
  const g = k.group;
  k.box(g, 0.66, 0.09, 0.3, 0, 0.07, 0, k.bodySpec); // 底 0.025，顶 0.115
  // 机架耳
  k.box(g, 0.04, 0.09, 0.13, -0.35, 0.07, 0.08, k.bodyDarkSpec);
  k.box(g, 0.04, 0.09, 0.13, 0.35, 0.07, 0.08, k.bodyDarkSpec);
  k.box(g, 0.56, 0.065, 0.012, 0, 0.075, 0.153, k.darkSpec); // 前面板
  for (let i = 0; i < 10; i += 1) {
    const x = -0.235 + i * 0.042;
    k.box(g, 0.03, 0.032, 0.014, x, 0.062, 0.159, k.screenSpec); // RJ45
    k.led(g, x, 0.098, 0.159, i < 8 ? k.palette.path : k.palette.accent, 0.0065);
  }
  // 2 个 SFP 光口
  k.box(g, 0.05, 0.046, 0.016, 0.21, 0.072, 0.159, k.metalSpec);
  k.box(g, 0.05, 0.046, 0.016, 0.27, 0.072, 0.159, k.metalSpec);
  k.led(g, 0.21, 0.102, 0.16, k.palette.accent, 0.0065);
  k.led(g, 0.27, 0.102, 0.16, k.palette.path, 0.0065);
  // 顶盖散热槽
  for (let i = 0; i < 3; i += 1) {
    k.box(g, 0.36, 0.005, 0.014, 0, 0.118, -0.08 + i * 0.06, k.bodyDarkSpec);
  }
}

/* ────────────────────────────── 机柜 / 服务器 ────────────────────────────── */

/** 机柜：四角立柱 + 侧 / 背板 + 前方玻璃门（可见内部服务器面板） */
function buildRack(k: ModelKit): void {
  const g = k.group;
  k.box(g, 0.66, 0.06, 0.66, 0, 0.03, 0, k.bodyDarkSpec); // 底座
  // 四角立柱（底 0.06 → 顶 1.32）
  for (const x of [-0.3, 0.3]) {
    for (const z of [-0.3, 0.3]) {
      k.box(g, 0.05, 1.26, 0.05, x, 0.69, z, k.bodySpec);
    }
  }
  k.box(g, 0.68, 0.05, 0.68, 0, 1.335, 0, k.bodySpec); // 顶盖（顶 1.36）
  // 侧板 / 背板
  k.box(g, 0.02, 1.2, 0.56, -0.305, 0.69, 0, k.bodyDarkSpec);
  k.box(g, 0.02, 1.2, 0.56, 0.305, 0.69, 0, k.bodyDarkSpec);
  k.box(g, 0.56, 1.2, 0.02, 0, 0.69, -0.305, k.bodyDarkSpec);
  // 内部设备面板（透过玻璃可见）
  for (let i = 0; i < 5; i += 1) {
    const y = 0.28 + i * 0.2;
    k.box(g, 0.5, 0.12, 0.03, 0, y, 0.255, i % 2 === 0 ? k.bodyDarkSpec : k.bodyLightSpec);
    k.box(g, 0.46, 0.028, 0.01, 0, y + 0.03, 0.274, k.darkSpec); // 面板槽
    const ledColors = [k.palette.path, k.palette.path, k.palette.accent, k.palette.warning];
    for (let j = 0; j < 4; j += 1) {
      k.led(g, -0.19 + j * 0.045, y - 0.03, 0.276, ledColors[j]!, 0.0075);
    }
  }
  // 玻璃门 + 门框横梁 + 把手
  k.box(g, 0.54, 1.18, 0.016, 0, 0.69, 0.315, k.glassSpec);
  k.box(g, 0.56, 0.03, 0.028, 0, 0.08, 0.315, k.bodyDarkSpec);
  k.box(g, 0.56, 0.03, 0.028, 0, 1.3, 0.315, k.bodyDarkSpec);
  k.box(g, 0.024, 0.2, 0.03, 0.24, 0.72, 0.33, k.metalSpec);
}

/** 机架式服务器：1U 机箱 + 4 个硬盘位 + 散热格栅 + 机架耳 */
function buildRackServer(k: ModelKit): void {
  const g = k.group;
  k.box(g, 0.6, 0.16, 0.42, 0, 0.08, 0, k.bodySpec); // 底 0，顶 0.16
  k.box(g, 0.58, 0.01, 0.38, 0, 0.165, 0, k.bodyLightSpec);
  // 机架耳（左右各一）
  k.box(g, 0.04, 0.17, 0.025, -0.32, 0.085, 0.2, k.bodyDarkSpec);
  k.box(g, 0.04, 0.17, 0.025, 0.32, 0.085, 0.2, k.bodyDarkSpec);
  // 4 个热插拔硬盘位
  for (let i = 0; i < 4; i += 1) {
    const x = -0.24 + i * 0.072;
    k.box(g, 0.062, 0.11, 0.014, x, 0.085, 0.214, k.bodyDarkSpec);
    k.box(g, 0.04, 0.014, 0.008, x, 0.045, 0.223, k.bodyLightSpec); // 拉手
    k.led(g, x + 0.015, 0.122, 0.223, k.palette.path, 0.007);
  }
  // 右侧散热格栅
  for (let i = 0; i < 5; i += 1) {
    k.box(g, 0.17, 0.009, 0.01, 0.17, 0.04 + i * 0.02, 0.214, k.darkSpec);
  }
  k.led(g, 0.27, 0.125, 0.216, k.palette.accent, 0.008);
  k.led(g, 0.25, 0.125, 0.216, k.palette.warning, 0.008);
}

/* ────────────────────────────── 终端 ────────────────────────────── */

/** 台式机：显示器 + 立式机箱 */
function buildDesktop(k: ModelKit): void {
  const g = k.group;
  // 显示器（左）
  k.box(g, 0.22, 0.025, 0.16, -0.13, 0.0125, 0.02, k.bodyDarkSpec); // 底座
  k.box(g, 0.05, 0.14, 0.04, -0.13, 0.095, -0.01, k.bodyDarkSpec); // 支架颈
  k.box(g, 0.42, 0.28, 0.035, -0.13, 0.28, 0, k.bodySpec); // 外壳（0.14–0.42）
  k.box(g, 0.38, 0.24, 0.008, -0.13, 0.28, 0.022, k.screenSpec); // 屏幕
  k.led(g, -0.13, 0.425, 0.018, k.palette.accent, 0.007); // 摄像头
  // 立式机箱（右）
  k.box(g, 0.16, 0.4, 0.34, 0.25, 0.2, 0, k.bodySpec); // 0–0.4
  k.box(g, 0.13, 0.3, 0.012, 0.25, 0.21, 0.171, k.darkSpec); // 前面板
  k.box(g, 0.09, 0.012, 0.008, 0.25, 0.31, 0.181, k.metalSpec); // 光驱位
  k.box(g, 0.09, 0.012, 0.008, 0.25, 0.28, 0.181, k.metalSpec);
  k.led(g, 0.25, 0.36, 0.18, k.palette.accent, 0.011); // 电源
  k.led(g, 0.2, 0.36, 0.18, k.palette.path, 0.008);
  for (let i = 0; i < 3; i += 1) {
    k.box(g, 0.1, 0.005, 0.02, 0.25, 0.402, -0.1 + i * 0.1, k.darkSpec); // 顶盖散热
  }
}

/** 笔记本：键盘底座 + 后倾打开的屏幕盖 */
function buildLaptop(k: ModelKit): void {
  const g = k.group;
  k.box(g, 0.44, 0.024, 0.32, 0, 0.012, 0.02, k.bodySpec); // 底座（0–0.024）
  k.box(g, 0.34, 0.007, 0.16, 0, 0.028, -0.01, k.darkSpec); // 键盘区
  k.box(g, 0.12, 0.006, 0.07, 0, 0.027, 0.115, k.bodyDarkSpec); // 触控板
  k.box(g, 0.42, 0.02, 0.02, 0, 0.028, -0.15, k.bodyDarkSpec); // 转轴
  // 屏幕盖：以转轴为原点后倾约 16°
  const lid = k.subgroup(g, 0, 0.036, -0.15, { rx: -0.28 });
  k.box(lid, 0.42, 0.27, 0.016, 0, 0.135, 0, k.bodySpec);
  k.box(lid, 0.38, 0.23, 0.005, 0, 0.135, 0.0105, k.screenSpec);
  k.led(lid, 0, 0.266, 0.011, k.palette.accent, 0.0055);
}

/** 平板：后倾的薄板 + 支架，屏幕比手机大 */
function buildTablet(k: ModelKit): void {
  const g = k.group;
  const slab = k.subgroup(g, 0, 0.02, 0.04, { rx: -0.3 });
  k.box(slab, 0.3, 0.4, 0.018, 0, 0.2, 0, k.bodySpec);
  k.box(slab, 0.27, 0.36, 0.005, 0, 0.2, 0.0115, k.screenSpec);
  k.led(slab, 0, 0.385, 0.0145, k.palette.accent, 0.006); // 前摄
  k.box(slab, 0.05, 0.05, 0.01, 0.1, 0.36, -0.014, k.bodyDarkSpec); // 后摄模组
  // 支架底座 + 背部支撑
  k.box(g, 0.2, 0.02, 0.14, 0, 0.01, 0.05, k.bodyDarkSpec);
  k.box(g, 0.06, 0.15, 0.025, 0, 0.085, -0.025, k.bodyDarkSpec, { rx: 0.38 });
}

/** 手机：竖立在迷你底座上的薄板 + 后摄模组 */
function buildPhone(k: ModelKit): void {
  const g = k.group;
  k.box(g, 0.14, 0.018, 0.09, 0, 0.009, 0.03, k.bodyDarkSpec); // 底座
  const slab = k.subgroup(g, 0, 0.018, 0.03, { rx: -0.22 });
  k.box(slab, 0.12, 0.22, 0.016, 0, 0.11, 0, k.bodySpec);
  k.box(slab, 0.104, 0.2, 0.004, 0, 0.11, 0.0105, k.screenSpec);
  k.box(slab, 0.035, 0.035, 0.008, -0.035, 0.19, -0.011, k.bodyDarkSpec); // 后摄模组
  k.led(slab, -0.035, 0.19, -0.016, k.palette.accent, 0.006);
  k.box(slab, 0.04, 0.006, 0.004, 0, 0.212, 0.0125, k.darkSpec); // 听筒
}

/** 打印机：机身 + 扫描盖 + 进纸 / 出纸托盘 + 控制面板 */
function buildPrinter(k: ModelKit): void {
  const g = k.group;
  k.box(g, 0.48, 0.24, 0.38, 0, 0.15, 0, k.bodySpec); // 底 0.03，顶 0.27
  k.box(g, 0.44, 0.035, 0.34, 0, 0.2875, 0, k.bodyLightSpec); // 扫描盖
  // 顶部进纸：纸叠 + 托架
  k.box(g, 0.3, 0.02, 0.02, 0, 0.315, -0.155, k.darkSpec);
  k.box(g, 0.26, 0.07, 0.14, 0, 0.35, -0.1, k.paperSpec, { rx: -0.12 });
  // 前方出纸托盘 + 纸
  k.box(g, 0.34, 0.02, 0.16, 0, 0.1, 0.26, k.darkSpec);
  k.box(g, 0.24, 0.006, 0.14, 0, 0.113, 0.27, k.paperSpec);
  k.box(g, 0.3, 0.06, 0.012, 0, 0.15, 0.192, k.darkSpec); // 出纸口
  // 控制面板（前面板左上方）
  k.box(g, 0.16, 0.06, 0.02, 0.13, 0.25, 0.185, k.darkSpec);
  k.box(g, 0.07, 0.036, 0.006, 0.1, 0.25, 0.197, k.screenSpec);
  k.led(g, 0.2, 0.25, 0.197, k.palette.path, 0.009);
  k.led(g, 0.185, 0.25, 0.197, k.palette.warning, 0.007);
  // 底部脚垫
  for (const x of [-0.19, 0.19]) {
    for (const z of [-0.14, 0.14]) {
      k.cyl(g, 0.022, 0.022, 0.02, x, 0.01, z, k.darkSpec, undefined, 10);
    }
  }
}

/* ────────────────────────────── 嵌入式 / 无线 ────────────────────────────── */

/** NAS：4 盘位塔式机箱，前面板 4 个竖插硬盘位 + 状态灯 */
function buildNas(k: ModelKit): void {
  const g = k.group;
  k.box(g, 0.34, 0.36, 0.3, 0, 0.2, 0, k.bodySpec); // 底 0.02，顶 0.38
  // 4 个竖插盘位
  for (let i = 0; i < 4; i += 1) {
    const x = -0.105 + i * 0.07;
    k.box(g, 0.06, 0.29, 0.016, x, 0.2, 0.155, k.bodyDarkSpec);
    k.box(g, 0.04, 0.02, 0.01, x, 0.315, 0.166, k.bodyLightSpec); // 拉手
    k.led(g, x, 0.075, 0.166, i === 2 ? k.palette.accent : k.palette.path, 0.008);
  }
  // 顶盖散热格栅
  for (let i = 0; i < 4; i += 1) {
    k.box(g, 0.24, 0.005, 0.016, 0, 0.383, -0.09 + i * 0.06, k.darkSpec);
  }
  k.led(g, 0.14, 0.36, 0.152, k.palette.accent, 0.008); // 电源灯
  // 脚垫
  for (const x of [-0.13, 0.13]) {
    for (const z of [-0.1, 0.1]) {
      k.cyl(g, 0.02, 0.02, 0.02, x, 0.01, z, k.darkSpec, undefined, 10);
    }
  }
}

/** 摄像头：云台底座 + 短臂 + 枪机机身 + 镜头 + 遮阳罩 */
function buildCamera(k: ModelKit): void {
  const g = k.group;
  k.cyl(g, 0.07, 0.07, 0.025, 0, 0.0125, 0, k.bodyDarkSpec, undefined, 18); // 底座
  k.cyl(g, 0.02, 0.024, 0.18, 0, 0.115, 0, k.metalSpec, undefined, 12); // 立臂
  k.sphere(g, 0.036, 0, 0.22, 0, k.bodyDarkSpec, { widthSegments: 12, heightSegments: 8 }); // 云台球
  // 枪机（沿 +z 指向）
  k.cyl(g, 0.062, 0.062, 0.22, 0, 0.25, 0.04, k.bodySpec, { rx: Math.PI / 2 }, 18);
  k.cyl(g, 0.068, 0.068, 0.03, 0, 0.25, 0.15, k.bodyDarkSpec, { rx: Math.PI / 2 }, 18); // 镜头环
  k.cyl(g, 0.042, 0.042, 0.012, 0, 0.25, 0.17, k.screenSpec, { rx: Math.PI / 2 }, 18); // 镜片
  k.cyl(g, 0.02, 0.02, 0.008, 0, 0.25, 0.178, k.accentSpec(0.5), { rx: Math.PI / 2 }, 12);
  k.box(g, 0.14, 0.012, 0.26, 0, 0.318, 0.04, k.bodyDarkSpec); // 遮阳罩
  k.led(g, 0.048, 0.285, 0.145, k.palette.danger, 0.009); // 录制 / 状态灯
}

/** 无线 AP：吊顶底座 + 短杆 + 圆盘 + 底部穹顶 + 环形 LED（锚点在吊顶面，向下挂） */
function buildAp(k: ModelKit): void {
  const g = k.group;
  k.cyl(g, 0.09, 0.09, 0.025, 0, -0.0125, 0, k.bodyDarkSpec, undefined, 20); // 吊顶盘（顶 = 0）
  k.cyl(g, 0.03, 0.03, 0.07, 0, -0.05, 0, k.metalSpec, undefined, 12); // 吊杆
  k.cyl(g, 0.27, 0.27, 0.045, 0, -0.105, 0, k.bodySpec, undefined, 28); // 主盘
  k.torus(g, 0.23, 0.011, 0, -0.081, 0, k.bodyLightSpec, { rx: Math.PI / 2, radialSegments: 8, tubularSegments: 32 });
  k.torus(g, 0.244, 0.006, 0, -0.128, 0, k.accentSpec(1.6), { rx: Math.PI / 2, radialSegments: 6, tubularSegments: 36 });
  k.sphere(g, 0.24, 0, -0.126, 0, k.bodyDarkSpec, { sx: 1, sy: 0.25, sz: 1, widthSegments: 24, heightSegments: 10 });
  k.led(g, 0, -0.187, 0, k.palette.path, 0.014); // 状态灯
}

/** 4G 基站：单管塔 + 全向天线筒 + 2 根鞭状天线 + 设备箱 */
function buildBaseStation4g(k: ModelKit): void {
  const g = k.group;
  k.cyl(g, 0.2, 0.22, 0.04, 0, 0.02, 0, k.bodyDarkSpec, undefined, 20); // 底座
  k.cyl(g, 0.028, 0.04, 1.45, 0, 0.765, 0, k.metalSpec, undefined, 14); // 立杆（0.04–1.49）
  // 设备箱（挂在立杆前方）
  k.box(g, 0.2, 0.28, 0.14, 0, 0.38, 0.1, k.bodySpec);
  k.box(g, 0.15, 0.2, 0.01, 0, 0.39, 0.175, k.darkSpec);
  k.led(g, 0.045, 0.44, 0.182, k.palette.path, 0.009);
  k.led(g, 0.045, 0.4, 0.182, k.palette.accent, 0.009);
  // 横担 + 两台全向鞭状天线
  k.box(g, 0.42, 0.035, 0.035, 0, 1.25, 0, k.bodyDarkSpec);
  for (const side of [-1, 1]) {
    k.cyl(g, 0.008, 0.013, 0.42, side * 0.17, 1.48, 0, k.bodyDarkSpec, undefined, 10);
    k.sphere(g, 0.015, side * 0.17, 1.69, 0, k.bodyDarkSpec, { widthSegments: 10, heightSegments: 6 });
  }
  // 中央全向天线筒（带两道发光标识环）
  k.cyl(g, 0.055, 0.055, 0.26, 0, 1.4, 0, k.bodySpec, undefined, 18);
  k.torus(g, 0.057, 0.007, 0, 1.34, 0, k.accentSpec(1.2), { rx: Math.PI / 2, radialSegments: 6, tubularSegments: 24 });
  k.torus(g, 0.057, 0.007, 0, 1.47, 0, k.accentSpec(1.2), { rx: Math.PI / 2, radialSegments: 6, tubularSegments: 24 });
  k.sphere(g, 0.055, 0, 1.53, 0, k.bodyDarkSpec, { widthSegments: 16, heightSegments: 8, sy: 0.5 });
}

/** 5G 基站：单管塔 + 3 面定向板状天线（120° 环绕）+ 设备箱 + 顶部小天线 */
function buildBaseStation5g(k: ModelKit): void {
  const g = k.group;
  k.cyl(g, 0.2, 0.22, 0.04, 0, 0.02, 0, k.bodyDarkSpec, undefined, 20); // 底座
  k.cyl(g, 0.028, 0.04, 1.45, 0, 0.765, 0, k.metalSpec, undefined, 14); // 立杆
  // 设备箱
  k.box(g, 0.2, 0.28, 0.14, 0, 0.38, 0.1, k.bodySpec);
  k.box(g, 0.15, 0.2, 0.01, 0, 0.39, 0.175, k.darkSpec);
  k.led(g, 0.045, 0.44, 0.182, k.palette.path, 0.009);
  k.led(g, 0.045, 0.4, 0.182, k.palette.accent, 0.009);
  // 3 面定向板状天线：围绕立杆 120° 分布，面板正面发光
  const panels = [0, (Math.PI * 2) / 3, (Math.PI * 4) / 3];
  for (const angle of panels) {
    const x = Math.sin(angle) * 0.2;
    const z = Math.cos(angle) * 0.2;
    const panel = k.subgroup(g, x, 1.42, z, { ry: angle });
    k.box(panel, 0.16, 0.42, 0.05, 0, 0, 0, k.bodySpec);
    k.box(panel, 0.1, 0.36, 0.012, 0, 0, 0.028, k.accentSpec(0.55));
    k.box(panel, 0.12, 0.02, 0.016, 0, 0.15, 0.028, k.bodyDarkSpec); // 顶部压条
    k.box(panel, 0.04, 0.06, 0.14, 0, 0.06, -0.09, k.metalSpec); // 抱杆支架
  }
  // 顶部小天线（5G 高频 / 回传）
  k.cyl(g, 0.026, 0.03, 0.18, 0, 1.58, 0, k.bodySpec, undefined, 12);
  k.sphere(g, 0.034, 0, 1.68, 0, k.bodyDarkSpec, { widthSegments: 14, heightSegments: 8, sy: 0.6 });
}

/** IoT 传感器：小盒子 + 天线 + 传感窗 + 状态灯 */
function buildIot(k: ModelKit): void {
  const g = k.group;
  k.box(g, 0.2, 0.15, 0.16, 0, 0.095, 0, k.bodySpec); // 底 0.02，顶 0.17
  k.box(g, 0.14, 0.07, 0.012, 0, 0.1, 0.085, k.darkSpec);
  k.sphere(g, 0.02, 0, 0.1, 0.095, k.screenSpec, { widthSegments: 10, heightSegments: 6 }); // 传感窗
  for (let i = 0; i < 3; i += 1) {
    k.box(g, 0.08, 0.006, 0.006, 0, 0.055 + i * 0.014, 0.087, k.bodyDarkSpec);
  }
  k.led(g, 0.065, 0.14, 0.087, k.palette.path, 0.008);
  // 天线
  k.cyl(g, 0.018, 0.02, 0.025, 0.055, 0.182, -0.05, k.bodyDarkSpec, undefined, 10);
  k.cyl(g, 0.008, 0.012, 0.18, 0.055, 0.28, -0.05, k.bodyDarkSpec, undefined, 10);
  k.sphere(g, 0.013, 0.055, 0.37, -0.05, k.bodyDarkSpec, { widthSegments: 10, heightSegments: 6 });
}

/** 兜底：带前面板与 LED 的设备盒（未知 subtype 时仍给一个像设备的形状） */
function buildGeneric(k: ModelKit): void {
  const g = k.group;
  k.box(g, 0.36, 0.3, 0.34, 0, 0.17, 0, k.bodySpec); // 底 0.02，顶 0.32
  k.box(g, 0.26, 0.16, 0.012, 0, 0.19, 0.175, k.darkSpec);
  k.box(g, 0.2, 0.04, 0.01, 0, 0.235, 0.182, k.screenSpec);
  k.led(g, 0.1, 0.26, 0.182, k.palette.accent, 0.011);
  k.led(g, 0.07, 0.26, 0.182, k.palette.path, 0.009);
  for (let i = 0; i < 3; i += 1) {
    k.box(g, 0.16, 0.006, 0.008, 0, 0.1 + i * 0.016, 0.177, k.darkSpec);
  }
  for (const x of [-0.13, 0.13]) {
    for (const z of [-0.12, 0.12]) {
      k.cyl(g, 0.02, 0.02, 0.02, x, 0.01, z, k.darkSpec, undefined, 10);
    }
  }
}

const MODEL_BUILDERS: Record<DeviceModelKey, ModelBuilder> = {
  cloud: buildCloud,
  olt: buildOlt,
  ont: buildOnt,
  router: buildRouter,
  switch: buildSwitch,
  rack: buildRack,
  'rack-server': buildRackServer,
  desktop: buildDesktop,
  laptop: buildLaptop,
  tablet: buildTablet,
  phone: buildPhone,
  printer: buildPrinter,
  nas: buildNas,
  camera: buildCamera,
  ap: buildAp,
  'base-station-4g': buildBaseStation4g,
  'base-station-5g': buildBaseStation5g,
  iot: buildIot,
  generic: buildGeneric,
};

/**
 * 按模型 key 构建设备 Group。
 * @param key 设备模型 key（见 device-model-key.ts）
 * @param color 设备主色，通常为 palette.device[device.kind]
 * @param palette 当前皮肤调色板（中性件 / LED / 玻璃 / 明暗模式）
 */
export function buildDeviceModel(key: DeviceModelKey, color: string, palette: SitePalette): THREE.Group {
  const kit = new ModelKit(color, palette);
  const builder = MODEL_BUILDERS[key] ?? buildGeneric;
  builder(kit);
  kit.group.name = `device-model:${key}`;
  kit.group.userData.deviceModelKey = key;
  return kit.group;
}
