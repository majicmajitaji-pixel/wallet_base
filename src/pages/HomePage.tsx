import { Clock, PlusCircle, RefreshCw, Sparkles } from 'lucide-react';
import { AnimatedNumber } from '../components/AnimatedNumber';
import { BetRecordCard } from '../components/BetRecordCard';
import { getSportTheme } from '../constants/theme';
import type { BetRecord, PeriodFilter, SportFilter } from '../types/bet';
import { calcStats, filterRecordsByPeriod, filterRecordsBySport } from '../utils/calcStats';

interface HomePageProps {
  records: BetRecord[];
  sportFilter: SportFilter;
  periodFilter: PeriodFilter;
  isSyncingKyotei: boolean;
  onChangePeriod: (period: PeriodFilter) => void;
  onOpenInput: () => void;
  onOpenSettle: (record: BetRecord) => void;
  onAutoSyncKyotei: () => void;
  onEditRecord: (record: BetRecord) => void;
  onRequestDelete: (record: BetRecord) => void;
  onLoadSampleData: () => void;
}

const PERIOD_OPTIONS: { id: PeriodFilter; label: string }[] = [
  { id: 'today', label: '今日' },
  { id: 'week', label: '今週' },
  { id: 'month', label: '今月' },
  { id: 'year', label: '今年' },
  { id: 'all', label: '全期間' },
];

/**
 * ホーム画面：期間切替・KPI ヒーローカード・結果待ちセクション・確定済み履歴リスト
 */
