/**
 * 关于（FR-64）——可复用的「关于」面板 + 仍是模态的 AboutDialog
 *
 * 两处入口共享同一份内容（单一事实源）：
 *   · 顶栏左侧的品牌按钮打开 AboutDialog（模态，带焦点 / Esc / 遮罩关闭）；
 *   · 全页设置的「关于」一节直接渲染 AboutPanel。
 * 开源项目被打开时，用户第一件想确认的事是"这是什么、什么版本、代码在哪、许可是什么、我的数据去哪了"。
 * 这五件事各占一行，比塞进 README 或 tooltip 更好找。
 */

import { useEffect, useRef, type ReactNode } from 'react';
import { GitHubIcon, Icon, uiIcon } from '../lib/icons';
import { APP_VERSION, LICENSE_NAME, PAGES_URL, REPO_URL } from '../lib/project';

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex items-baseline gap-3 border-b border-line-800 py-2 last:border-b-0">
      <span className="w-[76px] shrink-0 text-[11px] text-ink-500">{label}</span>
      <span className="min-w-0 flex-1 text-[11px] leading-relaxed text-ink-300">{children}</span>
    </div>
  );
}

function Link({ href, children }: { href: string; children: ReactNode }) {
  return (
    <a
      href={href}
      target="_blank"
      rel="noreferrer noopener"
      className="text-primary-400 underline decoration-primary-800 underline-offset-2 transition hover:text-primary-300 hover:decoration-primary-500"
    >
      {children}
    </a>
  );
}

/** 「关于」内容本体：设置页的「关于」一节与 AboutDialog 共用，避免两处各写一份后漂移 */
export function AboutPanel(): ReactNode {
  return (
    <div className="flex flex-col gap-4">
      {/* 品牌 + 一句话定位 */}
      <div className="flex items-start gap-3 rounded-xl border border-line-800 bg-surface-900/60 p-4">
        <img
          src={`${import.meta.env.BASE_URL}favicon.svg`}
          alt=""
          width={44}
          height={44}
          className="shrink-0"
        />
        <div className="flex min-w-0 flex-col gap-1.5">
          <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
            <h3 className="text-base font-bold tracking-tight text-ink-100">TopoSmith</h3>
            <span className="text-[11px] text-ink-500">拓扑匠 · 网络拓扑推演器</span>
          </div>
          <p className="text-[11px] leading-relaxed text-ink-400">
            从拓扑与配置出发，用图算法 + 约束求解算出
            <b className="text-ink-300">路径、可达性、带宽与 DNS 解析链</b>，
            并给出完整证据链。不是逐包仿真器：结果确定可复现，同输入同输出。
          </p>
        </div>
      </div>

      <div className="rounded-xl border border-line-800 bg-surface-900/60 px-4 py-1">
        <Row label="版本">{APP_VERSION}（M0）</Row>
        <Row label="许可">
          {LICENSE_NAME} · 第三方资源见仓库 <code className="text-ink-400">docs/</code> 与 README
        </Row>
        <Row label="源码">
          <Link href={REPO_URL}>{REPO_URL.replace('https://', '')}</Link>
        </Row>
        <Row label="在线试用">
          <Link href={PAGES_URL}>{PAGES_URL.replace('https://', '')}</Link>
        </Row>
        <Row label="数据">
          全部留在你的浏览器里（localStorage）；没有任何后端，也不会向外发送拓扑
        </Row>
        <Row label="技术栈">
          TypeScript（strict）· React 19 · Vite 8 · Tailwind 4 · zustand · Canvas 2D · Lucide 图标
        </Row>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-line-800 bg-surface-950/40 px-4 py-3">
        <span className="flex items-center gap-1.5 text-[10px] text-ink-500">
          <Icon node={uiIcon('help')} size={11} />
          画布右下角的「?」里有按键与鼠标操作
        </span>
        <a
          href={REPO_URL}
          target="_blank"
          rel="noreferrer noopener"
          title="在 GitHub 上查看源码"
          className="flex items-center gap-1.5 rounded-md border border-line-700 px-2.5 py-1.5 text-xs text-ink-300 transition hover:border-primary-500 hover:text-primary-300"
        >
          <GitHubIcon size={14} />
          GitHub
        </a>
      </div>
    </div>
  );
}

/** 模态入口：顶栏品牌按钮打开；Esc / 点遮罩 / 关闭按钮都能关，打开时聚焦关闭按钮 */
export function AboutDialog({ onClose }: { onClose: () => void }) {
  const closeRef = useRef<HTMLButtonElement>(null);
  /*
   * Esc 处理只注册一次：调用方（Toolbar）每次渲染都会传入新的 onClose，
   * 若把它放进 effect 依赖，打开弹窗后画布按 Esc 清空选择导致的重渲染会在
   * 事件派发中途移除并重新挂载监听，第一次 Esc 就丢了（QA 实测：选中设备时需按两次）。
   */
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useEffect(() => {
    closeRef.current?.focus();
  }, []);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        onCloseRef.current();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-surface-950/80 p-6 backdrop-blur-sm"
      onPointerDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="about-dialog-title"
        className="flex max-h-full w-full max-w-lg flex-col overflow-hidden rounded-xl border border-line-700 bg-surface-900 shadow-2xl"
      >
        <header className="flex shrink-0 items-center justify-between gap-4 border-b border-line-800 px-5 py-4">
          <div className="flex items-center gap-2">
            <Icon node={uiIcon('help')} size={16} className="text-primary-400" />
            <h2 id="about-dialog-title" className="text-sm font-semibold text-ink-100">
              关于 TopoSmith
            </h2>
          </div>
          <button
            ref={closeRef}
            type="button"
            onClick={onClose}
            title="关闭（Esc）"
            aria-label="关闭"
            className="inline-flex items-center justify-center rounded-md border border-line-700 px-2 py-1 text-xs text-ink-400 transition hover:border-line-500 hover:text-ink-200"
          >
            <Icon node={uiIcon('close')} size={14} />
          </button>
        </header>

        <div className="flex min-h-0 flex-col overflow-y-auto px-4 py-4">
          <AboutPanel />
        </div>
      </div>
    </div>
  );
}
