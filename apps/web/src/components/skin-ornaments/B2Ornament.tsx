/**
 * B2Ornament — 「机架面牌」签名装饰。
 *
 * 画布左上角的一块 WORK ORDER / 工单面牌，取 B2 黑色机架前面板语汇：
 * 拉丝黑底 + 橙色工位条/指示灯 + 白色机打贴纸（NO. 0417，略微旋转）+ 条码条。
 * 真实数据来自 store：场景名与「已上架 N 台」（只统计带 mount 的设备）；
 * 工单号 NO. 0417 是固定装饰。纯装饰：pointer-events-none / select-none，
 * 不参与布局、命中测试或几何计算。
 *
 * 让位规则：
 *  - 视口 < 1400px 时隐藏：右栏默认 560px 后画布变窄，左上角面牌会与右上角规模/速率图例横向相撞；
 *  - 连线模式（linkMode）时隐藏：此时画布左上角会显示连线操作提示，面牌让位不遮挡。
 */
import type { ReactNode } from 'react';
import { useApp } from '../../state/store';

/** 条码条：宽度（px）与明暗；固定序列，纯装饰，不编码真实数据。 */
const BARCODE: ReadonlyArray<{ width: number; muted: boolean }> = [
  { width: 2, muted: false },
  { width: 1, muted: false },
  { width: 1, muted: true },
  { width: 3, muted: false },
  { width: 1, muted: true },
  { width: 2, muted: false },
  { width: 1, muted: false },
  { width: 1, muted: true },
  { width: 3, muted: false },
  { width: 2, muted: false },
  { width: 1, muted: true },
  { width: 1, muted: false },
  { width: 2, muted: false },
  { width: 3, muted: true },
  { width: 1, muted: false },
  { width: 1, muted: true },
  { width: 2, muted: false },
  { width: 1, muted: false },
];

