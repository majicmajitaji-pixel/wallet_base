import { getBetTypeDefinition } from '../constants/betTypes';
import type { BetRecord, SportType, Ticket } from '../types/bet';
import { formatLocalDate } from '../utils/calcStats';
import { normalizeCombination } from '../utils/ticketExpander';

/** モード 1（明細スクショ読み取り）の抽出結果 */
export interface OcrTicketExtraction {
  sport: SportType;
  date: string;
  venue: string;
  raceNumber: number;
  betTypes: string[];
  tickets: Ticket[];
  stake: number;
  totalPayout: number | null;
  memo?: string;
  /** モック解析モードで生成されたか */
  isMock: boolean;
}

/** モード 2（払戻一覧スクショ読み取り）の 1 賭式エントリ */
export interface OcrPayoutEntry {
  betType: string;
  combination: string;
  payoutPer100: number;
}

/** モード 2 の抽出結果 */
export interface OcrResultExtraction {
  payouts: OcrPayoutEntry[];
  isMock: boolean;
}

/** Workers プロキシの URL（未設定時はモック解析モードで動作） */
export function getOcrWorkerUrl(): string | null {
  const url = import.meta.env.VITE_OCR_WORKER_URL;
  return typeof url === 'string' && url.trim() !== '' ? url.trim() : null;
}

/** 任意の買い目文字列を賭式ルールに合わせて正規化 */
export function normalizeOcrCombination(
  betType: string,
  rawCombination: string,
  sport?: SportType,
): string {
  const matches = rawCombination.match(/\d+/g);
  if (!matches || matches.length === 0) return rawCombination.trim();
  const nums = matches.map((m) => Number(m)).filter((n) => Number.isInteger(n) && n >= 1);
  if (nums.length === 0) return rawCombination.trim();

  const def = getBetTypeDefinition(betType, sport);
  const ordered = def ? def.ordered : rawCombination.includes('>');
  return normalizeCombination(nums, ordered);
}

/**
 * 結果スクショから抽出した払戻リストとユーザーの買い目配列を突合する純粋関数
 * 払戻額計算: Math.floor(ticket.stake / 100) * payoutPer100
 */
export function settleTicketsByPayoutList(
  tickets: readonly Ticket[],
  payouts: readonly OcrPayoutEntry[],
  sport?: SportType,
): { tickets: Ticket[]; totalPayout: number; hitTicketCount: number } {
  const payoutMap = new Map<string, number>();

  for (const entry of payouts) {
    if (
      typeof entry.betType !== 'string' ||
      typeof entry.combination !== 'string' ||
      typeof entry.payoutPer100 !== 'number' ||
      !Number.isFinite(entry.payoutPer100) ||
      entry.payoutPer100 < 0
    ) {
      continue;
    }
    const normalized = normalizeOcrCombination(entry.betType, entry.combination, sport);
    const key = `${entry.betType}|${normalized}`;
    payoutMap.set(key, (payoutMap.get(key) ?? 0) + Math.floor(entry.payoutPer100));
  }

  let totalPayout = 0;
  let hitTicketCount = 0;

  const settledTickets: Ticket[] = tickets.map((ticket) => {
    const normalized = normalizeOcrCombination(ticket.betType, ticket.combination, sport);
    const key = `${ticket.betType}|${normalized}`;
    const payoutPer100 = payoutMap.get(key) ?? 0;
    const payout =
      payoutPer100 > 0 ? Math.floor(Math.max(0, ticket.stake) / 100) * payoutPer100 : 0;

    if (payout > 0) {
      hitTicketCount += 1;
      totalPayout += payout;
    }

    return {
      ...ticket,
      payout,
    };
  });

  return {
    tickets: settledTickets,
    totalPayout,
    hitTicketCount,
  };
}

/** File を Base64（data URL のヘッダ除去済み）へ変換 */
export function fileToBase64(file: File): Promise<{ base64: string; mimeType: string }> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('画像ファイルの読み込みに失敗しました。'));
    reader.onload = () => {
      const result = typeof reader.result === 'string' ? reader.result : '';
      const commaIdx = result.indexOf(',');
      const base64 = commaIdx >= 0 ? result.slice(commaIdx + 1) : result;
      resolve({
        base64,
        mimeType: file.type || 'image/png',
      });
    };
    reader.readAsDataURL(file);
  });
}

/**
 * モード 1：デモ用の明細スクショ解析（即PAT / テレボート）
 */
