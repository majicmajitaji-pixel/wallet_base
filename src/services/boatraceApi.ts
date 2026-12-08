import { getKyoteiVenueCode } from '../constants/venues';
import type { BetRecord, Ticket } from '../types/bet';
import { normalizeCombination } from '../utils/ticketExpander';

/** Boatrace Open API v2 の 1 払戻エントリ */
export interface BoatraceApiPayoutItem {
  combination?: string;
  payout?: number;
  popularity?: number;
}

/** Boatrace Open API v2 の賭式別払戻オブジェクト */
export interface BoatraceApiPayouts {
  win?: BoatraceApiPayoutItem[];
  place?: BoatraceApiPayoutItem[];
  exacta?: BoatraceApiPayoutItem[];
  quinella?: BoatraceApiPayoutItem[];
  quinella_place?: BoatraceApiPayoutItem[];
  trifecta?: BoatraceApiPayoutItem[];
  trio?: BoatraceApiPayoutItem[];
}

/** Boatrace Open API v2 の 1 レース結果 */
export interface BoatraceApiRaceResult {
  race_date?: string;
  race_stadium_number: number;
  race_number: number;
  /** レース中止・不成立フラグ */
  is_canceled?: boolean;
  race_is_canceled?: boolean;
  payouts?: BoatraceApiPayouts | null;
}

/** Boatrace Open API v2 の日別レスポンス */
export interface BoatraceApiDayResponse {
  results?: BoatraceApiRaceResult[];
}

/** 日別 JSON 取得結果 */
export type BoatraceFetchResult =
  | { status: 'ok'; results: BoatraceApiRaceResult[] }
  | { status: 'not_found' }
  | { status: 'error'; message: string };

/** 自動照合で確定した 1 レコード分の精算結果 */
export interface BoatraceAutoSettleItem {
  record: BetRecord;
  tickets: Ticket[];
  totalPayout: number;
}

/** 一括自動照合のサマリー */
export interface BoatraceAutoSettleSummary {
  settled: BoatraceAutoSettleItem[];
  unmatchedCount: number;
  skippedNoTicketsCount: number;
  notPublishedDates: string[];
  errorMessage?: string;
}

/** API キーと本アプリ賭式名の対応表 */
const API_PAYOUT_MAP: Array<{
  key: keyof BoatraceApiPayouts;
  betType: string;
  ordered: boolean;
}> = [
  { key: 'win', betType: '単勝', ordered: false },
  { key: 'place', betType: '複勝', ordered: false },
  { key: 'exacta', betType: '2連単', ordered: true },
  { key: 'quinella', betType: '2連複', ordered: false },
  { key: 'quinella_place', betType: '拡連複', ordered: false },
  { key: 'trifecta', betType: '3連単', ordered: true },
  { key: 'trio', betType: '3連複', ordered: false },
];

/**
 * 文字列から艇番配列を抽出し、本アプリの正規化表記へ変換する
 * 例: ("1-2-3", true) -> "01>02>03" / ("3=1", false) -> "01-03" / ("4", false) -> "04"
 */
export function normalizeBoatraceCombination(raw: string, ordered: boolean): string {
  const matches = raw.match(/\d+/g);
  if (!matches || matches.length === 0) return '';
  const nums = matches.map((m) => Number(m)).filter((n) => Number.isInteger(n) && n >= 1 && n <= 6);
  if (nums.length === 0) return '';
  return normalizeCombination(nums, ordered);
}

/**
 * Boatrace Open API v2 の日付別 JSON URL を組み立てる
 * https://boatraceopenapi.github.io/results/v2/{YYYY}/{YYYYMMDD}.json
 */
export function buildBoatraceResultsUrl(date: string): string {
  const digits = date.replace(/-/g, '');
  if (!/^\d{8}$/.test(digits)) {
    throw new Error(`開催日の形式が不正です（YYYY-MM-DD を指定してください）: ${date}`);
  }
  const year = digits.slice(0, 4);
  return `https://boatraceopenapi.github.io/results/v2/${year}/${digits}.json`;
}