export function B2Ornament(): ReactNode {
  const scenario = useApp((s) => s.scenario);
  const linkMode = useApp((s) => s.linkMode);

  // 连线提示占用画布左上角（left-3 top-3），面牌让位。
  if (linkMode) return null;

  const mounted = scenario.devices.filter((device) => device.mount).length;

  return (
    <>
    <div
      data-b2-ornament="work-order"
      className="pointer-events-none absolute top-3 left-4 z-20 hidden h-[34px] w-[360px] max-w-[calc(100%-24px)] items-stretch rounded-[2px] border border-[#3A3D40] bg-[#1A1D20] text-[#F2F1EC] select-none min-[1400px]:flex"
      style={{
        boxShadow: '0 2px 6px rgba(0, 0, 0, 0.45), inset 0 1px 0 rgba(242, 241, 236, 0.06)',
        // 若隐若现的拉丝竖纹，给黑面板一点金属质感（不抢文字）
        backgroundImage:
          'repeating-linear-gradient(90deg, rgba(242, 241, 236, 0.028) 0, rgba(242, 241, 236, 0.028) 1px, transparent 1px, transparent 4px)',
      }}
    >
      {/* 左侧橙色工位条 */}
      <span aria-hidden="true" className="my-[3px] ml-[3px] block w-[3px] shrink-0 rounded-[1px] bg-[#E8551D]" />

      <div className="relative flex h-full min-w-0 flex-1 flex-col justify-center gap-[2px] py-[3px] pr-[8px] pl-[7px]">
        {/* 第一行：WORK ORDER / RACK FACE（两行都压在面牌上沿，右侧留给贴纸） */}
        <div className="flex h-[10px] shrink-0 items-center gap-[7px] pr-[72px]">
          <span className="font-mono text-[8px] leading-none font-bold tracking-[0.16em] text-[#E8551D]">
            WORK ORDER
          </span>
          <span aria-hidden="true" className="h-px min-w-[10px] flex-1 bg-[#3A3D40]" />
          <span className="font-mono text-[8px] leading-none tracking-[0.1em] text-[#9A9C9E]">RACK FACE</span>
        </div>

        {/* 第二行：工单 · 场景名（截断） + 条码 + 已上架台数 */}
        <div className="flex h-[14px] min-w-0 items-center gap-[7px]">
          <span className="block min-w-0 flex-1 truncate text-[10px] leading-none">
            <span className="font-mono text-[9px] tracking-[0.06em] text-[#9A9C9E]">工单</span>
            <span className="mx-[4px] text-[#9A9C9E]">·</span>
            <span className="font-medium text-[#F2F1EC]">{scenario.name}</span>
          </span>

          <span aria-hidden="true" className="flex h-[11px] shrink-0 items-stretch gap-[1px]">
            {BARCODE.map((bar, index) => (
              <span
                key={index}
                className={`block ${bar.muted ? 'bg-[#9A9C9E]' : 'bg-[#F2F1EC]'}`}
                style={{ width: `${bar.width}px` }}
              />
            ))}
          </span>

          <span className="flex shrink-0 items-center gap-[4px] border-l border-[#3A3D40] pl-[7px]">
            <span
              aria-hidden="true"
              className="block h-[6px] w-[6px] shrink-0 bg-[#E8551D] shadow-[0_0_6px_rgba(232,85,29,0.85)]"
            />
            <span className="text-[10px] leading-none text-[#9A9C9E]">已上架</span>
            <span className="font-mono text-[11px] leading-none font-bold text-[#F2F1EC] tabular-nums">
              {mounted}
            </span>
            <span className="text-[10px] leading-none text-[#9A9C9E]">台</span>
          </span>
        </div>

        {/* 白色机打贴纸：NO. 0417，-1° 手贴感，略微探出面牌上沿 */}
        <span className="absolute top-[-4px] right-[6px] z-10 inline-flex h-[16px] -rotate-1 items-center bg-[#F4F2EA] px-[5px] font-mono text-[8px] leading-none font-bold tracking-[0.09em] whitespace-nowrap text-[#1A1D20] shadow-[1px_1px_0_rgba(0,0,0,0.45)]">
          NO. 0417
        </span>
      </div>
    </div>
    {/* 机架位号 + 白胶带：挂在工单条下沿，仍收在 360px 内；<1400px 与连线模式一并隐藏 */}
    <div
      aria-hidden="true"
      className="pointer-events-none absolute top-[46px] left-4 z-20 hidden w-[360px] max-w-[calc(100%-24px)] items-start justify-between gap-2 select-none min-[1400px]:flex"
    >
      {/* 白色机打胶带：机架位号 U12（暖白 + 硬投影，-1° 手贴感） */}
      <span className="-rotate-1 inline-flex h-[16px] items-center gap-[5px] border border-[#0A0B0C] bg-[#E6E2D4] px-[6px] font-mono text-[8px] leading-none font-bold tracking-[0.09em] whitespace-nowrap text-[#141618] shadow-[2px_2px_0_rgba(0,0,0,0.4)]">
        <span className="block h-[5px] w-[5px] shrink-0 bg-[#E8551D]" />
        RACK FACE · U12
      </span>
      {/* 机架位号标签组：U09–U12，当前位号反白 */}
      <span className="flex shrink-0 items-stretch gap-[2px]">
        {(['U09', 'U10', 'U11', 'U12'] as const).map((unit) => (
          <span
            key={unit}
            className={`flex h-[15px] items-center border px-[4px] font-mono text-[7px] leading-none tracking-[0.08em] ${
              unit === 'U12'
                ? 'border-[#E8551D] bg-[#E8551D] text-[#1A1D20]'
                : 'border-[#3A3D40] bg-[#1A1D20] text-[#9A9C9E] shadow-[inset_0_1px_0_rgba(242,241,236,0.06)]'
            }`}
          >
            {unit}
          </span>
        ))}
      </span>
    </div>
    </>
  );
}
