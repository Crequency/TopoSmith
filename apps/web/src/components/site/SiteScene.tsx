/**
 * 3D 空间画布（Three.js）—— 只负责渲染与指针交互，不读取 store。
 *
 * 与 SiteWorkspace 的分工见 ./contract.ts：这里接收 site / world / cables / paths / view / tool /
 * selected / showSignals，通过 onAddWall / onAddObstacle / onSelect 回调上报。
 * 平面视图（plan）是俯视正交相机，用于画墙/放货架；3D 视图（3d）是透视轨道相机，用于观察。
 */
import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { CSS2DObject, CSS2DRenderer } from 'three/addons/renderers/CSS2DRenderer.js';
import {
  SITE_MATERIALS,
  SITE_OBSTACLE_DEFAULTS,
  SITE_OBSTACLE_KIND_LABEL,
  type SiteObstacleKind,
  type SitePoint,
} from '@toposmith/schema';
import type { SiteSceneProps, SiteSelection, SiteTool } from './contract';
import {
  computeSiteBounds,
  deviceSitePosition,
  isDrawableWall,
  obstacleDimensions,
  rectFromDrag,
  snapSitePoint,
  wallBoxTransform,
} from './scene-geometry';
import { readSitePalette, signalColor, signalOpacity, type SitePalette } from './site-palette';
import { DEVICE_MODEL_METRICS, buildDeviceModel, deviceModelKey } from './device-models';

type ViewMode = SiteSceneProps['view'];

interface DraftState {
  kind: 'wall' | 'obstacle';
  tool: SiteTool;
  a: SitePoint;
  b: SitePoint;
}

function disposeObject(root: THREE.Object3D): void {
  root.traverse((obj) => {
    if (obj instanceof CSS2DObject) {
      obj.element.remove();
      return;
    }
    const mesh = obj as THREE.Mesh;
    if (mesh.geometry) mesh.geometry.dispose();
    const material = mesh.material;
    if (!material) return;
    const list = Array.isArray(material) ? material : [material];
    for (const item of list) {
      const map = (item as THREE.MeshBasicMaterial).map;
      if (map) map.dispose();
      item.dispose();
    }
  });
}

function truncateLabel(text: string, max = 14): string {
  return text.length > max ? text.slice(0, max - 1) + '…' : text;
}

/** 屏幕空间标签（CSS2D）：不随缩放变小，3D/平面视图都可读；清理时从 DOM 移除 */
function makeLabel(text: string): CSS2DObject {
  const el = document.createElement('div');
  el.className =
    'pointer-events-none whitespace-nowrap rounded-md border border-line-700/80 bg-surface-900/90 px-1.5 py-0.5 text-[10px] leading-none font-medium text-ink-200 shadow-sm';
  el.textContent = truncateLabel(text);
  return new CSS2DObject(el);
}

