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
  { id: 'gemini-2.5-flash-lite', label: 'Gemini 2.5 Flash-Lite（軽量 / 無料枠）' },
  { id: 'gemini-2.5-flash', label: 'Gemini 2.5 Flash（互換 / 無料枠）' },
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

/** API キー文字列から前後の空白・改行・不可視文字・囲み引用符を除去する */
export function sanitizeGeminiApiKey(raw: string): string {
  return raw
    .replace(/[\u200B-\u200D\uFEFF\r\n]/g, '')
    .trim()
    .replace(/^["'`]+|["'`]+$/g, '')
    .trim();
}

/** API キーが HTTP ヘッダ・URL で安全に送信できる半角英数記号のみか検証する */
export function validateGeminiApiKeyFormat(apiKey: string): string | null {
  const sanitized = sanitizeGeminiApiKey(apiKey);
  if (!sanitized) {
    return 'Gemini API キーを入力してください。';
  }
  if (!/^[\x21-\x7E]+$/.test(sanitized)) {
    return 'API キーに無効な文字（日本語・空白・全角文字など）が含まれています。Google AI Studio でコピーしたキー本体（AIza... など）のみを貼り付けてください。';
  }
  return null;
}

/** 端末の localStorage に保存された Gemini API キーを取得 */
export function getStoredGeminiApiKey(): string | null {
  const storage = getSafeLocalStorage();
  if (!storage) return null;
  const raw = storage.getItem(GEMINI_API_KEY_STORAGE_KEY);
  const sanitized = typeof raw === 'string' ? sanitizeGeminiApiKey(raw) : '';
  return sanitized !== '' ? sanitized : null;
}

/** 端末の localStorage に Gemini API キーを保存（空文字なら削除） */
export function saveGeminiApiKey(apiKey: string): void {
  const storage = getSafeLocalStorage();
  if (!storage) return;
  const sanitized = sanitizeGeminiApiKey(apiKey);
  if (!sanitized) {
    storage.removeItem(GEMINI_API_KEY_STORAGE_KEY);
    return;
  }
  storage.setItem(GEMINI_API_KEY_STORAGE_KEY, sanitized);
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
  if (raw && /^[a-z0-9._-]+$/i.test(raw)) {
    return raw;
  }
  return DEFAULT_GEMINI_MODEL;
}

/** 使用する Gemini モデル ID を保存 */
export function saveGeminiModel(modelId: string): void {
  const storage = getSafeLocalStorage();
  if (!storage) return;
  const trimmed = modelId.trim();
  if (trimmed && /^[a-z0-9._-]+$/i.test(trimmed)) {
    storage.setItem(GEMINI_MODEL_STORAGE_KEY, trimmed);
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

/** バイナリ先頭マジックバイトから画像 MIME タイプを推定する */
export function detectImageMimeType(bytes: Uint8Array, fallbackType?: string): string {
  if (
    bytes.length >= 8 &&
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47
  ) {
    return 'image/png';
  }
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return 'image/jpeg';
  }
  if (
    bytes.length >= 12 &&
    bytes[0] === 0x52 &&
    bytes[1] === 0x49 &&
    bytes[2] === 0x46 &&
    bytes[3] === 0x46 &&
    bytes[8] === 0x57 &&
    bytes[9] === 0x45 &&
    bytes[10] === 0x42 &&
    bytes[11] === 0x50
  ) {
    return 'image/webp';
  }
  if (bytes.length >= 6 && bytes[0] === 0x47 && bytes[1] === 0x49 && bytes[2] === 0x46) {
    return 'image/gif';
  }
  if (fallbackType && /^image\/[a-z0-9.+-]+$/i.test(fallbackType.trim())) {
    return fallbackType.trim().toLowerCase();
  }
  return 'image/png';
}

/** Uint8Array を安全に Base64 文字列へ変換する（大きな画像でもスタック溢れしないチャンク変換） */
function bytesToBase64(bytes: Uint8Array): string {
  const chunkSize = 0x8000;
  let binary = '';
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const chunk = bytes.subarray(i, Math.min(i + chunkSize, bytes.length));
    binary += String.fromCharCode(...chunk);
  }
  return btoa(binary);
}

/** ブラウザ環境で大容量画像や HEIC を最大 2048px の高画質 JPEG へ変換する（失敗時は null） */
async function tryNormalizeImageViaCanvas(
  file: File,
): Promise<{ base64: string; mimeType: string } | null> {
  if (
    typeof document === 'undefined' ||
    typeof Image === 'undefined' ||
    typeof URL === 'undefined' ||
    typeof URL.createObjectURL !== 'function'
  ) {
    return null;
  }

  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('canvas decode failed'));
      el.src = objectUrl;
    });

    const maxSide = 1600;
    const srcW = img.naturalWidth || img.width;
    const srcH = img.naturalHeight || img.height;
    if (srcW <= 0 || srcH <= 0) return null;

    const scale = Math.min(1, maxSide / Math.max(srcW, srcH));
    const dstW = Math.max(1, Math.round(srcW * scale));
    const dstH = Math.max(1, Math.round(srcH * scale));

    const canvas = document.createElement('canvas');
    canvas.width = dstW;
    canvas.height = dstH;
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;

    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, dstW, dstH);
    ctx.drawImage(img, 0, 0, dstW, dstH);

    const dataUrl = canvas.toDataURL('image/jpeg', 0.86);
    const commaIdx = dataUrl.indexOf(',');
    if (commaIdx < 0) return null;
    const base64 = dataUrl.slice(commaIdx + 1);
    if (!base64) return null;
    return { base64, mimeType: 'image/jpeg' };
  } catch {
    return null;
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

/** File を Base64（data URL のヘッダ除去済み）へ変換 */
export async function fileToBase64(
  file: File,
): Promise<{ base64: string; mimeType: string }> {
  const isHeicLike =
    /heic|heif/i.test(file.type || '') || /\.(heic|heif)$/i.test(file.name || '');
  const isLargeFile = file.size > 350_000;

  // 350KB 超のスクショ・スマホ写真（HEIC等）はブラウザ Canvas で軽量 JPEG 化を試行（4G 回線でも高速安定送信）
  if (isLargeFile || isHeicLike) {
    const normalized = await tryNormalizeImageViaCanvas(file);
    if (normalized) return normalized;
  }

  // arrayBuffer() を優先利用（iOS Safari の FileReader 不安定挙動を回避）
  if (typeof file.arrayBuffer === 'function') {
    try {
      const buffer = await file.arrayBuffer();
      const bytes = new Uint8Array(buffer);
      if (bytes.length === 0) {
        throw new Error('画像ファイルが空のため読み込めませんでした。');
      }
      const mimeType = detectImageMimeType(bytes, file.type);
      return {
        base64: bytesToBase64(bytes),
        mimeType,
      };
    } catch (err) {
      if (typeof FileReader === 'undefined') {
        throw err instanceof Error
          ? err
          : new Error('画像ファイルの読み込みに失敗しました。');
      }
    }
  }

  if (typeof FileReader !== 'undefined') {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onerror = () => reject(new Error('画像ファイルの読み込みに失敗しました。'));
      reader.onload = () => {
        const result = typeof reader.result === 'string' ? reader.result : '';
        const commaIdx = result.indexOf(',');
        const base64 = commaIdx >= 0 ? result.slice(commaIdx + 1) : result;
        const headerMime =
          commaIdx >= 0 ? result.slice(0, commaIdx).match(/^data:([^;]+);/i)?.[1] : undefined;
        resolve({
          base64,
          mimeType: headerMime || file.type || 'image/png',
        });
      };
      reader.readAsDataURL(file);
    });
  }

  throw new Error('このブラウザでは画像ファイルの読み込みに対応していません。');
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

