import { getBetTypeDefinition } from '../constants/betTypes';
import type { BetRecord, SportType, Ticket } from '../types/bet';
import { formatLocalDate } from '../utils/calcStats';
import { normalizeCombination } from '../utils/ticketExpander';

/** localStorage 保存キー（端末内のみに保存・バックアップJSONには含めない） */
export const GEMINI_API_KEY_STORAGE_KEY = 'turf_and_wave_gemini_api_key';
export const GEMINI_MODEL_STORAGE_KEY = 'turf_and_wave_gemini_model';

/** 既定の Gemini モデル（2026年12月時点の無料枠対応モデル） */
export const DEFAULT_GEMINI_MODEL = 'gemini-3.5-flash-lite';

/** 選択可能な Gemini モデル一覧 */
export const GEMINI_MODEL_OPTIONS: ReadonlyArray<{ id: string; label: string }> = [
  { id: 'gemini-3.5-flash-lite', label: 'Gemini 3.5 Flash-Lite（推奨・高速 / 無料枠）' },
  { id: 'gemini-3.8-flash', label: 'Gemini 3.8 Flash（高精度 / 無料枠）' },
  { id: 'gemini-4-hydrogen', label: 'Gemini 4 Hydrogen（最新 / 無料枠）' },
];

/** OCR の現在の接続モード */
export type OcrConnectionMode = 'worker' | 'gemini_direct' | 'mock';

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

/** ブラウザ環境で安全に localStorage へアクセスするヘルパー */
function getSafeLocalStorage(): Storage | null {
  try {
    if (typeof globalThis !== 'undefined' && 'localStorage' in globalThis && globalThis.localStorage) {
      return globalThis.localStorage;
    }
  } catch {
    return null;
  }
  return null;
}

/** Workers プロキシの URL（未設定時は null） */
export function getOcrWorkerUrl(): string | null {
  const url = import.meta.env.VITE_OCR_WORKER_URL;
  return typeof url === 'string' && url.trim() !== '' ? url.trim() : null;
}

/** 端末の localStorage に保存された Gemini API キーを取得 */
export function getStoredGeminiApiKey(): string | null {
  const storage = getSafeLocalStorage();
  if (!storage) return null;
  const raw = storage.getItem(GEMINI_API_KEY_STORAGE_KEY);
  const trimmed = typeof raw === 'string' ? raw.trim() : '';
  return trimmed !== '' ? trimmed : null;
}

/** 端末の localStorage に Gemini API キーを保存（空文字なら削除） */
export function saveGeminiApiKey(apiKey: string): void {
  const storage = getSafeLocalStorage();
  if (!storage) return;
  const trimmed = apiKey.trim();
  if (!trimmed) {
    storage.removeItem(GEMINI_API_KEY_STORAGE_KEY);
    return;
  }
  storage.setItem(GEMINI_API_KEY_STORAGE_KEY, trimmed);
}

/** 端末の localStorage から Gemini API キーを削除 */
export function clearGeminiApiKey(): void {
  const storage = getSafeLocalStorage();
  if (!storage) return;
  storage.removeItem(GEMINI_API_KEY_STORAGE_KEY);
}

/** 選択中の Gemini モデル ID を取得 */
export function getStoredGeminiModel(): string {
  const storage = getSafeLocalStorage();
  if (!storage) return DEFAULT_GEMINI_MODEL;
  const raw = storage.getItem(GEMINI_MODEL_STORAGE_KEY)?.trim();
  if (raw && GEMINI_MODEL_OPTIONS.some((m) => m.id === raw)) {
    return raw;
  }
  return DEFAULT_GEMINI_MODEL;
}

/** 使用する Gemini モデル ID を保存 */
export function saveGeminiModel(modelId: string): void {
  const storage = getSafeLocalStorage();
  if (!storage) return;
  if (GEMINI_MODEL_OPTIONS.some((m) => m.id === modelId)) {
    storage.setItem(GEMINI_MODEL_STORAGE_KEY, modelId);
  }
}

/** 現在の OCR 接続モードを返す */
export function getOcrConnectionMode(): OcrConnectionMode {
  if (getOcrWorkerUrl()) return 'worker';
  if (getStoredGeminiApiKey()) return 'gemini_direct';
  return 'mock';
}

