import { ChevronRight, Clock, Pencil, Trash2 } from 'lucide-react';
import type { BetRecord } from '../types/bet';
import { judgeBetRecord } from '../utils/calcStats';
import { ResultStampBadge } from './ResultStampBadge';

interface BetRecordCardProps {
  record: BetRecord;
  /** 結果待ちカードタップ時のハンドラ（クイック精算起動） */
  onOpenSettle?: (record: BetRecord) => void;
  /** 編集ハンドラ */
  onEdit?: (record: BetRecord) => void;
  /** 削除確認リクエスト */
  onRequestDelete?: (record: BetRecord) => void;
}

/**
 * 1レース分の収支履歴カード（結果待ち／確定済み両対応）
 */
export function BetRecordCard({
  record,
  onOpenSettle,
  onEdit,
  onRequestDelete,
}: BetRecordCardProps) {
  const status = judgeBetRecord(record);
  const isPending = status === 'pending';
  const netProfit = record.payout !== null ? record.payout - record.stake : null;

  if (isPending) {
    return (
      <button
        type="button"
        onClick={() => onOpenSettle?.(record)}
        className="w-full rounded-2xl border border-amber-200/90 bg-white p-3.5 text-left shadow-xs transition-transform active:scale-[0.985]"
      >
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-1.5">
              <span className="text-base leading-none">
                {record.sport === 'keiba' ? '🐎' : '🚤'}
              </span>
              <span className="truncate text-sm font-extrabold text-slate-900">
                {record.venue} {record.raceNumber}R
              </span>
              <span className="inline-flex items-center gap-0.5 rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-bold text-amber-800">
                <Clock className="h-2.5 w-2.5" />
                結果待ち
              </span>
            </div>
            {record.raceCondition && (
              <p className="mt-0.5 truncate text-[11px] font-bold text-indigo-700/90">
                {record.raceCondition}
              </p>
            )}
            <p className="mt-1 text-xs font-medium text-slate-500">
              {record.date}・{record.betTypes.join(' / ')}
              {record.tickets.length > 0 && `（${record.tickets.length}点）`}
            </p>
          </div>

          <div className="flex shrink-0 items-center gap-1 text-right">
            <div>
              <p className="text-[10px] font-semibold text-slate-400">投資</p>
              <p className="tabular-nums text-sm font-extrabold text-slate-900">
                ¥{record.stake.toLocaleString('ja-JP')}
              </p>
            </div>
            <ChevronRight className="h-4 w-4 text-amber-500" />
          </div>
        </div>

        {record.tickets.length > 0 && (
          <div className="mt-2 flex flex-wrap gap-1">
            {record.tickets.slice(0, 6).map((t, idx) => (
              <span
                key={`${t.combination}-${idx}`}
                className="tabular-nums rounded-md bg-amber-50/80 px-1.5 py-0.5 text-[10px] font-bold text-amber-900"
              >
                {t.combination}
              </span>
            ))}
            {record.tickets.length > 6 && (
              <span className="rounded-md bg-slate-100 px-1.5 py-0.5 text-[10px] font-semibold text-slate-500">
                +{record.tickets.length - 6}
              </span>
            )}
          </div>
        )}

        {record.memo && (
          <p className="mt-1.5 truncate text-xs text-slate-500">{record.memo}</p>
        )}
      </button>
    );
  }

  return (
    <article className="rounded-2xl border border-slate-100 bg-white p-3.5 shadow-xs">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-base leading-none">
              {record.sport === 'keiba' ? '🐎' : '🚤'}
            </span>
            <h4 className="text-sm font-extrabold text-slate-900">
              {record.venue} {record.raceNumber}R
            </h4>
            <ResultStampBadge status={status} />
          </div>
          {record.raceCondition && (
            <p className="mt-0.5 truncate text-[11px] font-bold text-indigo-700/90">
              {record.raceCondition}
            </p>
          )}
          <p className="mt-1 text-xs font-medium text-slate-500">
            {record.date}・{record.betTypes.join(' / ')}
            {record.tickets.length > 0 && `（${record.tickets.length}点）`}
          </p>
          {record.raceResult && (
            <p className="mt-1 inline-flex items-center rounded-md bg-slate-100 px-2 py-0.5 text-[10px] font-bold text-slate-600">
              着順：{record.raceResult}
            </p>
          )}
        </div>

        {/* 純収支 */}
        <div className="shrink-0 text-right">
          <p
            className={`tabular-nums text-base font-black ${
              (netProfit ?? 0) > 0
                ? 'text-emerald-600'
                : (netProfit ?? 0) < 0
                  ? 'text-rose-600'
                  : 'text-slate-700'
            }`}
          >
            {(netProfit ?? 0) >= 0 ? '+' : '-'}¥
            {Math.abs(netProfit ?? 0).toLocaleString('ja-JP')}
          </p>
          <p className="tabular-nums text-[11px] font-medium text-slate-400">
            投資 ¥{record.stake.toLocaleString('ja-JP')} → 払戻 ¥
            {(record.payout ?? 0).toLocaleString('ja-JP')}
          </p>
        </div>
      </div>

      {/* 買い目プレビュー */}
      {record.tickets.length > 0 && (
        <div className="mt-2 flex flex-wrap gap-1">
          {record.tickets.slice(0, 6).map((t, idx) => (
            <span
              key={`${t.combination}-${idx}`}
              className={`tabular-nums rounded-md px-1.5 py-0.5 text-[10px] font-bold ${
                t.payout && t.payout > 0
                  ? 'bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200'
                  : 'bg-slate-100 text-slate-600'
              }`}
            >
              {t.combination}
            </span>
          ))}
          {record.tickets.length > 6 && (
            <span className="rounded-md bg-slate-100 px-1.5 py-0.5 text-[10px] font-semibold text-slate-500">
              +{record.tickets.length - 6}
            </span>
          )}
        </div>
      )}

      {/* メモと操作アイコン */}
      <div className="mt-2 flex items-center justify-between gap-2 border-t border-slate-50 pt-2">
        <p className="min-w-0 flex-1 truncate text-xs text-slate-500">
          {record.memo || 'メモなし'}
        </p>
        <div className="flex shrink-0 items-center gap-1">
          {onEdit && (
            <button
              type="button"
              onClick={() => onEdit(record)}
              aria-label={`${record.venue}${record.raceNumber}Rを編集`}
              className="flex h-9 w-9 items-center justify-center rounded-xl text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-700"
            >
              <Pencil className="h-3.5 w-3.5" />
            </button>
          )}
          {onRequestDelete && (
            <button
              type="button"
              onClick={() => onRequestDelete(record)}
              aria-label={`${record.venue}${record.raceNumber}Rを削除`}
              className="flex h-9 w-9 items-center justify-center rounded-xl text-slate-400 transition-colors hover:bg-rose-50 hover:text-rose-600"
            >
              <Trash2 className="h-3.5 w-3.5" />
            </button>
          )}
        </div>
      </div>
    </article>
  );
}
