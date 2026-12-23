/**
 * 每套皮肤的签名装饰宿主（M3）。
 *
 * 纯装饰层：absolute inset-0、pointer-events-none、select-none，挂在画布上方；
 * 不参与命中/布局/几何。每个皮肤一个组件，按 skin id 懒加载（首屏只拉当前皮肤那一块），
 * 组件内部可订阅 store 取场景名 / 缩放 / 选择等真实数据，但不得渲染按钮。
 */
import { Suspense, lazy, type LazyExoticComponent, type ReactNode } from 'react';
import { useApp } from '../state/store';
import type { SkinId } from '../skins/registry';

const ORNAMENTS: Record<SkinId, LazyExoticComponent<() => ReactNode>> = {
  'a1-survey': lazy(() => import('./skin-ornaments/A1Ornament').then((m) => ({ default: m.A1Ornament }))),
  'a2-swiss': lazy(() => import('./skin-ornaments/A2Ornament').then((m) => ({ default: m.A2Ornament }))),
  'b1-oscilloscope': lazy(() => import('./skin-ornaments/B1Ornament').then((m) => ({ default: m.B1Ornament }))),
  'b2-rackface': lazy(() => import('./skin-ornaments/B2Ornament').then((m) => ({ default: m.B2Ornament }))),
  'b4-blueprint': lazy(() => import('./skin-ornaments/B4Ornament').then((m) => ({ default: m.B4Ornament }))),
  'c1-workbench': lazy(() => import('./skin-ornaments/C1Ornament').then((m) => ({ default: m.C1Ornament }))),
};

export function SkinOrnaments() {
  const skin = useApp((s) => s.settings.appearance.skin);
  const Ornament = ORNAMENTS[skin];
  return (
    <div
      aria-hidden="true"
      data-skin-ornament={skin}
      className="pointer-events-none absolute inset-0 z-10 overflow-hidden select-none"
    >
      <Suspense fallback={null}>
        <Ornament />
      </Suspense>
    </div>
  );
}