/** 全角英数字・漢数字揺れを本アプリ標準の賭式名へ正規化 */
export function normalizeOcrBetType(rawBetType: string, sport?: SportType): string {
  const halfWidth = rawBetType
    .replace(/[０-９Ａ-Ｚａ-ｚ]/g, (ch) => String.fromCharCode(ch.charCodeAt(0) - 0xfee0))
    .replace(/\s+/g, '')
    .trim();

  const aliasMap: Record<string, string> = {
    単勝: '単勝',
    複勝: '複勝',
    枠連: '枠連',
    枠番連勝: '枠連',
    枠番連勝複式: '枠連',
    馬連: '馬連',
    馬番連勝: '馬連',
    馬番連勝複式: '馬連',
    馬単: '馬単',
    馬番連勝単式: '馬単',
    ワイド: sport === 'kyotei' ? '拡連複' : 'ワイド',
    拡大馬番連勝: 'ワイド',
    拡連複: sport === 'keiba' ? 'ワイド' : '拡連複',
    拡大2連勝複式: '拡連複',
    拡大二連勝複式: '拡連複',
    '2連単': '2連単',
    二連単: '2連単',
    '2連勝単式': '2連単',
    二連勝単式: '2連単',
    '2連複': '2連複',
    二連複: '2連複',
    '2連勝複式': '2連複',
    二連勝複式: '2連複',
    '3連単': '3連単',
    三連単: '3連単',
    '3連勝単式': '3連単',
    三連勝単式: '3連単',
    '3連複': '3連複',
    三連複: '3連複',
    '3連勝複式': '3連複',
    三連勝複式: '3連複',
    WIN5: 'WIN5',
    win5: 'WIN5',
  };

  return aliasMap[halfWidth] ?? halfWidth;
}

/** 開催場名の余分な接頭・接尾辞を除去して正規化 */
export function normalizeOcrVenue(rawVenue: string, sport: SportType): string {
  const cleaned = rawVenue
    .replace(/^ボートレース|^JRA|^NAR/gi, '')
    .replace(/競馬場$|競艇場$|ボートレース場$|レース場$/g, '')
    .trim();
  return cleaned || (sport === 'kyotei' ? '住之江' : '東京');
}

