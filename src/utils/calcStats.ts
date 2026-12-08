import type {
  BetRecord,
  GroupStats,
  PeriodFilter,
  ResultStatus,
  SportFilter,
  StatsSummary,
} from '../types/bet';

/**
 * 割合（%）を小数第1位まで安全に丸めて算出する（ゼロ除算ガード付き）
 * 浮動小数点誤差を抑えるため、分子に 1000 を乗じた整数ベースで四捨五入してから 10 で割る
 */
export function calcPercentage(numerator: number, denominator: number): number {
  if (denominator <= 0 || !Number.isFinite(numerator) || !Number.isFinite(denominator)) {
    return 0;
  }
  return Math.round((numerator * 1000) / denominator) / 10;
}

/**
 * 1レースの判定区分を返す（純粋関数）
 * - payout === null       -> 'pending'（結果待ち）
 * - payout === 0          -> 'miss'（ハズレ）
 * - payout > stake        -> 'hit'（的中・プラス）
 * - 0 < payout <= stake   -> 'torigami'（トリガミ）
 */
export function judgeBetRecord(record: Pick<BetRecord, 'stake' | 'payout'>): ResultStatus {
  if (record.payout === null) {
    return 'pending';
  }
  if (record.payout === 0) {
    return 'miss';
  }
  if (record.payout > record.stake) {
    return 'hit';
  }
  return 'torigami';
}

/**
 * 収支サマリーを算出する（純粋関数）
 * - payout !== null の確定済みレコードのみで純収支・回収率・的中率を計算
 * - payout === null は「結果待ち」として pendingCount / pendingStake に分離集計
 * - ゼロ除算ガード付き（総投資0円時は回収率0、確定0件時は的中率0）
 */
export function calcStats(records: readonly BetRecord[]): StatsSummary {
  let totalStake = 0;
  let totalPayout = 0;
  let hitCount = 0;
  let settledCount = 0;
  let pendingCount = 0;
  let pendingStake = 0;

  for (const record of records) {
    const safeStake = Number.isFinite(record.stake) && record.stake > 0 ? record.stake : 0;

    if (record.payout === null) {
      pendingCount += 1;
      pendingStake += safeStake;
      continue;
    }

    const safePayout = Number.isFinite(record.payout) && record.payout > 0 ? record.payout : 0;
    settledCount += 1;
    totalStake += safeStake;
    totalPayout += safePayout;

    // 払戻が発生したレース（的中・トリガミ）を的中件数として計上
    if (safePayout > 0) {
      hitCount += 1;
    }
  }

  const netProfit = totalPayout - totalStake;
  const recoveryRate = calcPercentage(totalPayout, totalStake);
  const hitRate = calcPercentage(hitCount, settledCount);

  return {
    totalStake,
    totalPayout,
    netProfit,
    recoveryRate,
    hitCount,
    hitRate,
    settledCount,
    pendingCount,
    pendingStake,
  };
}

/** Date をローカル日付文字列 YYYY-MM-DD に変換 */
export function formatLocalDate(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

/** 競技フィルタでレコードを絞り込む（純粋関数） */
export function filterRecordsBySport(
  records: readonly BetRecord[],
  sportFilter: SportFilter,
): BetRecord[] {
  if (sportFilter === 'all') {
    return [...records];
  }
  return records.filter((record) => record.sport === sportFilter);
}

/**
 * 期間フィルタでレコードを絞り込む（純粋関数）
 * - today: 基準日と同一日
 * - week: 基準日を含む週（月曜始まり〜日曜終わり）
 * - month: 基準日と同一の年月
 * - year: 基準日と同一の年
 * - all: 全期間
 */
export function filterRecordsByPeriod(
  records: readonly BetRecord[],
  periodFilter: PeriodFilter,
  baseDate: Date = new Date(),
): BetRecord[] {
  if (periodFilter === 'all') {
    return [...records];
  }

  const todayStr = formatLocalDate(baseDate);

  if (periodFilter === 'today') {
    return records.filter((r) => r.date === todayStr);
  }

  if (periodFilter === 'month') {
    const yearMonth = todayStr.slice(0, 7); // YYYY-MM
    return records.filter((r) => r.date.startsWith(yearMonth));
  }

  if (periodFilter === 'year') {
    const year = todayStr.slice(0, 4); // YYYY
    return records.filter((r) => r.date.startsWith(year));
  }

  // week（月曜〜日曜）
  const dayOfWeek = baseDate.getDay(); // 0:日, 1:月, ..., 6:土
  const diffToMonday = dayOfWeek === 0 ? -6 : 1 - dayOfWeek;
  const monday = new Date(
    baseDate.getFullYear(),
    baseDate.getMonth(),
    baseDate.getDate() + diffToMonday,
  );
  const sunday = new Date(monday.getFullYear(), monday.getMonth(), monday.getDate() + 6);
  const startStr = formatLocalDate(monday);
  const endStr = formatLocalDate(sunday);

  return records.filter((r) => r.date >= startStr && r.date <= endStr);
}

/** 開催場別の集計ランキング（回収率降順・確定済みのみ対象） */
export function calcStatsByVenue(records: readonly BetRecord[]): GroupStats[] {
  const grouped = new Map<string, BetRecord[]>();
  for (const record of records) {
    if (record.payout === null) continue;
    const list = grouped.get(record.venue) ?? [];
    list.push(record);
    grouped.set(record.venue, list);
  }

  const result: GroupStats[] = [];
  for (const [key, groupRecords] of grouped.entries()) {
    result.push({ key, ...calcStats(groupRecords) });
  }

  return result.sort((a, b) => b.recoveryRate - a.recoveryRate || b.totalStake - a.totalStake);
}

/** 賭式別の集計ランキング（回収率降順・確定済みのみ対象） */
export function calcStatsByBetType(records: readonly BetRecord[]): GroupStats[] {
  const grouped = new Map<string, BetRecord[]>();
  for (const record of records) {
    if (record.payout === null) continue;
    const types = record.betTypes.length > 0 ? record.betTypes : ['未設定'];
    for (const betType of types) {
      const list = grouped.get(betType) ?? [];
      list.push(record);
      grouped.set(betType, list);
    }
  }

  const result: GroupStats[] = [];
  for (const [key, groupRecords] of grouped.entries()) {
    result.push({ key, ...calcStats(groupRecords) });
  }

  return result.sort((a, b) => b.recoveryRate - a.recoveryRate || b.totalStake - a.totalStake);
}