/** Gemini API のエラーレスポンスから簡潔なエラー詳細を抽出する */
async function extractGeminiErrorDetail(response: Response): Promise<string> {
  try {
    const text = await response.text();
    if (!text) return '';
    try {
      const parsed = JSON.parse(text) as {
        error?: { message?: string; status?: string };
      };
      const msg = parsed.error?.message?.trim();
      if (msg) {
        return msg.length > 140 ? `${msg.slice(0, 140)}...` : msg;
      }
    } catch {
      // JSON でなければ生テキストの先頭を返す
    }
    const trimmed = text.trim();
    return trimmed.length > 140 ? `${trimmed.slice(0, 140)}...` : trimmed;
  } catch {
    return '';
  }
}

/** 優先順位に基づくモデル選択スコア（小さいほど優先） */
const PREFERRED_MODEL_ORDER = [
  'gemini-3.5-flash-lite',
  'gemini-3.8-flash',
  'gemini-2.5-flash',
  'gemini-2.5-flash-lite',
  'gemini-4-hydrogen',
  'gemini-2.0-flash',
] as const;

/**
 * Gemini API への fetch 共通ラッパー
 * - 事前に API キー文字列をサニタイズ＆半角英数検証（不正文字による Headers TypeError を防止）
 * - AIza 系キーは CORS プリフライト負荷の少ない ?key= 優先、その他（AQ. 等）は x-goog-api-key ヘッダ優先
 * - ネットワーク／CORS 例外発生時は別方式へ自動フォールバックし、両方式とも失敗時は実際のエラー詳細を含める
 */