/** 任意の買い目文字列を賭式ルールに合わせて正規化 */
export function normalizeOcrCombination(
  betType: string,
  rawCombination: string,
  sport?: SportType,
): string {
  const halfWidth = rawCombination.replace(/[０-９]/g, (ch) =>
    String.fromCharCode(ch.charCodeAt(0) - 0xfee0),
  );
  const matches = halfWidth.match(/\d+/g);
  if (!matches || matches.length === 0) return rawCombination.trim();
  const nums = matches.map((m) => Number(m)).filter((n) => Number.isInteger(n) && n >= 1);
  if (nums.length === 0) return rawCombination.trim();

  const normalizedBetType = normalizeOcrBetType(betType, sport);
  const def = getBetTypeDefinition(normalizedBetType, sport);
  const ordered = def ? def.ordered : halfWidth.includes('>') || halfWidth.includes('→');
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
    const normalizedBetType = normalizeOcrBetType(entry.betType, sport);
    const normalized = normalizeOcrCombination(normalizedBetType, entry.combination, sport);
    const key = `${normalizedBetType}|${normalized}`;
    payoutMap.set(key, (payoutMap.get(key) ?? 0) + Math.floor(entry.payoutPer100));
  }

  let totalPayout = 0;
  let hitTicketCount = 0;

  const settledTickets: Ticket[] = tickets.map((ticket) => {
    const normalizedBetType = normalizeOcrBetType(ticket.betType, sport);
    const normalized = normalizeOcrCombination(normalizedBetType, ticket.combination, sport);
    const key = `${normalizedBetType}|${normalized}`;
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
export async function fileToBase64(
  file: File,
): Promise<{ base64: string; mimeType: string }> {
  const mimeType = file.type || 'image/png';

  if (typeof FileReader !== 'undefined') {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onerror = () => reject(new Error('画像ファイルの読み込みに失敗しました。'));
      reader.onload = () => {
        const result = typeof reader.result === 'string' ? reader.result : '';
        const commaIdx = result.indexOf(',');
        const base64 = commaIdx >= 0 ? result.slice(commaIdx + 1) : result;
        resolve({ base64, mimeType });
      };
      reader.readAsDataURL(file);
    });
  }

  const buffer = await file.arrayBuffer();
  const bytes = new Uint8Array(buffer);
  let binary = '';
  for (let i = 0; i < bytes.length; i += 1) {
    binary += String.fromCharCode(bytes[i]);
  }
  return {
    base64: btoa(binary),
    mimeType,
  };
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

/** モード 1（明細登録）用 Gemini Structured Outputs スキーマ */
const TICKET_RESPONSE_SCHEMA = {
  type: 'OBJECT',
  properties: {
    sport: { type: 'STRING', enum: ['keiba', 'kyotei'] },
    date: { type: 'STRING', description: '開催日（YYYY-MM-DD）' },
    venue: { type: 'STRING', description: '開催場名（例: 東京, 住之江）' },
    raceNumber: { type: 'INTEGER', description: 'レース番号（1〜12）' },
    tickets: {
      type: 'ARRAY',
      items: {
        type: 'OBJECT',
        properties: {
          betType: { type: 'STRING', description: '賭式（例: 単勝, 馬連, 3連単）' },
          combination: {
            type: 'STRING',
            description:
              '正規化組み合わせ（順不同は昇順ハイフン 01-03-07、順序ありは矢印 01>03>07、単勝系は2桁ゼロ埋め 07）',
          },
          stake: { type: 'INTEGER', description: '1点あたりの購入額（円）' },
        },
        required: ['betType', 'combination', 'stake'],
      },
    },
    totalPayout: {
      type: 'INTEGER',
      nullable: true,
      description: '払戻額が記載されている場合は数値（円）、未確定なら null',
    },
  },
  required: ['sport', 'date', 'venue', 'raceNumber', 'tickets', 'totalPayout'],
};

/** モード 2（結果精算）用 Gemini Structured Outputs スキーマ */
const RESULT_RESPONSE_SCHEMA = {
  type: 'OBJECT',
  properties: {
    payouts: {
      type: 'ARRAY',
      items: {
        type: 'OBJECT',
        properties: {
          betType: { type: 'STRING', description: '賭式（例: 単勝, 馬連, 3連単）' },
          combination: {
            type: 'STRING',
            description:
              '正規化組み合わせ（順不同は昇順ハイフン 01-03-07、順序ありは矢印 01>03>07、単勝系は2桁ゼロ埋め 07）',
          },
          payoutPer100: { type: 'INTEGER', description: '100円あたりの払戻金額（円）' },
        },
        required: ['betType', 'combination', 'payoutPer100'],
      },
    },
  },
  required: ['payouts'],
};

interface RawTicketApiResponse {
  sport?: SportType;
  date?: string;
  venue?: string;
  raceNumber?: number;
  tickets?: Array<{ betType: string; combination: string; stake: number }>;
  totalPayout?: number | null;
}

interface RawResultApiResponse {
  payouts?: OcrPayoutEntry[];
}

interface GeminiCandidatePart {
  text?: string;
  thought?: boolean;
}

interface GeminiGenerateContentResponse {
  candidates?: Array<{
    content?: {
      parts?: GeminiCandidatePart[];
    };
  }>;
}

/**
 * Gemini API レスポンスから思考パート（thought: true）を除いた JSON テキストを抽出する
 */
export function extractGeminiJsonText(geminiJson: GeminiGenerateContentResponse): string {
  const parts = geminiJson.candidates?.[0]?.content?.parts ?? [];
  const answerPart =
    parts.find((p) => !p.thought && typeof p.text === 'string' && p.text.trim() !== '') ??
    parts.find((p) => typeof p.text === 'string' && p.text.trim() !== '');
  const raw = answerPart?.text?.trim() ?? '';
  if (!raw) {
    throw new Error('Gemini API から有効な解析結果を取得できませんでした。');
  }
  return raw.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '').trim();
}