export function SiteScene(props: SiteSceneProps) {
  const hostRef = useRef<HTMLDivElement>(null);
  const propsRef = useRef(props);
  propsRef.current = props;
  const [error, setError] = useState<string | null>(null);

  const sceneRef = useRef<THREE.Scene | null>(null);
  const rendererRef = useRef<THREE.WebGLRenderer | null>(null);
  const labelRendererRef = useRef<CSS2DRenderer | null>(null);
  const perspRef = useRef<THREE.PerspectiveCamera | null>(null);
  const planRef = useRef<THREE.OrthographicCamera | null>(null);
  const controlsRef = useRef<OrbitControls | null>(null);
  const activeCameraRef = useRef<THREE.Camera | null>(null);
  const contentRef = useRef<THREE.Group | null>(null);
  const selectablesRef = useRef<THREE.Object3D[]>([]);
  const paletteRef = useRef<SitePalette | null>(null);
  const viewRef = useRef<ViewMode>(props.view);
  const lastContentCountRef = useRef<number | null>(null);
  const draftRef = useRef<DraftState | null>(null);
  const draftVisualRef = useRef<THREE.Object3D | null>(null);
  const panRef = useRef<{ pointerId: number; x: number; y: number; cx: number; cz: number } | null>(null);
  const clickRef = useRef<{ x: number; y: number } | null>(null);
  const deviceAnchorsRef = useRef(new Map<string, THREE.Object3D>());
  const dragDeviceRef = useRef<{
    id: string;
    anchor: THREE.Object3D;
    startX: number;
    startY: number;
    startPosX: number;
    startPosZ: number;
    moved: boolean;
  } | null>(null);
  const rafRef = useRef<number | null>(null);

  const fitCurrentView = () => {
    const host = hostRef.current;
    const scene = sceneRef.current;
    const plan = planRef.current;
    const persp = perspRef.current;
    const controls = controlsRef.current;
    if (!host || !scene || !plan || !persp || !controls) return;
    const { site, world } = propsRef.current;
    const bounds = computeSiteBounds(site, world.ordered);
    const width = Math.max(1, host.clientWidth);
    const height = Math.max(1, host.clientHeight);
    const aspect = width / height;
    if (viewRef.current === 'plan') {
      const spanX = Math.max(8, Math.max(bounds.width, 4) * 1.35 + 2);
      const spanZ = Math.max(6, Math.max(bounds.depth, 4) * 1.35 + 2);
      let halfW = spanX / 2;
      let halfH = spanZ / 2;
      if (halfW / halfH < aspect) halfW = halfH * aspect;
      else halfH = halfW / aspect;
      plan.left = -halfW;
      plan.right = halfW;
      plan.top = halfH;
      plan.bottom = -halfH;
      plan.zoom = 1;
      plan.position.set(bounds.centerX, 80, bounds.centerZ);
      plan.lookAt(bounds.centerX, 0, bounds.centerZ);
      plan.updateProjectionMatrix();
      activeCameraRef.current = plan;
      return;
    }
    persp.aspect = aspect;
    persp.updateProjectionMatrix();
    const size = Math.max(bounds.width, bounds.depth, Math.max(bounds.maxHeight, 3)) * 1.5 + 4;
    const target = new THREE.Vector3(bounds.centerX, Math.min(Math.max(bounds.maxHeight * 0.35, 0.3), 2.5), bounds.centerZ);
    persp.position.set(bounds.centerX + size * 0.8, target.y + size * 0.6, bounds.centerZ + size * 0.8);
    controls.target.copy(target);
    controls.update();
    activeCameraRef.current = persp;
  };

  const clearDraftVisual = () => {
    const scene = sceneRef.current;
    const visual = draftVisualRef.current;
    if (visual) {
      scene?.remove(visual);
      disposeObject(visual);
      draftVisualRef.current = null;
    }
  };

  const cancelDraft = () => {
    draftRef.current = null;
    clearDraftVisual();
  };

  const updateDraftVisual = () => {
    const scene = sceneRef.current;
    const palette = paletteRef.current;
    const draft = draftRef.current;
    if (!scene || !palette || !draft) return;
    if (draft.kind === 'wall') {
      let line = draftVisualRef.current as THREE.Line | null;
      if (!line) {
        const geometry = new THREE.BufferGeometry();
        geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(6), 3));
        const material = new THREE.LineBasicMaterial({ color: palette.accent, depthTest: false, transparent: true });
        line = new THREE.Line(geometry, material);
        line.renderOrder = 30;
        scene.add(line);
        draftVisualRef.current = line;
      }
      const attr = line.geometry.getAttribute('position') as THREE.BufferAttribute;
      attr.setXYZ(0, draft.a.x, 0.06, draft.a.z);
      attr.setXYZ(1, draft.b.x, 0.06, draft.b.z);
      attr.needsUpdate = true;
      line.geometry.computeBoundingSphere();
      return;
    }
    let group = draftVisualRef.current as THREE.Group | null;
    const defaults = SITE_OBSTACLE_DEFAULTS[draft.tool as SiteObstacleKind] ?? SITE_OBSTACLE_DEFAULTS.block;
    if (!group) {
      group = new THREE.Group();
      const geometry = new THREE.BoxGeometry(1, 1, 1);
      const mesh = new THREE.Mesh(
        geometry,
        new THREE.MeshStandardMaterial({ color: palette.accent, transparent: true, opacity: 0.32, depthWrite: false }),
      );
      const edges = new THREE.LineSegments(
        new THREE.EdgesGeometry(geometry),
        new THREE.LineBasicMaterial({ color: palette.accent, depthTest: false }),
      );
      group.add(mesh, edges);
      group.renderOrder = 30;
      scene.add(group);
      draftVisualRef.current = group;
    }
    const rect = rectFromDrag(draft.a, draft.b);
    if (!rect) {
      group.visible = false;
      return;
    }
    group.visible = true;
    group.position.set(rect.x, defaults.heightM / 2, rect.z);
    group.scale.set(rect.widthM, defaults.heightM, rect.depthM);
  };

  const rebuildContent = () => {
    const scene = sceneRef.current;
    const palette = paletteRef.current;
    if (!scene || !palette) return;
    const old = contentRef.current;
    if (old) {
      scene.remove(old);
      disposeObject(old);
    }
    const group = new THREE.Group();
    contentRef.current = group;
    selectablesRef.current = [];
    deviceAnchorsRef.current.clear();
    scene.add(group);
    const { site, world, cables, paths, selected, showSignals } = propsRef.current;
    const bounds = computeSiteBounds(site, world.ordered);

    // 地面网格：1 小格 = 0.5m；最多 160 格防止大场景网格过密
    const gridSize = Math.max(10, Math.ceil(Math.max(bounds.width, bounds.depth) + 6));
    const grid = new THREE.GridHelper(
      gridSize,
      Math.min(160, Math.max(20, Math.round(gridSize / 0.5))),
      palette.gridCenter,
      palette.grid,
    );
    const gridMaterial = grid.material as THREE.Material;
    gridMaterial.transparent = true;
    gridMaterial.opacity = palette.gridOpacity;
    grid.position.set(bounds.centerX, 0.002, bounds.centerZ);
    group.add(grid);

    const addOutline = (mesh: THREE.Mesh): void => {
      const outline = new THREE.LineSegments(
        new THREE.EdgesGeometry(mesh.geometry),
        new THREE.LineBasicMaterial({ color: palette.selection, depthTest: false, transparent: true }),
      );
      outline.renderOrder = 12;
      mesh.add(outline);
    };

    for (const wall of site.walls) {
      const transform = wallBoxTransform(wall.a, wall.b, wall.heightM, wall.thicknessM);
      if (!(transform.lengthM > 0)) continue;
      const meta = SITE_MATERIALS[wall.material] ?? SITE_MATERIALS.drywall;
      const mesh = new THREE.Mesh(
        new THREE.BoxGeometry(transform.lengthM, transform.heightM, Math.max(0.02, transform.thicknessM)),
        new THREE.MeshStandardMaterial({ color: meta.color, roughness: 0.82, metalness: 0.04 }),
      );
      mesh.position.set(transform.position.x, transform.position.y, transform.position.z);
      mesh.rotation.y = transform.yaw;
      mesh.userData.siteKind = 'wall';
      mesh.userData.siteId = wall.id;
      group.add(mesh);
      selectablesRef.current.push(mesh);
      if (selected?.kind === 'wall' && selected.id === wall.id) addOutline(mesh);
    }

    for (const obstacle of site.obstacles) {
      const dims = obstacleDimensions(obstacle);
      const meta = SITE_MATERIALS[obstacle.material] ?? SITE_MATERIALS.metal;
      const mesh = new THREE.Mesh(
        new THREE.BoxGeometry(dims.widthM, dims.heightM, dims.depthM),
        new THREE.MeshStandardMaterial({ color: meta.color, roughness: 0.7, metalness: 0.15 }),
      );
      mesh.position.set(obstacle.x, dims.heightM / 2, obstacle.z);
      mesh.userData.siteKind = 'obstacle';
      mesh.userData.siteId = obstacle.id;
      group.add(mesh);
      selectablesRef.current.push(mesh);
      if (selected?.kind === 'obstacle' && selected.id === obstacle.id) addOutline(mesh);
      if (site.obstacles.length <= 40) {
        const label = makeLabel(obstacle.name ?? SITE_OBSTACLE_KIND_LABEL[obstacle.kind] ?? '障碍物');
        label.position.set(obstacle.x, dims.heightM + 0.35, obstacle.z);
        group.add(label);
      }
    }

    const ordered = world.ordered;
    const manyDevices = ordered.length > 80;
    if (ordered.length > 0) {
      if (manyDevices) {
        const geometry = new THREE.BoxGeometry(0.34, 0.34, 0.34);
        const material = new THREE.MeshStandardMaterial({ roughness: 0.6, metalness: 0.1 });
        const instanced = new THREE.InstancedMesh(geometry, material, ordered.length);
        instanced.frustumCulled = false;
        const dummy = new THREE.Object3D();
        ordered.forEach((device, index) => {
          const pos = deviceSitePosition(device, site);
          dummy.position.set(pos.x, pos.y, pos.z);
          dummy.updateMatrix();
          instanced.setMatrixAt(index, dummy.matrix);
          instanced.setColorAt(index, new THREE.Color(palette.device[device.kind] ?? palette.accent));
        });
        if (instanced.instanceColor) instanced.instanceColor.needsUpdate = true;
        instanced.instanceMatrix.needsUpdate = true;
        group.add(instanced);
      } else {
        for (const device of ordered) {
          const pos = deviceSitePosition(device, site);
          const color = palette.device[device.kind] ?? palette.accent;
          const modelKey = deviceModelKey(device);
          const metrics = DEVICE_MODEL_METRICS[modelKey];
          // 模型锚点：AP 吊挂在定位高度；机柜 / 基站落地；其余放在定位高度下方（桌面/设备高度）。
          const grounded = modelKey === 'rack' || modelKey === 'base-station-4g' || modelKey === 'base-station-5g';
          const nodeY =
            metrics.origin === 'ceiling' ? pos.y : grounded ? 0 : Math.max(0, pos.y - metrics.heightM);
          const node = new THREE.Group();
          node.position.set(pos.x, nodeY, pos.z);
          node.userData.siteKind = 'device';
          node.userData.siteId = device.id;
          node.add(buildDeviceModel(modelKey, color, palette));
          if (ordered.length <= 60) {
            const label = makeLabel(device.name);
            label.position.set(0, metrics.labelOffsetY, 0);
            node.add(label);
          }
          if (selected?.kind === 'device' && selected.id === device.id) {
            const ring = new THREE.Mesh(
              new THREE.RingGeometry(0.42, 0.52, 32),
              new THREE.MeshBasicMaterial({
                color: palette.selection,
                side: THREE.DoubleSide,
                depthTest: false,
                transparent: true,
                opacity: 0.95,
              }),
            );
            ring.rotation.x = -Math.PI / 2;
            ring.position.set(0, 0.04 - nodeY, 0);
            ring.renderOrder = 13;
            node.add(ring);
          }
          group.add(node);
          selectablesRef.current.push(node);
          deviceAnchorsRef.current.set(device.id, node);
        }
      }
    }

    // 已有有线线缆：一条 LineSegments（低干扰，一条 draw call）
    const wiredPositions: number[] = [];
    for (const cable of cables) {
      if (cable.type === 'wireless') continue;
      const a = world.devices.get(cable.a.deviceId);
      const b = world.devices.get(cable.b.deviceId);
      if (!a || !b) continue;
      const pa = deviceSitePosition(a, site);
      const pb = deviceSitePosition(b, site);
      wiredPositions.push(pa.x, pa.y, pa.z, pb.x, pb.y, pb.z);
    }
    if (wiredPositions.length > 0) {
      const geometry = new THREE.BufferGeometry();
      geometry.setAttribute('position', new THREE.Float32BufferAttribute(wiredPositions, 3));
      const lines = new THREE.LineSegments(
        geometry,
        new THREE.LineBasicMaterial({ color: palette.inkMuted, transparent: true, opacity: 0.35, depthWrite: false }),
      );
      lines.renderOrder = 2;
      group.add(lines);
    }

    // 无线链路：只画引擎算出的 path（showSignals 开关）
    if (showSignals) {
      for (const path of paths) {
        const ap = world.devices.get(path.apId);
        const client = world.devices.get(path.clientId);
        if (!ap || !client) continue;
        const pa = deviceSitePosition(ap, site);
        const pb = deviceSitePosition(client, site);
        const geometry = new THREE.BufferGeometry();
        geometry.setAttribute('position', new THREE.Float32BufferAttribute([pa.x, pa.y, pa.z, pb.x, pb.y, pb.z], 3));
        const beam = new THREE.Line(
          geometry,
          new THREE.LineBasicMaterial({
            color: signalColor(path.quality, palette),
            transparent: true,
            opacity: signalOpacity(path.quality),
            depthTest: false,
            depthWrite: false,
          }),
        );
        beam.renderOrder = 14;
        beam.frustumCulled = false;
        group.add(beam);
        for (const hit of path.penetrations) {
          const meta = SITE_MATERIALS[hit.material] ?? SITE_MATERIALS.drywall;
          const dot = new THREE.Mesh(
            new THREE.SphereGeometry(0.07, 8, 6),
            new THREE.MeshBasicMaterial({ color: meta.color, depthTest: false }),
          );
          dot.position.set(hit.point.x, hit.point.y, hit.point.z);
          dot.renderOrder = 16;
          group.add(dot);
        }
      }
    }

    const count = site.walls.length + site.obstacles.length;
    if (lastContentCountRef.current !== null && Math.abs(count - lastContentCountRef.current) >= 4) {
      fitCurrentView();
    }
    lastContentCountRef.current = count;
  };

  const applyView = (view: ViewMode) => {
    viewRef.current = view;
    const controls = controlsRef.current;
    if (controls) controls.enabled = view === '3d';
    fitCurrentView();
    const canvas = rendererRef.current?.domElement;
    if (canvas) canvas.style.cursor = view === 'plan' && propsRef.current.tool !== 'select' ? 'crosshair' : 'default';
  };

  /* ── 挂载：只做一次；场景内容在后面的 effect 重建 ── */
  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    let disposed = false;
    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false });
    } catch (err) {
      setError('当前浏览器无法创建 WebGL 上下文：' + String(err));
      return;
    }
    const palette = readSitePalette();
    paletteRef.current = palette;
    sceneRef.current = new THREE.Scene();
    rendererRef.current = renderer;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.domElement.style.width = '100%';
    renderer.domElement.style.height = '100%';
    renderer.domElement.style.display = 'block';
    renderer.domElement.style.position = 'absolute';
    renderer.domElement.style.inset = '0';
    renderer.domElement.style.touchAction = 'none';
    renderer.domElement.setAttribute('aria-label', '3D 空间画布');
    renderer.domElement.dataset.siteCanvas = 'true';
    host.appendChild(renderer.domElement);
    const labelRenderer = new CSS2DRenderer();
    labelRenderer.domElement.style.position = 'absolute';
    labelRenderer.domElement.style.inset = '0';
    labelRenderer.domElement.style.pointerEvents = 'none';
    host.appendChild(labelRenderer.domElement);
    labelRendererRef.current = labelRenderer;
    host.style.background = palette.background;
    sceneRef.current.background = new THREE.Color(palette.background);

    const ambient = new THREE.HemisphereLight(0xffffff, palette.mode === 'light' ? 0x8a8478 : 0x3a3a3a, 1.6);
    const key = new THREE.DirectionalLight(0xffffff, 1.5);
    key.position.set(18, 30, 14);
    const fill = new THREE.DirectionalLight(0xffffff, 0.55);
    fill.position.set(-16, 12, -18);
    sceneRef.current.add(ambient, key, fill);

    const persp = new THREE.PerspectiveCamera(45, 1, 0.1, 800);
    perspRef.current = persp;
    const plan = new THREE.OrthographicCamera(-5, 5, 5, -5, 0.1, 400);
    plan.up.set(0, 0, -1);
    planRef.current = plan;
    activeCameraRef.current = persp;

    const controls = new OrbitControls(persp, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.09;
    controls.screenSpacePanning = true;
    controls.minDistance = 1.5;
    controls.maxDistance = 220;
    controls.maxPolarAngle = Math.PI * 0.495;
    controlsRef.current = controls;

    const canvas = renderer.domElement;
    const raycaster = new THREE.Raycaster();
    const groundPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
    const ndc = (event: PointerEvent | MouseEvent): THREE.Vector2 => {
      const rect = canvas.getBoundingClientRect();
      return new THREE.Vector2(
        ((event.clientX - rect.left) / Math.max(1, rect.width)) * 2 - 1,
        -((event.clientY - rect.top) / Math.max(1, rect.height)) * 2 + 1,
      );
    };
    const groundPoint = (event: PointerEvent): SitePoint | null => {
      const camera = activeCameraRef.current;
      if (!camera) return null;
      raycaster.setFromCamera(ndc(event), camera);
      const hit = new THREE.Vector3();
      if (!raycaster.ray.intersectPlane(groundPlane, hit)) return null;
      return { x: hit.x, z: hit.z };
    };
    const pickSelection = (event: PointerEvent): SiteSelection | null => {
      const camera = activeCameraRef.current;
      if (!camera) return null;
      raycaster.setFromCamera(ndc(event), camera);
      const hits = raycaster.intersectObjects(selectablesRef.current, true);
      for (const hit of hits) {
        let node: THREE.Object3D | null = hit.object;
        while (node && !node.userData.siteKind) node = node.parent;
        if (!node) continue;
        const kind = node.userData.siteKind;
        const id = node.userData.siteId;
        if ((kind === 'wall' || kind === 'obstacle' || kind === 'device') && typeof id === 'string') {
          return { kind, id };
        }
      }
      return null;
    };

    const onPointerDown = (event: PointerEvent) => {
      const current = propsRef.current;
      if (current.view === 'plan' && event.button !== 0) {
        panRef.current = {
          pointerId: event.pointerId,
          x: event.clientX,
          y: event.clientY,
          cx: plan.position.x,
          cz: plan.position.z,
        };
        canvas.setPointerCapture(event.pointerId);
        event.preventDefault();
        return;
      }
      if (event.button !== 0) return;
      if (current.view === 'plan' && current.tool === 'device') {
        clickRef.current = { x: event.clientX, y: event.clientY };
        return;
      }
      if (current.view === 'plan' && current.tool !== 'select') {
        const point = groundPoint(event);
        if (!point) return;
        const a = snapSitePoint(point);
        draftRef.current = { kind: current.tool === 'wall' ? 'wall' : 'obstacle', tool: current.tool, a, b: a };
        updateDraftVisual();
        canvas.setPointerCapture(event.pointerId);
        event.preventDefault();
        return;
      }
      if (current.view === 'plan') {
        const picked = pickSelection(event);
        if (picked?.kind === 'device') {
          const anchor = deviceAnchorsRef.current.get(picked.id);
          if (anchor) {
            dragDeviceRef.current = {
              id: picked.id,
              anchor,
              startX: event.clientX,
              startY: event.clientY,
              startPosX: anchor.position.x,
              startPosZ: anchor.position.z,
              moved: false,
            };
            canvas.setPointerCapture(event.pointerId);
            return;
          }
        }
      }
      clickRef.current = { x: event.clientX, y: event.clientY };
    };
    const onPointerMove = (event: PointerEvent) => {
      if (panRef.current) {
        const pan = panRef.current;
        const rect = canvas.getBoundingClientRect();
        const aspect = rect.width / Math.max(1, rect.height);
        const worldPerPixel = (plan.right - plan.left) / aspect / (rect.height * plan.zoom);
        const cx = pan.cx - (event.clientX - pan.x) * worldPerPixel;
        const cz = pan.cz - (event.clientY - pan.y) * worldPerPixel;
        plan.position.set(cx, 80, cz);
        plan.lookAt(cx, 0, cz);
        return;
      }
      if (dragDeviceRef.current) {
        const drag = dragDeviceRef.current;
        if (!drag.moved && Math.hypot(event.clientX - drag.startX, event.clientY - drag.startY) > 6) {
          drag.moved = true;
        }
        if (drag.moved) {
          const point = groundPoint(event);
          if (point) {
            const snapped = snapSitePoint(point);
            drag.anchor.position.x = snapped.x;
            drag.anchor.position.z = snapped.z;
            event.preventDefault();
          }
        }
        return;
      }
      if (draftRef.current) {
        const point = groundPoint(event);
        if (!point) return;
        draftRef.current.b = snapSitePoint(point);
        updateDraftVisual();
        event.preventDefault();
      }
    };
    const finishPointer = (event: PointerEvent, cancelled: boolean) => {
      if (panRef.current) {
        panRef.current = null;
        if (canvas.hasPointerCapture(event.pointerId)) canvas.releasePointerCapture(event.pointerId);
        return;
      }
      if (draftRef.current) {
        const draft = draftRef.current;
        const point = cancelled ? null : groundPoint(event);
        if (!cancelled && point) draft.b = snapSitePoint(point);
        cancelDraft();
        if (canvas.hasPointerCapture(event.pointerId)) canvas.releasePointerCapture(event.pointerId);
        if (cancelled || !point) return;
        if (draft.kind === 'wall') {
          if (isDrawableWall(draft.a, draft.b)) propsRef.current.onAddWall(draft.a, draft.b);
        } else {
          const rect = rectFromDrag(draft.a, draft.b);
          if (rect && (draft.tool === 'shelf' || draft.tool === 'rack' || draft.tool === 'block')) {
            propsRef.current.onAddObstacle({ kind: draft.tool, ...rect });
          }
        }
        return;
      }
      if (dragDeviceRef.current) {
        const drag = dragDeviceRef.current;
        dragDeviceRef.current = null;
        if (canvas.hasPointerCapture(event.pointerId)) canvas.releasePointerCapture(event.pointerId);
        if (cancelled) {
          drag.anchor.position.x = drag.startPosX;
          drag.anchor.position.z = drag.startPosZ;
          return;
        }
        if (!drag.moved) {
          propsRef.current.onSelect({ kind: 'device', id: drag.id });
          return;
        }
        const point = groundPoint(event);
        if (!point) {
          drag.anchor.position.x = drag.startPosX;
          drag.anchor.position.z = drag.startPosZ;
          return;
        }
        const snapped = snapSitePoint(point);
        propsRef.current.onMoveDevice(drag.id, snapped);
        propsRef.current.onSelect({ kind: 'device', id: drag.id });
        return;
      }
      const down = clickRef.current;
      clickRef.current = null;
      if (cancelled || !down || event.button !== 0) return;
      if (Math.hypot(event.clientX - down.x, event.clientY - down.y) > 6) return;
      const current = propsRef.current;
      if (current.view === 'plan' && current.tool === 'device') {
        const point = groundPoint(event);
        if (point) propsRef.current.onAddDevice(snapSitePoint(point));
        return;
      }
      if (current.view !== '3d' && !(current.view === 'plan' && current.tool === 'select')) return;
      propsRef.current.onSelect(pickSelection(event));
    };
    const onPointerUp = (event: PointerEvent) => finishPointer(event, false);
    const onPointerCancel = (event: PointerEvent) => finishPointer(event, true);
    const onWheel = (event: WheelEvent) => {
      if (propsRef.current.view !== 'plan') return;
      event.preventDefault();
      const next = Math.max(0.35, Math.min(6, plan.zoom * Math.exp(-event.deltaY * 0.0012)));
      plan.zoom = next;
      plan.updateProjectionMatrix();
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || !draftRef.current) return;
      cancelDraft();
      event.preventDefault();
      event.stopPropagation();
    };
    const onContextMenu = (event: MouseEvent) => event.preventDefault();
    canvas.addEventListener('pointerdown', onPointerDown);
    canvas.addEventListener('pointermove', onPointerMove);
    canvas.addEventListener('pointerup', onPointerUp);
    canvas.addEventListener('pointercancel', onPointerCancel);
    canvas.addEventListener('wheel', onWheel, { passive: false });
    canvas.addEventListener('contextmenu', onContextMenu);
    window.addEventListener('keydown', onKeyDown, true);

    const resize = () => {
      if (disposed) return;
      const w = host.clientWidth;
      const h = host.clientHeight;
      if (w <= 0 || h <= 0) return;
      renderer.setSize(w, h, false);
      labelRendererRef.current?.setSize(w, h);
      fitCurrentView();
    };
    const observer = new ResizeObserver(resize);
    observer.observe(host);
    resize();

    const paletteObserver = new MutationObserver(() => {
      if (disposed) return;
      const next = readSitePalette();
      paletteRef.current = next;
      host.style.background = next.background;
      if (sceneRef.current) sceneRef.current.background = new THREE.Color(next.background);
      rebuildContent();
    });
    paletteObserver.observe(document.documentElement, { attributes: true, attributeFilter: ['data-skin', 'data-mode'] });

    const animate = () => {
      if (disposed) return;
      if (controlsRef.current?.enabled) controlsRef.current.update();
      if (sceneRef.current && rendererRef.current && activeCameraRef.current) {
        rendererRef.current.render(sceneRef.current, activeCameraRef.current);
        labelRendererRef.current?.render(sceneRef.current, activeCameraRef.current);
      }
      rafRef.current = requestAnimationFrame(animate);
    };
    animate();

    return () => {
      disposed = true;
      if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
      observer.disconnect();
      paletteObserver.disconnect();
      window.removeEventListener('keydown', onKeyDown, true);
      canvas.removeEventListener('pointerdown', onPointerDown);
      canvas.removeEventListener('pointermove', onPointerMove);
      canvas.removeEventListener('pointerup', onPointerUp);
      canvas.removeEventListener('pointercancel', onPointerCancel);
      canvas.removeEventListener('wheel', onWheel);
      canvas.removeEventListener('contextmenu', onContextMenu);
      clearDraftVisual();
      if (contentRef.current) disposeObject(contentRef.current);
      controls.dispose();
      renderer.dispose();
      renderer.domElement.remove();
      labelRendererRef.current?.domElement.remove();
      labelRendererRef.current = null;
      sceneRef.current = null;
      rendererRef.current = null;
      perspRef.current = null;
      planRef.current = null;
      controlsRef.current = null;
      activeCameraRef.current = null;
      contentRef.current = null;
      paletteRef.current = null;
      lastContentCountRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!sceneRef.current) return;
    rebuildContent();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [props.site, props.world, props.cables, props.paths, props.selected, props.showSignals]);

  useEffect(() => {
    if (!sceneRef.current) return;
    applyView(props.view);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [props.view]);

  useEffect(() => {
    cancelDraft();
    const canvas = rendererRef.current?.domElement;
    if (canvas) canvas.style.cursor = props.view === 'plan' && props.tool !== 'select' ? 'crosshair' : 'default';
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [props.tool, props.view]);

  if (error) {
    return (
      <div className="flex h-full w-full items-center justify-center bg-surface-950 p-6 text-center text-xs text-ink-500" role="alert">
        {error}
      </div>
    );
  }

  return <div ref={hostRef} className="relative h-full w-full overflow-hidden" data-site-scene />;
}