export function HomePage({
  records,
  sportFilter,
  periodFilter,
  isSyncingKyotei,
  onChangePeriod,
  onOpenInput,
  onOpenSettle,
  onAutoSyncKyotei,
  onEditRecord,
  onRequestDelete,
  onLoadSampleData,
}: HomePageProps) {
  const theme = getSportTheme(sportFilter);
  const sportFiltered = filterRecordsBySport(records, sportFilter);
  const filtered = filterRecordsByPeriod(sportFiltered, periodFilter);
  const stats = calcStats(filtered);

  const pendingRecords = filtered.filter((r) => r.payout === null);
  const settledRecords = filtered.filter((r) => r.payout !== null);

  return (
    <div className="space-y-4">
      {/* 期間切替ピル */}
      <div
        role="tablist"
        aria-label="集計期間"
        className="grid grid-cols-5 gap-1 rounded-2xl bg-slate-200/70 p-1"
      >
        {PERIOD_OPTIONS.map((opt) => {
          const active = periodFilter === opt.id;
          return (
            <button
              key={opt.id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => onChangePeriod(opt.id)}
              className={`min-h-[38px] rounded-xl text-xs font-extrabold transition-all ${
                active
                  ? `bg-white ${theme.accentText} shadow-xs`
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {opt.label}
            </button>
          );
        })}
      </div>

      {/* KPI ヒーローカード */}
      <section className="rounded-2xl border border-slate-100 bg-white p-4 shadow-sm">
        <div className="flex items-start justify-between gap-3">
          <div>
            <p className="text-xs font-bold text-slate-500">純収支（確定済み）</p>
            <div
              className={`tabular-nums mt-1 text-3xl font-black tracking-tight ${
                stats.netProfit > 0
                  ? 'text-emerald-600'
                  : stats.netProfit < 0
                    ? 'text-rose-600'
                    : 'text-slate-900'
              }`}
            >
              <AnimatedNumber
                value={stats.netProfit}
                format={(v) => {
                  const rounded = Math.round(v);
                  const sign = rounded > 0 ? '+' : rounded < 0 ? '-' : '';
                  return `${sign}¥${Math.abs(rounded).toLocaleString('ja-JP')}`;
                }}
              />
            </div>
          </div>

          <div className="rounded-2xl bg-slate-50 px-3.5 py-2 text-right">
            <p className="text-[11px] font-bold text-slate-500">回収率</p>
            <div
              className={`tabular-nums mt-0.5 text-xl font-black ${
                stats.totalStake === 0
                  ? 'text-slate-400'
                  : stats.recoveryRate >= 100
                    ? 'text-emerald-600'
                    : 'text-slate-800'
              }`}
            >
              {stats.totalStake === 0 ? (
                '--%'
              ) : (
                <AnimatedNumber
                  value={stats.recoveryRate}
                  format={(v) => `${v.toFixed(1)}%`}
                />
              )}
            </div>
          </div>
        </div>

        {/* サブ指標 3カラム */}
        <dl className="mt-4 grid grid-cols-3 gap-2 border-t border-slate-100 pt-3">
          <div className="rounded-xl bg-slate-50/80 px-2.5 py-2">
            <dt className="text-[10px] font-bold text-slate-400">総投資</dt>
            <dd className="tabular-nums mt-0.5 text-sm font-extrabold text-slate-800">
              ¥{stats.totalStake.toLocaleString('ja-JP')}
            </dd>
          </div>
          <div className="rounded-xl bg-slate-50/80 px-2.5 py-2">
            <dt className="text-[10px] font-bold text-slate-400">総回収</dt>
            <dd className="tabular-nums mt-0.5 text-sm font-extrabold text-slate-800">
              ¥{stats.totalPayout.toLocaleString('ja-JP')}
            </dd>
          </div>
          <div className="rounded-xl bg-slate-50/80 px-2.5 py-2">
            <dt className="text-[10px] font-bold text-slate-400">的中率</dt>
            <dd className="tabular-nums mt-0.5 text-sm font-extrabold text-slate-800">
              {stats.settledCount === 0
                ? '--%'
                : `${stats.hitRate.toFixed(1)}%`}
              <span className="ml-1 text-[10px] font-semibold text-slate-400">
                ({stats.hitCount}/{stats.settledCount})
              </span>
            </dd>
          </div>
        </dl>
      </section>

      {/* 結果待ちセクション（未確定レコードがある場合のみ別枠表示） */}
      {pendingRecords.length > 0 && (
        <section className="rounded-2xl border border-amber-200 bg-amber-50/60 p-3.5">
          <div className="mb-2 flex items-center justify-between gap-2">
            <div>
              <div className="flex items-center gap-1.5">
                <Clock className="h-4 w-4 text-amber-600" />
                <h2 className="text-sm font-extrabold text-amber-900">
                  結果待ち（{stats.pendingCount}件）
                </h2>
              </div>
              <p className="tabular-nums mt-0.5 text-[11px] font-bold text-amber-800/85">
                未確定 ¥{stats.pendingStake.toLocaleString('ja-JP')}
              </p>
            </div>

            <button
              type="button"
              disabled={isSyncingKyotei}
              onClick={onAutoSyncKyotei}
              className="inline-flex min-h-[38px] shrink-0 items-center gap-1.5 rounded-xl bg-sky-600 px-3 py-1.5 text-xs font-extrabold text-white shadow-xs transition-transform hover:bg-sky-700 active:scale-95 disabled:opacity-60"
            >
              <RefreshCw
                className={`h-3.5 w-3.5 ${isSyncingKyotei ? 'animate-spin' : ''}`}
              />
              <span>{isSyncingKyotei ? '照合中...' : '🚤 競艇API自動照合'}</span>
            </button>
          </div>
          <p className="mb-2.5 text-[11px] font-medium text-amber-800/80">
            カードをタップすると手動精算・払戻スクショ照合ができます
          </p>
          <div className="space-y-2">
            {pendingRecords.map((record) => (
              <BetRecordCard
                key={record.id}
                record={record}
                onOpenSettle={onOpenSettle}
              />
            ))}
          </div>
        </section>
      )}

      {/* 確定済み履歴リスト */}
      <section>
        <div className="mb-2.5 flex items-center justify-between px-0.5">
          <h2 className="text-sm font-extrabold text-slate-800">
            確定済みの履歴（{settledRecords.length}件）
          </h2>
        </div>

        {settledRecords.length > 0 ? (
          <div className="space-y-2.5">
            {settledRecords.map((record) => (
              <BetRecordCard
                key={record.id}
                record={record}
                onEdit={onEditRecord}
                onRequestDelete={onRequestDelete}
              />
            ))}
          </div>
        ) : (
          <div className="rounded-2xl border border-dashed border-slate-200 bg-white px-5 py-8 text-center">
            <p className="text-sm font-bold text-slate-700">
              {records.length === 0
                ? 'まだ収支データがありません'
                : 'この条件の確定済み履歴はありません'}
            </p>
            <p className="mt-1 text-xs text-slate-500">
              {records.length === 0
                ? '下の「＋」ボタンから買い目を登録するか、サンプルデータで動作を試せます。'
                : '期間または競技フィルタを切り替えてご確認ください。'}
            </p>
            <div className="mt-4 flex flex-col gap-2 sm:flex-row sm:justify-center">
              <button
                type="button"
                onClick={onOpenInput}
                style={{ backgroundImage: theme.buttonGradient }}
                className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl px-4 text-xs font-extrabold text-white shadow-sm active:scale-95"
              >
                <PlusCircle className="h-4 w-4" />
                買い目を登録する
              </button>
              {records.length === 0 && (
                <button
                  type="button"
                  onClick={onLoadSampleData}
                  className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-4 text-xs font-extrabold text-slate-700 hover:bg-slate-100 active:scale-95"
                >
                  <Sparkles className="h-4 w-4 text-indigo-500" />
                  デモ用サンプルを試す
                </button>
              )}
            </div>
          </div>
        )}
      </section>
    </div>
  );
}