async function fetchGeminiWithAuthFallback(params: {
  baseUrl: string;
  apiKey: string;
  method: 'GET' | 'POST';
  body?: string;
  fetchImpl: typeof fetch;
}): Promise<Response> {
  const formatError = validateGeminiApiKeyFormat(params.apiKey);
  if (formatError) {
    throw new Error(formatError);
  }
  const cleanKey = sanitizeGeminiApiKey(params.apiKey);
  const preferQuery = cleanKey.startsWith('AIza');
  const modes: Array<'query' | 'header'> = preferQuery
    ? ['query', 'header']
    : ['header', 'query'];

  const { fetchImpl } = params;
  let lastErrorMessage = '';

  for (const mode of modes) {
    const url =
      mode === 'query'
        ? `${params.baseUrl}${params.baseUrl.includes('?') ? '&' : '?'}key=${encodeURIComponent(cleanKey)}`
        : params.baseUrl;

    const headers: Record<string, string> = {};
    if (params.method === 'POST') {
      headers['Content-Type'] = 'application/json';
    }
    if (mode === 'header') {
      headers['x-goog-api-key'] = cleanKey;
    }

    try {
      const init: RequestInit = { method: params.method };
      if (Object.keys(headers).length > 0) {
        init.headers = headers;
      }
      if (params.body !== undefined) {
        init.body = params.body;
      }
      // params.fetchImpl(...) のメソッド呼び出しにすると Safari で this=params となり
      // "Can only call Window.fetch on instances of Window" が発生するため必ず独立関数または globalThis 経由で呼ぶ
      return await (fetchImpl === globalThis.fetch
        ? globalThis.fetch(url, init)
        : fetchImpl(url, init));
    } catch (err) {
      lastErrorMessage =
        err instanceof Error && err.message ? err.message : String(err ?? '');
    }
  }

  const detail = lastErrorMessage ? `（原因: ${lastErrorMessage}）` : '';
  throw new Error(
    `Gemini API への接続に失敗しました。通信環境やコンテンツブロッカー・APIキー設定をご確認ください${detail}`,
  );
}

/**
 * ユーザーの API キーで利用可能な generateContent 対応 Gemini モデル一覧を取得する
 */
