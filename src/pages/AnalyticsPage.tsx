import { useMemo, useState } from 'react';
import {
  Area,
  AreaChart,
  CartesianGrid,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { getSportTheme } from '../constants/theme';
import type { BetRecord, SportFilter } from '../types/bet';
import {
  calcStats,
  calcStatsByBetType,
  calcStatsByVenue,
  filterRecordsBySport,
} from '../utils/calcStats';

interface AnalyticsPageProps {
  records: BetRecord[];
  sportFilter: SportFilter;
}

interface CumulativePoint {
  dateLabel: string;
  fullDate: string;
  dailyProfit: number;
  cumulativeProfit: number;
}

/**
 * 分析画面：累計収支エリアチャート・競馬 vs 競艇 比較・開催場別/賭式別回収率ランキング
 */
export function AnalyticsPage({ records, sportFilter }: AnalyticsPageProps) {
  const theme = getSportTheme(sportFilter);
  const [rankingTab, setRankingTab] = useState<'venue' | 'betType'>('venue');

  const filteredRecords = useMemo(
    () => filterRecordsBySport(records, sportFilter),
    [records, sportFilter],
  );

  // 累計収支推移データ（確定済みレコードを日付昇順で合算）
  const chartData = useMemo<CumulativePoint[]>(() => {
    const dailyMap = new Map<string, number>();
    for (const rec of filteredRecords) {
      if (rec.payout === null) continue;
      const profit = rec.payout - rec.stake;
      dailyMap.set(rec.date, (dailyMap.get(rec.date) ?? 0) + profit);
    }

    const sortedDates = Array.from(dailyMap.keys()).sort();
    let running = 0;
    return sortedDates.map((date) => {
      const dailyProfit = dailyMap.get(date) ?? 0;
      running += dailyProfit;
      return {
        dateLabel: date.slice(5).replace('-', '/'),
        fullDate: date,
        dailyProfit,
        cumulativeProfit: running,
      };
    });
  }, [filteredRecords]);

  // 競馬 vs 競艇 比較サマリー（全レコード対象）
  const keibaStats = useMemo(
    () => calcStats(filterRecordsBySport(records, 'keiba')),
    [records],
  );
  const kyoteiStats = useMemo(
    () => calcStats(filterRecordsBySport(records, 'kyotei')),
    [records],
  );

  // 開催場別・賭式別回収率ランキング
  const venueRankings = useMemo(
    () => calcStatsByVenue(filteredRecords),
    [filteredRecords],
  );
  const betTypeRankings = useMemo(
    () => calcStatsByBetType(filteredRecords),
    [filteredRecords],
  );
  const activeRankings = rankingTab === 'venue' ? venueRankings : betTypeRankings;

  return (
    <div className="space-y-4">
      {/* 1. 累計収支推移エリアチャート */}
      <section className="rounded-2xl border border-slate-100 bg-white p-4 shadow-sm">
        <div className="mb-3 flex items-center justify-between">
          <div>
            <h2 className="text-sm font-extrabold text-slate-900">累計収支推移</h2>
            <p className="text-[11px] font-medium text-slate-400">
              確定済みレースの日別累計損益（{theme.label}）
            </p>
          </div>
          {chartData.length > 0 && (
            <span
              className={`tabular-nums rounded-full px-2.5 py-0.5 text-xs font-extrabold ${
                chartData[chartData.length - 1].cumulativeProfit >= 0
                  ? 'bg-emerald-50 text-emerald-700'
                  : 'bg-rose-50 text-rose-600'
              }`}
            >
              {chartData[chartData.length - 1].cumulativeProfit >= 0 ? '+' : '-'}¥
              {Math.abs(
                chartData[chartData.length - 1].cumulativeProfit,
              ).toLocaleString('ja-JP')}
            </span>
          )}
        </div>

        {chartData.length > 0 ? (
          <div className="h-52 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart
                data={chartData}
                margin={{ top: 8, right: 8, left: -12, bottom: 0 }}
              >
                <defs>
                  <linearGradient id="profitAreaGradient" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor={theme.chartFill} stopOpacity={0.32} />
                    <stop offset="95%" stopColor={theme.chartFill} stopOpacity={0.02} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
                <XAxis
                  dataKey="dateLabel"
                  tick={{ fontSize: 11, fill: '#64748B' }}
                  tickLine={false}
                  axisLine={false}
                />
                <YAxis
                  tick={{ fontSize: 11, fill: '#64748B' }}
                  tickLine={false}
                  axisLine={false}
                  tickFormatter={(val: number) =>
                    Math.abs(val) >= 1000 ? `${Math.round(val / 1000)}k` : String(val)
                  }
                />
                <ReferenceLine y={0} stroke="#94A3B8" strokeDasharray="4 4" />
                <Tooltip
                  contentStyle={{
                    borderRadius: 12,
                    border: '1px solid #E2E8F0',
                    boxShadow: '0 8px 20px rgba(15,23,42,0.08)',
                    fontSize: 12,
                  }}
                  formatter={(value) => {
                    const num = Number(value ?? 0);
                    const sign = num > 0 ? '+' : num < 0 ? '-' : '';
                    return [
                      `${sign}¥${Math.abs(num).toLocaleString('ja-JP')}`,
                      '累計収支',
                    ];
                  }}
                  labelFormatter={(label) => `日付: ${String(label)}`}
                />
                <Area
                  type="monotone"
                  dataKey="cumulativeProfit"
                  stroke={theme.chartStroke}
                  strokeWidth={2.5}
                  fill="url(#profitAreaGradient)"
                  dot={{ r: 3.5, fill: theme.chartStroke, strokeWidth: 0 }}
                  activeDot={{ r: 5.5 }}
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        ) : (
          <div className="flex h-40 items-center justify-center rounded-xl bg-slate-50 text-xs font-medium text-slate-400">
            確定済みの収支データが登録されるとグラフが表示されます
          </div>
        )}
      </section>

      {/* 2. 競馬 vs 競艇 比較カード */}
      <section className="rounded-2xl border border-slate-100 bg-white p-4 shadow-sm">
        <h2 className="mb-3 text-sm font-extrabold text-slate-900">
          🐎 競馬 vs 🚤 競艇 比較
        </h2>
        <div className="grid grid-cols-2 gap-2.5">
          {/* 競馬 */}
          <div className="rounded-2xl border border-emerald-100 bg-emerald-50/45 p-3">
            <div className="flex items-center justify-between">
              <span className="text-xs font-extrabold text-emerald-800">🐎 競馬</span>
              <span className="text-[11px] font-bold text-emerald-700/80">
                {keibaStats.settledCount}戦
              </span>
            </div>
            <p
              className={`tabular-nums mt-2 text-lg font-black ${
                keibaStats.netProfit > 0
                  ? 'text-emerald-600'
                  : keibaStats.netProfit < 0
                    ? 'text-rose-600'
                    : 'text-slate-800'
              }`}
            >
              {keibaStats.netProfit > 0 ? '+' : keibaStats.netProfit < 0 ? '-' : ''}¥
              {Math.abs(keibaStats.netProfit).toLocaleString('ja-JP')}
            </p>
            <div className="mt-2 space-y-1 text-[11px] font-semibold text-slate-600">
              <div className="flex justify-between">
                <span>回収率</span>
                <span className="tabular-nums font-extrabold text-slate-900">
                  {keibaStats.totalStake === 0 ? '--%' : `${keibaStats.recoveryRate}%`}
                </span>
              </div>
              <div className="flex justify-between">
                <span>的中率</span>
                <span className="tabular-nums font-extrabold text-slate-900">
                  {keibaStats.settledCount === 0 ? '--%' : `${keibaStats.hitRate}%`}
                </span>
              </div>
            </div>
          </div>

          {/* 競艇 */}
          <div className="rounded-2xl border border-sky-100 bg-sky-50/45 p-3">
            <div className="flex items-center justify-between">
              <span className="text-xs font-extrabold text-sky-800">🚤 競艇</span>
              <span className="text-[11px] font-bold text-sky-700/80">
                {kyoteiStats.settledCount}戦
              </span>
            </div>
            <p
              className={`tabular-nums mt-2 text-lg font-black ${
                kyoteiStats.netProfit > 0
                  ? 'text-emerald-600'
                  : kyoteiStats.netProfit < 0
                    ? 'text-rose-600'
                    : 'text-slate-800'
              }`}
            >
              {kyoteiStats.netProfit > 0 ? '+' : kyoteiStats.netProfit < 0 ? '-' : ''}¥
              {Math.abs(kyoteiStats.netProfit).toLocaleString('ja-JP')}
            </p>
            <div className="mt-2 space-y-1 text-[11px] font-semibold text-slate-600">
              <div className="flex justify-between">
                <span>回収率</span>
                <span className="tabular-nums font-extrabold text-slate-900">
                  {kyoteiStats.totalStake === 0 ? '--%' : `${kyoteiStats.recoveryRate}%`}
                </span>
              </div>
              <div className="flex justify-between">
                <span>的中率</span>
                <span className="tabular-nums font-extrabold text-slate-900">
                  {kyoteiStats.settledCount === 0 ? '--%' : `${kyoteiStats.hitRate}%`}
                </span>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* 3. 開催場別・賭式別 回収率ランキング */}
      <section className="rounded-2xl border border-slate-100 bg-white p-4 shadow-sm">
        <div className="mb-3 flex items-center justify-between gap-2">
          <h2 className="text-sm font-extrabold text-slate-900">回収率ランキング</h2>
          <div className="grid grid-cols-2 gap-1 rounded-xl bg-slate-100 p-0.5">
            <button
              type="button"
              onClick={() => setRankingTab('venue')}
              className={`min-h-[34px] rounded-lg px-2.5 text-xs font-bold transition-colors ${
                rankingTab === 'venue'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-500'
              }`}
            >
              開催場別
            </button>
            <button
              type="button"
              onClick={() => setRankingTab('betType')}
              className={`min-h-[34px] rounded-lg px-2.5 text-xs font-bold transition-colors ${
                rankingTab === 'betType'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-500'
              }`}
            >
              賭式別
            </button>
          </div>
        </div>

        {activeRankings.length > 0 ? (
          <div className="space-y-3">
            {activeRankings.map((item, idx) => {
              // 200% をバー幅 100% として可視化（中央 50% が損益分岐 100% ライン）
              const barPercent = Math.min(100, Math.max(4, (item.recoveryRate / 200) * 100));
              const isPlus = item.recoveryRate >= 100;
              return (
                <div key={item.key} className="space-y-1">
                  <div className="flex items-center justify-between text-xs">
                    <div className="flex items-center gap-2">
                      <span
                        className={`flex h-5 w-5 items-center justify-center rounded-full text-[10px] font-black ${
                          idx === 0
                            ? 'bg-amber-100 text-amber-800'
                            : 'bg-slate-100 text-slate-600'
                        }`}
                      >
                        {idx + 1}
                      </span>
                      <span className="font-extrabold text-slate-800">{item.key}</span>
                      <span className="text-[11px] font-medium text-slate-400">
                        {item.settledCount}戦
                      </span>
                    </div>
                    <div className="tabular-nums text-right">
                      <span
                        className={`font-black ${
                          isPlus ? 'text-emerald-600' : 'text-slate-700'
                        }`}
                      >
                        {item.totalStake === 0 ? '--%' : `${item.recoveryRate.toFixed(1)}%`}
                      </span>
                      <span
                        className={`ml-2 text-[11px] font-bold ${
                          item.netProfit >= 0 ? 'text-emerald-600' : 'text-rose-500'
                        }`}
                      >
                        {item.netProfit >= 0 ? '+' : '-'}¥
                        {Math.abs(item.netProfit).toLocaleString('ja-JP')}
                      </span>
                    </div>
                  </div>

                  {/* 進捗バー（中央の破線が 100% 基準線） */}
                  <div className="relative h-2.5 w-full overflow-hidden rounded-full bg-slate-100">
                    <div
                      style={{ width: `${barPercent}%` }}
                      className={`h-full rounded-full transition-all duration-500 ${
                        isPlus
                          ? 'bg-gradient-to-r from-emerald-500 to-teal-400'
                          : 'bg-gradient-to-r from-slate-400 to-slate-500'
                      }`}
                    />
                    <div
                      title="回収率 100% ライン"
                      className="pointer-events-none absolute bottom-0 left-1/2 top-0 w-px bg-slate-400/70"
                    />
                  </div>
                </div>
              );
            })}
            <p className="pt-1 text-right text-[10px] text-slate-400">
              ※ バー中央の線が回収率 100% ライン（最大表示 200%）
            </p>
          </div>
        ) : (
          <div className="rounded-xl bg-slate-50 px-4 py-6 text-center text-xs font-medium text-slate-400">
            ランキングを表示する確定済みデータがまだありません
          </div>
        )}
      </section>
    </div>
  );
}
