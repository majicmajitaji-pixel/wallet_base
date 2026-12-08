import { ChevronLeft, ChevronRight } from 'lucide-react';
import { useMemo, useState } from 'react';
import { BetRecordCard } from '../components/BetRecordCard';
import type { BetRecord, SportFilter } from '../types/bet';
import { calcStats, filterRecordsBySport, formatLocalDate } from '../utils/calcStats';

interface CalendarPageProps {
  records: BetRecord[];
  sportFilter: SportFilter;
  onOpenSettle: (record: BetRecord) => void;
  onEditRecord: (record: BetRecord) => void;
  onRequestDelete: (record: BetRecord) => void;
}

const WEEKDAYS = ['日', '月', '火', '水', '木', '金', '土'] as const;

/** カレンダーセル用の短縮金額フォーマット（例: +7.4k, -2k, +500） */
function formatCompactProfit(amount: number): string {
  const abs = Math.abs(amount);
  const sign = amount > 0 ? '+' : amount < 0 ? '-' : '';
  if (abs >= 10000) {
    const man = Math.round((abs / 10000) * 10) / 10;
    return `${sign}${man}万`;
  }
  if (abs >= 1000) {
    const k = Math.round((abs / 1000) * 10) / 10;
    return `${sign}${k}k`;
  }
  return `${sign}${abs}`;
}

interface DaySummary {
  records: BetRecord[];
  settledProfit: number;
  settledCount: number;
  pendingCount: number;
}

/**
 * カレンダー画面：月間収支ヒートマップと日付タップによる明細展開
 */