export async function discoverAvailableFlashModels(
  apiKey: string,
  fetchImpl: typeof fetch = fetch,
): Promise<string[]> {
  try {
    const res = await fetchGeminiWithAuthFallback({
      baseUrl: 'https://generativelanguage.googleapis.com/v1beta/models',
      apiKey,
      method: 'GET',
      fetchImpl,
    });
    if (!res.ok) return [];
    const data = (await res.json()) as {
      models?: Array<{
        name?: string;
        supportedGenerationMethods?: string[];
      }>;
    };
    const models = (data.models ?? [])
      .filter(
        (m) =>
          typeof m.name === 'string' &&
          Array.isArray(m.supportedGenerationMethods) &&
          m.supportedGenerationMethods.includes('generateContent'),
      )
      .map((m) => m.name!.replace(/^models\//, ''))
      .filter(
        (id) =>
          id.startsWith('gemini-') &&
          !/embedding|tts|imagen|veo|live|audio|robotics|computer-use|aqa/i.test(id),
      );

    return models.sort((a, b) => {
      const idxA = PREFERRED_MODEL_ORDER.indexOf(a as (typeof PREFERRED_MODEL_ORDER)[number]);
      const idxB = PREFERRED_MODEL_ORDER.indexOf(b as (typeof PREFERRED_MODEL_ORDER)[number]);
      const rankA = idxA >= 0 ? idxA : /flash/i.test(a) ? 50 : 100;
      const rankB = idxB >= 0 ? idxB : /flash/i.test(b) ? 50 : 100;
      if (rankA !== rankB) return rankA - rankB;
      return b.localeCompare(a);
    });
  } catch {
    return [];
  }
}

/**
 * 設定画面の「接続テスト」用：API キーの有効性を検証し、利用可能なモデルを返す
 */
export async function testGeminiApiConnection(
  apiKey: string,
  preferredModel: string,
  fetchImpl: typeof fetch = fetch,
): Promise<
  | { ok: true; activeModel: string; switched: boolean; availableModels: string[] }
  | { ok: false; error: string }
> {
  const formatError = validateGeminiApiKeyFormat(apiKey);
  if (formatError) {
    return { ok: false, error: formatError };
  }

  let res: Response;
  try {
    res = await fetchGeminiWithAuthFallback({
      baseUrl: 'https://generativelanguage.googleapis.com/v1beta/models',
      apiKey,
      method: 'GET',
      fetchImpl,
    });
  } catch (err) {
    return {
      ok: false,
      error:
        err instanceof Error
          ? err.message
          : 'Gemini API への接続に失敗しました。通信環境やブラウザの制限をご確認ください。',
    };
  }

  if (!res.ok) {
    const detail = await extractGeminiErrorDetail(res);
    const suffix = detail ? `（詳細: ${detail}）` : '';
    if (res.status === 400 || res.status === 401 || res.status === 403) {
      return {
        ok: false,
        error: `API キーの認証に失敗しました（HTTP ${res.status}）${suffix}`,
      };
    }
    return {
      ok: false,
      error: `接続テストに失敗しました（HTTP ${res.status}）${suffix}`,
    };
  }

  const data = (await res.json()) as {
    models?: Array<{
      name?: string;
      supportedGenerationMethods?: string[];
    }>;
  };
  const available = (data.models ?? [])
    .filter(
      (m) =>
        typeof m.name === 'string' &&
        Array.isArray(m.supportedGenerationMethods) &&
        m.supportedGenerationMethods.includes('generateContent'),
    )
    .map((m) => m.name!.replace(/^models\//, ''))
    .filter(
      (id) =>
        id.startsWith('gemini-') &&
        !/embedding|tts|imagen|veo|live|audio|robotics|computer-use|aqa/i.test(id),
    )
    .sort((a, b) => {
      const idxA = PREFERRED_MODEL_ORDER.indexOf(a as (typeof PREFERRED_MODEL_ORDER)[number]);
      const idxB = PREFERRED_MODEL_ORDER.indexOf(b as (typeof PREFERRED_MODEL_ORDER)[number]);
      const rankA = idxA >= 0 ? idxA : /flash/i.test(a) ? 50 : 100;
      const rankB = idxB >= 0 ? idxB : /flash/i.test(b) ? 50 : 100;
      if (rankA !== rankB) return rankA - rankB;
      return b.localeCompare(a);
    });

  if (available.length === 0) {
    return {
      ok: true,
      activeModel: preferredModel,
      switched: false,
      availableModels: [],
    };
  }

  if (available.includes(preferredModel)) {
    return {
      ok: true,
      activeModel: preferredModel,
      switched: false,
      availableModels: available,
    };
  }

  const nextModel = available[0];
  return {
    ok: true,
    activeModel: nextModel,
    switched: true,
    availableModels: available,
  };
}

/** ブラウザから Gemini REST API を直接呼び出す（404 時は利用可能モデルへ自動フォールバック） */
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

  const requestBody = JSON.stringify({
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
  });

  const postToModel = async (targetModel: string): Promise<Response> => {
    const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(targetModel)}:generateContent`;
    return fetchGeminiWithAuthFallback({
      baseUrl: endpoint,
      apiKey: params.apiKey,
      method: 'POST',
      body: requestBody,
      fetchImpl: params.fetchImpl,
    });
  };

  let activeModel = params.model;
  let response = await postToModel(activeModel);
  const initialStatus = response.status;

  // 404（モデル利用不可）または 503/5xx（サーバー混雑）時は利用可能な別モデルへ自動フォールバック（最大2モデル試行）
  if (
    response.status === 404 ||
    response.status === 503 ||
    response.status === 500 ||
    response.status === 502 ||
    response.status === 504
  ) {
    const discovered = await discoverAvailableFlashModels(params.apiKey, params.fetchImpl);
    const fallbackCandidates = discovered.filter((m) => m !== activeModel).slice(0, 2);

    for (const candidate of fallbackCandidates) {
      const retryRes = await postToModel(candidate);
      if (retryRes.ok) {
        activeModel = candidate;
        response = retryRes;
        if (initialStatus === 404) {
          saveGeminiModel(activeModel);
        }
        break;
      }
      // 404 の場合は後続のエラー表示を最新へ更新し、503 混雑時は次の候補を試す
      if (retryRes.status !== 503 && retryRes.status !== 404) {
        activeModel = candidate;
        response = retryRes;
        break;
      }
    }
  }

  if (!response.ok) {
    const detail = await extractGeminiErrorDetail(response);
    const suffix = detail ? `（詳細: ${detail}）` : '';

    if (response.status === 400) {
      throw new Error(
        `Gemini API リクエストが拒否されました（HTTP 400）${suffix}`,
      );
    }
    if (response.status === 401 || response.status === 403) {
      throw new Error(
        `Gemini API キーが無効か権限がありません（HTTP ${response.status}）${suffix}`,
      );
    }
    if (response.status === 404) {
      throw new Error(
        `選択中のモデル（${activeModel}）が利用できません。設定画面の「接続テスト」でモデルを自動設定してください${suffix}`,
      );
    }
    if (response.status === 429) {
      throw new Error(
        `Gemini API の無料枠上限（回数制限）に達しました。少し待ってから再度お試しください${suffix}`,
      );
    }
    if (response.status === 503) {
      throw new Error(
        `Gemini サーバーが一時的に混雑しています（HTTP 503）。数秒おいて再度お試しいただくか、設定画面で別モデルへ切り替えてください${suffix}`,
      );
    }
    throw new Error(`Gemini API でエラーが発生しました（HTTP ${response.status}）${suffix}`);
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
