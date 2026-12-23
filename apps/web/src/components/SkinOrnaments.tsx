/**
 * 每套皮肤的签名装饰宿主（M3）。
 *
 * 纯装饰层：absolute inset-0、pointer-events-none、select-none，挂在画布上方；
 * 不参与命中/布局/几何。每个皮肤一个组件，按 skin id 懒加载（首屏只拉当前皮肤那一块），
 * 组件内部可订阅 store 取场景名 / 缩放 / 选择等真实数据，但不得渲染按钮。
 *
 * 交互控件不能放在 aria-hidden 的装饰宿主里：C1 的 LOD 条 / 工具轨 / 缩略图由
 * C1Workbench 以**兄弟层**挂载（仅 c1-workbench 渲染），可聚焦、可读屏；
 * 其余皮肤不加载这块。装饰层继续 pointer-events-none，控件只在自身位置吃指针。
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

/** C1 工位交互控件（非装饰）—— 只在 C1 皮肤下按需加载，其他皮肤不渲染。 */
const C1Workbench = lazy(() =>
  import('./skin-ornaments/C1Workbench').then((m) => ({ default: m.C1Workbench })),
);

export function SkinOrnaments() {
  const skin = useApp((s) => s.settings.appearance.skin);
  const Ornament = ORNAMENTS[skin];
  return (
    <>
      <div
        aria-hidden="true"
        data-skin-ornament={skin}
        className="pointer-events-none absolute inset-0 z-10 overflow-hidden select-none"
      >
        <Suspense fallback={null}>
          <Ornament />
        </Suspense>
      </div>
      {skin === 'c1-workbench' ? (
        <div
          data-skin-workbench={skin}
          className="pointer-events-none absolute inset-0 z-10 select-none"
        >
          <Suspense fallback={null}>
            <C1Workbench />
          </Suspense>
        </div>
      ) : null}
    </>
  );
}