/** 指定の払戻配列に有効な確定払戻エントリが 1 件以上あるか判定 */
function hasValidPayoutItems(
  items: readonly BoatraceApiPayoutItem[] | null | undefined,
  ordered: boolean,
): boolean {
  if (!Array.isArray(items) || items.length === 0) return false;
  return items.some(
    (item) =>
      item &&
      typeof item.combination === 'string' &&
      normalizeBoatraceCombination(item.combination, ordered) !== '' &&
      typeof item.payout === 'number' &&
      Number.isFinite(item.payout) &&
      item.payout > 0,
  );
}

/**
 * レース結果が確定済みであり、対象買い目の賭式に対する払戻データが有効に揃っているか判定する
 * （結果確定前の payouts: { win: null, trifecta: null, ... } や空配列、中止レースをハズレ誤判定しないためのガード）
 */
export function hasConfirmedPayoutsForTickets(
  tickets: readonly Ticket[],
  raceResult: BoatraceApiRaceResult | undefined,
): boolean {
  if (!raceResult || !raceResult.payouts) return false;
  if (raceResult.is_canceled || raceResult.race_is_canceled) return false;

  const payouts = raceResult.payouts;
  const hasAnyConfirmedPayout = API_PAYOUT_MAP.some((mapping) =>
    hasValidPayoutItems(payouts[mapping.key], mapping.ordered),
  );
  if (!hasAnyConfirmedPayout) return false;

  // ユーザーが購入した各賭式の払戻データが確定していることも確認
  const requiredMappings = new Map<keyof BoatraceApiPayouts, boolean>();
  for (const ticket of tickets) {
    const mapping = API_PAYOUT_MAP.find((m) => m.betType === ticket.betType);
    if (mapping) {
      requiredMappings.set(mapping.key, mapping.ordered);
    }
  }

  for (const [key, ordered] of requiredMappings.entries()) {
    if (!hasValidPayoutItems(payouts[key], ordered)) {
      return false;
    }
  }

  return true;
}

/**
 * 1 レースの API 結果とユーザーの買い目配列を照合する純粋関数
 * 払戻額計算: Math.floor(stake / 100) * payoutPer100
 */
export function matchBoatraceTickets(
  tickets: readonly Ticket[],
  raceResult: BoatraceApiRaceResult,
): { tickets: Ticket[]; totalPayout: number; hitTicketCount: number } {
  // (betType + "|" + normalizedCombination) -> 100円あたり払戻額の合計（同着等も合算対応）
  const payoutLookup = new Map<string, number>();

  if (raceResult.payouts) {
    for (const mapping of API_PAYOUT_MAP) {
      const items = raceResult.payouts[mapping.key];
      if (!Array.isArray(items)) continue;

      for (const item of items) {
        if (
          typeof item.combination !== 'string' ||
          typeof item.payout !== 'number' ||
          !Number.isFinite(item.payout) ||
          item.payout < 0
        ) {
          continue;
        }
        const normalized = normalizeBoatraceCombination(item.combination, mapping.ordered);
        if (!normalized) continue;
        const lookupKey = `${mapping.betType}|${normalized}`;
        payoutLookup.set(lookupKey, (payoutLookup.get(lookupKey) ?? 0) + Math.floor(item.payout));
      }
    }
  }

  let totalPayout = 0;
  let hitTicketCount = 0;

  const settledTickets: Ticket[] = tickets.map((ticket) => {
    const mapping = API_PAYOUT_MAP.find((m) => m.betType === ticket.betType);
    const ordered = mapping?.ordered ?? ticket.combination.includes('>');
    const normalizedUserCombo = normalizeBoatraceCombination(ticket.combination, ordered);
    const lookupKey = `${ticket.betType}|${normalizedUserCombo}`;
    const payoutPer100 = payoutLookup.get(lookupKey) ?? 0;

    const ticketPayout =
      payoutPer100 > 0 ? Math.floor(Math.max(0, ticket.stake) / 100) * payoutPer100 : 0;

    if (ticketPayout > 0) {
      hitTicketCount += 1;
      totalPayout += ticketPayout;
    }

    return {
      ...ticket,
      payout: ticketPayout,
    };
  });

  return {
    tickets: settledTickets,
    totalPayout,
    hitTicketCount,
  };
}