export function CalendarPage({
  records,
  sportFilter,
  onOpenSettle,
  onEditRecord,
  onRequestDelete,
}: CalendarPageProps) {
  const today = useMemo(() => new Date(), []);
  const todayStr = useMemo(() => formatLocalDate(today), [today]);

  const [viewYear, setViewYear] = useState(today.getFullYear());
  const [viewMonth, setViewMonth] = useState(today.getMonth()); // 0-indexed
  const [selectedDate, setSelectedDate] = useState<string>(todayStr);

  const sportRecords = useMemo(
    () => filterRecordsBySport(records, sportFilter),
    [records, sportFilter],
  );

  const monthKey = `${viewYear}-${String(viewMonth + 1).padStart(2, '0')}`;

  // 表示月のレコードと日別集計マップを作成
  const { monthRecords, dayMap } = useMemo(() => {
    const filtered = sportRecords.filter((r) => r.date.startsWith(monthKey));
    const map = new Map<string, DaySummary>();

    for (const rec of filtered) {
      const current = map.get(rec.date) ?? {
        records: [],
        settledProfit: 0,
        settledCount: 0,
        pendingCount: 0,
      };
      current.records.push(rec);
      if (rec.payout === null) {
        current.pendingCount += 1;
      } else {
        current.settledCount += 1;
        current.settledProfit += rec.payout - rec.stake;
      }
      map.set(rec.date, current);
    }

    return { monthRecords: filtered, dayMap: map };
  }, [sportRecords, monthKey]);

  const monthStats = useMemo(() => calcStats(monthRecords), [monthRecords]);

  // カレンダーセル配列を生成（前月余白は null）
  const calendarCells = useMemo(() => {
    const firstDay = new Date(viewYear, viewMonth, 1).getDay();
    const daysInMonth = new Date(viewYear, viewMonth + 1, 0).getDate();
    const cells: Array<{ day: number; dateStr: string } | null> = [];

    for (let i = 0; i < firstDay; i++) {
      cells.push(null);
    }
    for (let day = 1; day <= daysInMonth; day++) {
      const dateStr = `${monthKey}-${String(day).padStart(2, '0')}`;
      cells.push({ day, dateStr });
    }
    return cells;
  }, [viewYear, viewMonth, monthKey]);

  const selectedDayRecords = useMemo(
    () => sportRecords.filter((r) => r.date === selectedDate),
    [sportRecords, selectedDate],
  );

  const handleMoveMonth = (delta: number) => {
    const next = new Date(viewYear, viewMonth + delta, 1);
    setViewYear(next.getFullYear());
    setViewMonth(next.getMonth());
    const nextMonthKey = `${next.getFullYear()}-${String(next.getMonth() + 1).padStart(2, '0')}`;
    if (!selectedDate.startsWith(nextMonthKey)) {
      setSelectedDate(`${nextMonthKey}-01`);
    }
  };

  const handleJumpToday = () => {
    setViewYear(today.getFullYear());
    setViewMonth(today.getMonth());
    setSelectedDate(todayStr);
  };

  return (
    <div className="space-y-4">
      {/* 月切替＆月間サマリーカード */}
      <section className="rounded-2xl border border-slate-100 bg-white p-4 shadow-sm">
        <div className="flex items-center justify-between">
          <button
            type="button"
            onClick={() => handleMoveMonth(-1)}
            aria-label="前の月へ"
            className="flex h-11 w-11 items-center justify-center rounded-xl border border-slate-200 text-slate-600 hover:bg-slate-50 active:scale-95"
          >
            <ChevronLeft className="h-5 w-5" />
          </button>

          <div className="text-center">
            <h2 className="text-base font-extrabold text-slate-900">
              {viewYear}年 {viewMonth + 1}月
            </h2>
            <button
              type="button"
              onClick={handleJumpToday}
              className="mt-0.5 text-[11px] font-bold text-indigo-600 hover:underline"
            >
              今月に戻る
            </button>
          </div>

          <button
            type="button"
            onClick={() => handleMoveMonth(1)}
            aria-label="次の月へ"
            className="flex h-11 w-11 items-center justify-center rounded-xl border border-slate-200 text-slate-600 hover:bg-slate-50 active:scale-95"
          >
            <ChevronRight className="h-5 w-5" />
          </button>
        </div>

        {/* 月間指標バー */}
        <div className="mt-3 grid grid-cols-3 gap-2 rounded-xl bg-slate-50 p-2.5 text-center">
          <div>
            <p className="text-[10px] font-bold text-slate-400">月間純収支</p>
            <p
              className={`tabular-nums mt-0.5 text-sm font-black ${
                monthStats.netProfit > 0
                  ? 'text-emerald-600'
                  : monthStats.netProfit < 0
                    ? 'text-rose-600'
                    : 'text-slate-800'
              }`}
            >
              {monthStats.netProfit > 0 ? '+' : monthStats.netProfit < 0 ? '-' : ''}¥
              {Math.abs(monthStats.netProfit).toLocaleString('ja-JP')}
            </p>
          </div>
          <div>
            <p className="text-[10px] font-bold text-slate-400">月間回収率</p>
            <p className="tabular-nums mt-0.5 text-sm font-black text-slate-800">
              {monthStats.totalStake === 0
                ? '--%'
                : `${monthStats.recoveryRate.toFixed(1)}%`}
            </p>
          </div>
          <div>
            <p className="text-[10px] font-bold text-slate-400">レース数</p>
            <p className="tabular-nums mt-0.5 text-sm font-black text-slate-800">
              {monthStats.settledCount}
              {monthStats.pendingCount > 0 && (
                <span className="ml-1 text-[11px] font-bold text-amber-600">
                  (+待{monthStats.pendingCount})
                </span>
              )}
            </p>
          </div>
        </div>

        {/* 曜日ヘッダー */}
        <div className="mt-3 grid grid-cols-7 text-center text-[11px] font-bold">
          {WEEKDAYS.map((day, idx) => (
            <div
              key={day}
              className={`py-1 ${
                idx === 0
                  ? 'text-rose-500'
                  : idx === 6
                    ? 'text-sky-600'
                    : 'text-slate-400'
              }`}
            >
              {day}
            </div>
          ))}
        </div>

        {/* 日付ヒートマップグリッド */}
        <div className="mt-1 grid grid-cols-7 gap-1">
          {calendarCells.map((cell, idx) => {
            if (!cell) {
              return <div key={`empty-${idx}`} className="min-h-[50px]" />;
            }

            const summary = dayMap.get(cell.dateStr);
            const isSelected = selectedDate === cell.dateStr;
            const isToday = todayStr === cell.dateStr;

            // ヒートマップ色分け（プラス緑・マイナス赤・結果待ち黄）
            let cellStyle = 'bg-slate-50/70 text-slate-700 border-transparent';
            let valueColor = 'text-slate-500';
            if (summary) {
              if (summary.settledCount > 0) {
                if (summary.settledProfit > 0) {
                  cellStyle = 'bg-emerald-50 text-emerald-900 border-emerald-200/80';
                  valueColor = 'text-emerald-700';
                } else if (summary.settledProfit < 0) {
                  cellStyle = 'bg-rose-50 text-rose-900 border-rose-200/80';
                  valueColor = 'text-rose-600';
                } else {
                  cellStyle = 'bg-slate-100 text-slate-800 border-slate-200';
                  valueColor = 'text-slate-600';
                }
              } else if (summary.pendingCount > 0) {
                cellStyle = 'bg-amber-50 text-amber-900 border-amber-200';
                valueColor = 'text-amber-700';
              }
            }

            return (
              <button
                key={cell.dateStr}
                type="button"
                onClick={() => setSelectedDate(cell.dateStr)}
                className={`relative flex min-h-[52px] flex-col items-center justify-between rounded-xl border px-0.5 py-1.5 transition-transform active:scale-95 ${cellStyle} ${
                  isSelected
                    ? 'ring-2 ring-indigo-600 ring-offset-1 shadow-xs'
                    : ''
                }`}
              >
                <span
                  className={`tabular-nums text-[11px] font-bold leading-none ${
                    isToday
                      ? 'rounded-full bg-indigo-600 px-1.5 py-0.5 text-white'
                      : ''
                  }`}
                >
                  {cell.day}
                </span>

                {summary && summary.settledCount > 0 ? (
                  <span
                    className={`tabular-nums text-[10px] font-extrabold leading-tight ${valueColor}`}
                  >
                    {formatCompactProfit(summary.settledProfit)}
                  </span>
                ) : summary && summary.pendingCount > 0 ? (
                  <span className="text-[10px] font-extrabold text-amber-600">
                    待{summary.pendingCount}
                  </span>
                ) : (
                  <span className="text-[10px] opacity-0">-</span>
                )}

                {/* 確定済み＋結果待ち混在日のインジケータ */}
                {summary && summary.settledCount > 0 && summary.pendingCount > 0 && (
                  <span
                    title="結果待ちあり"
                    className="absolute right-1 top-1 h-1.5 w-1.5 rounded-full bg-amber-500"
                  />
                )}
              </button>
            );
          })}
        </div>

        {/* 凡例 */}
        <div className="mt-3 flex items-center justify-center gap-4 text-[10px] font-semibold text-slate-500">
          <span className="flex items-center gap-1">
            <span className="h-2.5 w-2.5 rounded-xs bg-emerald-200" />
            プラス
          </span>
          <span className="flex items-center gap-1">
            <span className="h-2.5 w-2.5 rounded-xs bg-rose-200" />
            マイナス
          </span>
          <span className="flex items-center gap-1">
            <span className="h-2.5 w-2.5 rounded-xs bg-amber-200" />
            結果待ち
          </span>
        </div>
      </section>

      {/* 選択日の日別明細 */}
      <section>
        <div className="mb-2 flex items-center justify-between px-0.5">
          <h3 className="text-sm font-extrabold text-slate-800">
            {selectedDate} の明細（{selectedDayRecords.length}件）
          </h3>
        </div>

        {selectedDayRecords.length > 0 ? (
          <div className="space-y-2.5">
            {selectedDayRecords.map((record) => (
              <BetRecordCard
                key={record.id}
                record={record}
                onOpenSettle={onOpenSettle}
                onEdit={onEditRecord}
                onRequestDelete={onRequestDelete}
              />
            ))}
          </div>
        ) : (
          <div className="rounded-2xl border border-dashed border-slate-200 bg-white px-4 py-6 text-center text-xs font-medium text-slate-400">
            この日の登録データはありません
          </div>
        )}
      </section>
    </div>
  );
}
