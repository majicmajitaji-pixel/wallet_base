import type { ResultStatus } from '../types/bet';

interface ResultStampBadgeProps {
  status: Exclude<ResultStatus, 'pending'>;
}

/**
 * 確定済み履歴カードに表示する斜めハンコ風スタンプバッジ
 */
export function ResultStampBadge({ status }: ResultStampBadgeProps) {
  if (status === 'hit') {
    return (
      <span
        className="inline-flex -rotate-10 select-none items-center justify-center rounded-lg border-2 border-red-600/85 bg-red-50/75 px-2 py-0.5 text-[11px] font-black tracking-wider text-red-600 shadow-[inset_0_0_0_1px_rgba(220,38,38,0.35)]"
        aria-label="的中"
      >
        的中!!
      </span>
    );
  }

  if (status === 'torigami') {
    return (
      <span
        className="inline-flex -rotate-6 select-none items-center justify-center rounded-lg border-2 border-amber-500/85 bg-amber-50/80 px-2 py-0.5 text-[11px] font-extrabold tracking-wide text-amber-700"
        aria-label="トリガミ"
      >
        トリガミ
      </span>
    );
  }

  return (
    <span
      className="inline-flex rotate-8 select-none items-center justify-center rounded-lg border-2 border-slate-400/80 bg-slate-100/80 px-2 py-0.5 text-[11px] font-bold tracking-wider text-slate-500"
      aria-label="ハズレ"
    >
      ハズレ
    </span>
  );
}