/** ブラウザから Gemini REST API を直接呼び出す */
async function callGeminiDirect<T>(params: {
  apiKey: string;
  model: string;
  mode: 'ticket' | 'result';
  sport?: SportType;
  base64: string;
  mimeType: string;
  fetchImpl: typeof fetch;
}): Promise<T> {
  const today = formatLocalDate(new Date());
  const promptText =
    params.mode === 'ticket'
      ? [
          'あなたは日本の競馬（JRA/NAR/即PAT/SPAT4/楽天競馬/オッズパーク）および競艇（テレボート）の投票明細・馬券・舟券を正確に読み取るOCRエンジンです。',
          `今日の日付は ${today} です。画像に年が省略されている場合は直近の日付（原則 ${today.slice(0, 4)} 年）として YYYY-MM-DD 形式で出力してください。`,
          '画像から競技(keiba/kyotei)・開催日(YYYY-MM-DD)・開催場名（競馬場・ボートレース等の接尾辞を除いた短縮名、例: 東京, 中山, 住之江, びわこ）・レース番号(1〜12)・展開済みの各買い目(betType, combination, stake)・総払戻額(未確定ならnull)を抽出してください。',
          '賭式名(betType)は競馬なら「単勝, 複勝, 枠連, 馬連, ワイド, 馬単, 3連複, 3連単, WIN5」、競艇なら「単勝, 複勝, 2連単, 2連複, 拡連複, 3連単, 3連複」のいずれかを使用してください。',
          'BOX・流し・フォーメーション表記がある場合は必ず1点ずつの買い目へ展開し、番号は2桁ゼロ埋めにしてください（順不同は昇順ハイフン "01-03-07"、順序ありは矢印 "01>03>07"、単勝/複勝は "07"）。',
        ].join('\n')
      : [
          `あなたは日本の${params.sport === 'kyotei' ? '競艇' : params.sport === 'keiba' ? '競馬' : '競馬・競艇'}の払戻一覧スクリーンショットを読み取るOCRエンジンです。`,
          '画像に含まれるすべての賭式の的中組み合わせと100円あたりの払戻金額（円）を payouts 配列として抽出してください。',
          '賭式名(betType)は競馬なら「単勝, 複勝, 枠連, 馬連, ワイド, 馬単, 3連複, 3連単, WIN5」、競艇なら「単勝, 複勝, 2連単, 2連複, 拡連複, 3連単, 3連複」のいずれかを使用してください。',
          '番号は2桁ゼロ埋めとし、順不同は昇順ハイフン（例: "01-03-07"）、順序ありは矢印（例: "01>03>07"）、単勝・複勝は2桁（例: "07"）に正規化してください。',
        ].join('\n');

  const responseSchema =
    params.mode === 'ticket' ? TICKET_RESPONSE_SCHEMA : RESULT_RESPONSE_SCHEMA;

  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(params.model)}:generateContent`;

  let response: Response;
  try {
    response = await params.fetchImpl(endpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-goog-api-key': params.apiKey,
      },
      body: JSON.stringify({
        contents: [
          {
            role: 'user',
            parts: [
              { text: promptText },
              {
                inlineData: {
                  mimeType: params.mimeType || 'image/png',
                  data: params.base64,
                },
              },
            ],
          },
        ],
        generationConfig: {
          responseMimeType: 'application/json',
          responseSchema,
        },
      }),
    });
  } catch {
    throw new Error('Gemini API への接続に失敗しました。通信環境をご確認ください。');
  }

  if (!response.ok) {
    if (response.status === 400) {
      throw new Error(
        'Gemini API リクエストが拒否されました（HTTP 400）。API キーや画像形式をご確認ください。',
      );
    }
    if (response.status === 401 || response.status === 403) {
      throw new Error(
        'Gemini API キーが無効か権限がありません。設定画面から正しいキーを入力してください。',
      );
    }
    if (response.status === 404) {
      throw new Error(
        `選択中のモデル（${params.model}）が利用できません。設定画面から別のモデルへ切り替えてください。`,
      );
    }
    if (response.status === 429) {
      throw new Error(
        'Gemini API の無料枠上限（回数制限）に達しました。少し待ってから再度お試しください。',
      );
    }
    throw new Error(`Gemini API でエラーが発生しました（HTTP ${response.status}）。`);
  }

  const geminiJson = (await response.json()) as GeminiGenerateContentResponse;
  const rawText = extractGeminiJsonText(geminiJson);

  try {
    return JSON.parse(rawText) as T;
  } catch {
    throw new Error('Gemini API の解析結果を JSON として読み取れませんでした。');
  }
}

/** モード 1 の API 応答をアプリ内フォーマットへ正規化 */
function normalizeTicketApiResponse(
  data: RawTicketApiResponse,
  fallbackSport: SportType,
): OcrTicketExtraction {
  const sport: SportType =
    data.sport === 'kyotei' || data.sport === 'keiba' ? data.sport : fallbackSport;
  const rawTickets = Array.isArray(data.tickets) ? data.tickets : [];
  const tickets: Ticket[] = rawTickets
    .filter((t) => t && typeof t.betType === 'string' && typeof t.combination === 'string')
    .map((t) => {
      const betType = normalizeOcrBetType(t.betType, sport);
      return {
        betType,
        combination: normalizeOcrCombination(betType, t.combination, sport),
        stake: Math.max(0, Math.floor(Number(t.stake) || 0)),
        payout: null,
      };
    });
  const stake = tickets.reduce((sum, t) => sum + t.stake, 0);
  const betTypes = Array.from(new Set(tickets.map((t) => t.betType)));

  return {
    sport,
    date:
      data.date && /^\d{4}-\d{2}-\d{2}$/.test(data.date)
        ? data.date
        : formatLocalDate(new Date()),
    venue: normalizeOcrVenue(typeof data.venue === 'string' ? data.venue : '', sport),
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
 * モード 1：明細スクショを解析する
 * 優先順位: Cloudflare Workers URL → 端末保存の Gemini API キー直接呼び出し → モック解析
 */
export async function parseTicketScreenshot(
  file: File,
  fallbackSport: SportType,
  fetchImpl: typeof fetch = fetch,
): Promise<OcrTicketExtraction> {
  const workerUrl = getOcrWorkerUrl();
  const apiKey = getStoredGeminiApiKey();

  if (!workerUrl && !apiKey) {
    return runDemoTicketOcr(fallbackSport);
  }

  const { base64, mimeType } = await fileToBase64(file);

  if (workerUrl) {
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

    const data = (await response.json()) as RawTicketApiResponse;
    return normalizeTicketApiResponse(data, fallbackSport);
  }

  const data = await callGeminiDirect<RawTicketApiResponse>({
    apiKey: apiKey!,
    model: getStoredGeminiModel(),
    mode: 'ticket',
    sport: fallbackSport,
    base64,
    mimeType,
    fetchImpl,
  });

  return normalizeTicketApiResponse(data, fallbackSport);
}

/**
 * モード 2：払戻一覧スクショを解析する
 * 優先順位: Cloudflare Workers URL → 端末保存の Gemini API キー直接呼び出し → モック解析
 */
export async function parseResultScreenshot(
  file: File,
  targetRecord: BetRecord,
  fetchImpl: typeof fetch = fetch,
): Promise<OcrResultExtraction> {
  const workerUrl = getOcrWorkerUrl();
  const apiKey = getStoredGeminiApiKey();

  if (!workerUrl && !apiKey) {
    return runDemoResultOcr(targetRecord);
  }

  const { base64, mimeType } = await fileToBase64(file);

  if (workerUrl) {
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

    const data = (await response.json()) as RawResultApiResponse;
    return {
      payouts: Array.isArray(data.payouts) ? data.payouts : [],
      isMock: false,
    };
  }

  const data = await callGeminiDirect<RawResultApiResponse>({
    apiKey: apiKey!,
    model: getStoredGeminiModel(),
    mode: 'result',
    sport: targetRecord.sport,
    base64,
    mimeType,
    fetchImpl,
  });

  return {
    payouts: Array.isArray(data.payouts) ? data.payouts : [],
    isMock: false,
  };
}