export function runDemoTicketOcr(sport: SportType): OcrTicketExtraction {
  const today = formatLocalDate(new Date());

  if (sport === 'kyotei') {
    const tickets: Ticket[] = [
      { betType: '3連単', combination: '01>02>03', stake: 500, payout: null },
      { betType: '3連単', combination: '01>02>04', stake: 500, payout: null },
      { betType: '3連単', combination: '01>03>02', stake: 500, payout: null },
      { betType: '3連単', combination: '01>03>04', stake: 500, payout: null },
    ];
    return {
      sport: 'kyotei',
      date: today,
      venue: '住之江',
      raceNumber: 12,
      betTypes: ['3連単'],
      tickets,
      stake: 2000,
      totalPayout: null,
      memo: 'テレボート明細デモ読取',
      isMock: true,
    };
  }

  const tickets: Ticket[] = [
    { betType: '馬連', combination: '02-07', stake: 500, payout: null },
    { betType: '馬連', combination: '02-11', stake: 500, payout: null },
    { betType: '馬連', combination: '07-11', stake: 500, payout: null },
  ];
  return {
    sport: 'keiba',
    date: today,
    venue: '東京',
    raceNumber: 11,
    betTypes: ['馬連'],
    tickets,
    stake: 1500,
    totalPayout: null,
    memo: '即PAT明細デモ読取',
    isMock: true,
  };
}

/**
 * モード 2：デモ用の払戻一覧スクショ解析
 * 対象レコードの先頭買い目に的中するリアルな払戻データを生成する
 */
export function runDemoResultOcr(record: BetRecord): OcrResultExtraction {
  const firstTicket = record.tickets[0];
  if (firstTicket) {
    const mockPayoutPer100 = record.sport === 'kyotei' ? 1480 : 1260;
    return {
      payouts: [
        {
          betType: firstTicket.betType,
          combination: firstTicket.combination,
          payoutPer100: mockPayoutPer100,
        },
      ],
      isMock: true,
    };
  }

  return {
    payouts: [
      {
        betType: record.betTypes[0] ?? '単勝',
        combination: '01',
        payoutPer100: 540,
      },
    ],
    isMock: true,
  };
}

/**
 * モード 1：明細スクショを解析する（Workers 未接続時はモック解析へフォールバック）
 */
export async function parseTicketScreenshot(
  file: File,
  fallbackSport: SportType,
  fetchImpl: typeof fetch = fetch,
): Promise<OcrTicketExtraction> {
  const workerUrl = getOcrWorkerUrl();
  if (!workerUrl) {
    // API 未接続時はモック解析モードで即時返却
    return runDemoTicketOcr(fallbackSport);
  }

  const { base64, mimeType } = await fileToBase64(file);
  const response = await fetchImpl(workerUrl, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      mode: 'ticket',
      imageBase64: base64,
      mimeType,
    }),
  });

  if (!response.ok) {
    throw new Error(`スクショ解析 API でエラーが発生しました（HTTP ${response.status}）`);
  }

  const data = (await response.json()) as {
    sport?: SportType;
    date?: string;
    venue?: string;
    raceNumber?: number;
    tickets?: Array<{ betType: string; combination: string; stake: number }>;
    totalPayout?: number | null;
  };

  const sport: SportType = data.sport === 'kyotei' ? 'kyotei' : 'keiba';
  const rawTickets = Array.isArray(data.tickets) ? data.tickets : [];
  const tickets: Ticket[] = rawTickets.map((t) => ({
    betType: t.betType,
    combination: normalizeOcrCombination(t.betType, t.combination, sport),
    stake: Math.max(0, Math.floor(Number(t.stake) || 0)),
    payout: null,
  }));
  const stake = tickets.reduce((sum, t) => sum + t.stake, 0);
  const betTypes = Array.from(new Set(tickets.map((t) => t.betType)));

  return {
    sport,
    date: data.date && /^\d{4}-\d{2}-\d{2}$/.test(data.date)
      ? data.date
      : formatLocalDate(new Date()),
    venue: data.venue || (sport === 'kyotei' ? '住之江' : '東京'),
    raceNumber:
      typeof data.raceNumber === 'number' && data.raceNumber >= 1 && data.raceNumber <= 12
        ? Math.floor(data.raceNumber)
        : 11,
    betTypes: betTypes.length > 0 ? betTypes : [sport === 'kyotei' ? '3連単' : '馬連'],
    tickets,
    stake,
    totalPayout:
      typeof data.totalPayout === 'number' && Number.isFinite(data.totalPayout)
        ? Math.max(0, Math.floor(data.totalPayout))
        : null,
    isMock: false,
  };
}

/**
 * モード 2：払戻一覧スクショを解析する（Workers 未接続時はモック解析へフォールバック）
 */
export async function parseResultScreenshot(
  file: File,
  targetRecord: BetRecord,
  fetchImpl: typeof fetch = fetch,
): Promise<OcrResultExtraction> {
  const workerUrl = getOcrWorkerUrl();
  if (!workerUrl) {
    return runDemoResultOcr(targetRecord);
  }

  const { base64, mimeType } = await fileToBase64(file);
  const response = await fetchImpl(workerUrl, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      mode: 'result',
      sport: targetRecord.sport,
      imageBase64: base64,
      mimeType,
    }),
  });

  if (!response.ok) {
    throw new Error(`払戻スクショ解析 API でエラーが発生しました（HTTP ${response.status}）`);
  }

  const data = (await response.json()) as { payouts?: OcrPayoutEntry[] };
  return {
    payouts: Array.isArray(data.payouts) ? data.payouts : [],
    isMock: false,
  };
}