/**
 * 指定日の Boatrace Open API JSON を取得する
 */
export async function fetchBoatraceDayResults(
  date: string,
  fetchImpl: typeof fetch = fetch,
): Promise<BoatraceFetchResult> {
  try {
    const url = buildBoatraceResultsUrl(date);
    const response = await fetchImpl(url, {
      headers: { Accept: 'application/json' },
    });

    if (response.status === 404) {
      return { status: 'not_found' };
    }
    if (!response.ok) {
      return {
        status: 'error',
        message: `競艇結果 API の取得に失敗しました（HTTP ${response.status}）`,
      };
    }

    const json = (await response.json()) as BoatraceApiDayResponse;
    const results = Array.isArray(json.results) ? json.results : [];
    if (results.length === 0) {
      return { status: 'not_found' };
    }
    return { status: 'ok', results };
  } catch {
    return {
      status: 'error',
      message: 'ネットワークエラーにより競艇結果を取得できませんでした。',
    };
  }
}

/**
 * 結果待ちの競艇レコードを一括で Boatrace Open API と自動照合する
 */
export async function autoSettleKyoteiRecords(
  pendingRecords: readonly BetRecord[],
  fetchImpl: typeof fetch = fetch,
): Promise<BoatraceAutoSettleSummary> {
  const kyoteiPending = pendingRecords.filter(
    (r) => r.sport === 'kyotei' && r.payout === null,
  );

  const settled: BoatraceAutoSettleItem[] = [];
  const notPublishedDates: string[] = [];
  let unmatchedCount = 0;
  let skippedNoTicketsCount = 0;
  let errorMessage: string | undefined;

  // 日付単位でグループ化し、同一日の API 呼び出しを 1 回にまとめる
  const byDate = new Map<string, BetRecord[]>();
  for (const rec of kyoteiPending) {
    if (rec.tickets.length === 0) {
      skippedNoTicketsCount += 1;
      continue;
    }
    const list = byDate.get(rec.date) ?? [];
    list.push(rec);
    byDate.set(rec.date, list);
  }

  for (const [date, dayRecords] of byDate.entries()) {
    const fetched = await fetchBoatraceDayResults(date, fetchImpl);

    if (fetched.status === 'not_found') {
      notPublishedDates.push(date);
      unmatchedCount += dayRecords.length;
      continue;
    }

    if (fetched.status === 'error') {
      errorMessage = fetched.message;
      unmatchedCount += dayRecords.length;
      continue;
    }

    for (const rec of dayRecords) {
      const stadiumCode = getKyoteiVenueCode(rec.venue);
      if (!stadiumCode) {
        unmatchedCount += 1;
        continue;
      }
      const stadiumNum = Number(stadiumCode);
      const raceResult = fetched.results.find(
        (item) =>
          Number(item.race_stadium_number) === stadiumNum &&
          Number(item.race_number) === rec.raceNumber,
      );

      // 結果未確定・payouts 中身が空/null・レース中止の場合は精算せず結果待ちのまま維持
      if (!hasConfirmedPayoutsForTickets(rec.tickets, raceResult) || !raceResult) {
        unmatchedCount += 1;
        continue;
      }

      const matched = matchBoatraceTickets(rec.tickets, raceResult);
      settled.push({
        record: rec,
        tickets: matched.tickets,
        totalPayout: matched.totalPayout,
      });
    }
  }

  return {
    settled,
    unmatchedCount,
    skippedNoTicketsCount,
    notPublishedDates,
    errorMessage,
  };
}
