import { KYOTEI_VENUES } from '../constants/venues';
import type { BetRecord, BetSource, SportType, Ticket } from '../types/bet';

/** JSON バックアップのスキーマバージョン */
export const BACKUP_SCHEMA_VERSION = 1;

/** JSON バックアップのファイル構造 */
export interface BackupPayload {
  version: number;
  exportedAt: string;
  records: BetRecord[];
}

/** インポート検証結果 */
export type BackupParseResult =
  | { ok: true; records: BetRecord[] }
  | { ok: false; error: string };

/** 既存レコードとのマージ結果 */
export interface BackupMergeResult {
  merged: BetRecord[];
  addedCount: number;
  skippedCount: number;
}

const DATE_REGEX = /^\d{4}-\d{2}-\d{2}$/;
const KYOTEI_VENUE_NAMES = new Set(KYOTEI_VENUES.map((v) => v.name));

/** 1件の Ticket をバリデーションして正規化する */
function validateTicket(raw: unknown, recordIndex: number, ticketIndex: number): Ticket | string {
  if (typeof raw !== 'object' || raw === null) {
    return `${recordIndex + 1}件目の買い目[${ticketIndex + 1}]がオブジェクトではありません。`;
  }
  const obj = raw as Record<string, unknown>;

  if (typeof obj.betType !== 'string' || obj.betType.trim() === '') {
    return `${recordIndex + 1}件目の買い目[${ticketIndex + 1}]の賭式が不正です。`;
  }
  if (typeof obj.combination !== 'string' || obj.combination.trim() === '') {
    return `${recordIndex + 1}件目の買い目[${ticketIndex + 1}]の組み合わせが不正です。`;
  }
  if (typeof obj.stake !== 'number' || !Number.isFinite(obj.stake) || obj.stake < 0) {
    return `${recordIndex + 1}件目の買い目[${ticketIndex + 1}]の購入額が不正です。`;
  }
  if (
    obj.payout !== null &&
    (typeof obj.payout !== 'number' || !Number.isFinite(obj.payout) || obj.payout < 0)
  ) {
    return `${recordIndex + 1}件目の買い目[${ticketIndex + 1}]の払戻額が不正です。`;
  }

  return {
    betType: obj.betType,
    combination: obj.combination,
    stake: Math.floor(obj.stake),
    payout: obj.payout === null ? null : Math.floor(obj.payout),
  };
}

/** 1件の BetRecord をバリデーションして正規化する */
function validateRecord(raw: unknown, index: number): BetRecord | string {
  if (typeof raw !== 'object' || raw === null) {
    return `${index + 1}件目のレコードがオブジェクトではありません。`;
  }
  const obj = raw as Record<string, unknown>;

  if (typeof obj.id !== 'string' || obj.id.trim() === '') {
    return `${index + 1}件目のレコードの ID が不正です。`;
  }
  if (typeof obj.date !== 'string' || !DATE_REGEX.test(obj.date)) {
    return `${index + 1}件目のレコードの開催日（YYYY-MM-DD）が不正です。`;
  }
  if (obj.sport !== 'keiba' && obj.sport !== 'kyotei') {
    return `${index + 1}件目のレコードの競技種別が不正です。`;
  }
  if (typeof obj.venue !== 'string' || obj.venue.trim() === '') {
    return `${index + 1}件目のレコードの開催場名が不正です。`;
  }
  if (
    typeof obj.raceNumber !== 'number' ||
    !Number.isInteger(obj.raceNumber) ||
    obj.raceNumber < 1 ||
    obj.raceNumber > 12
  ) {
    return `${index + 1}件目のレコードのレース番号（1〜12）が不正です。`;
  }
  if (!Array.isArray(obj.betTypes) || !obj.betTypes.every((t) => typeof t === 'string')) {
    return `${index + 1}件目のレコードの賭式リストが不正です。`;
  }
  if (!Array.isArray(obj.tickets)) {
    return `${index + 1}件目のレコードの買い目配列が不正です。`;
  }

  const validatedTickets: Ticket[] = [];
  for (let tIdx = 0; tIdx < obj.tickets.length; tIdx++) {
    const validated = validateTicket(obj.tickets[tIdx], index, tIdx);
    if (typeof validated === 'string') {
      return validated;
    }
    validatedTickets.push(validated);
  }

  if (typeof obj.stake !== 'number' || !Number.isFinite(obj.stake) || obj.stake < 0) {
    return `${index + 1}件目のレコードの総投資額が不正です。`;
  }
  if (
    obj.payout !== null &&
    (typeof obj.payout !== 'number' || !Number.isFinite(obj.payout) || obj.payout < 0)
  ) {
    return `${index + 1}件目のレコードの総払戻額が不正です。`;
  }

  const source: BetSource = obj.source === 'ocr' ? 'ocr' : 'manual';
  if (obj.source !== 'manual' && obj.source !== 'ocr') {
    return `${index + 1}件目のレコードの登録ソースが不正です。`;
  }

  if (obj.raceCondition !== undefined && typeof obj.raceCondition !== 'string') {
    return `${index + 1}件目のレコードのクラス・条件が文字列ではありません。`;
  }
  if (obj.raceResult !== undefined && typeof obj.raceResult !== 'string') {
    return `${index + 1}件目のレコードの着順結果が文字列ではありません。`;
  }
  if (obj.memo !== undefined && typeof obj.memo !== 'string') {
    return `${index + 1}件目のレコードのメモが文字列ではありません。`;
  }
  if (typeof obj.createdAt !== 'string' || obj.createdAt.trim() === '') {
    return `${index + 1}件目のレコードの作成日時が不正です。`;
  }

  const normalized: BetRecord = {
    id: obj.id,
    date: obj.date,
    sport: obj.sport as SportType,
    venue: obj.venue,
    raceNumber: obj.raceNumber,
    betTypes: [...obj.betTypes],
    tickets: validatedTickets,
    stake: Math.floor(obj.stake),
    payout: obj.payout === null ? null : Math.floor(obj.payout),
    source,
    createdAt: obj.createdAt,
  };

  if (obj.raceCondition !== undefined && obj.raceCondition.trim() !== '') {
    normalized.raceCondition = obj.raceCondition.trim();
  }
  if (obj.raceResult !== undefined && obj.raceResult.trim() !== '') {
    normalized.raceResult = obj.raceResult.trim();
  }
  if (obj.memo !== undefined && obj.memo.trim() !== '') {
    normalized.memo = obj.memo.trim();
  }

  return normalized;
}

/** 日本語ログの券種表記（例: "3連複 軸1頭ながし", "三連単ボックス", "馬連流し"）を本アプリ標準賭式名へ正規化 */
export function normalizeImportedBetType(raw: string, sport: SportType): string {
  const normalized = raw
    .replace(/[０-９Ａ-Ｚａ-ｚ]/g, (ch) => String.fromCharCode(ch.charCodeAt(0) - 0xfee0))
    .replace(/\s+/g, '')
    .trim();

  if (/WIN5/i.test(normalized)) return 'WIN5';
  if (/^(3連単|三連単|3連勝単式|三連勝単式)/.test(normalized)) return '3連単';
  if (/^(3連複|三連複|3連勝複式|三連勝複式)/.test(normalized)) return '3連複';
  if (/^(2連単|二連単|2連勝単式|二連勝単式)/.test(normalized)) return '2連単';
  if (/^(2連複|二連複|2連勝複式|二連勝複式)/.test(normalized)) return '2連複';
  if (/^(拡連複|拡大2連勝複式|拡大二連勝複式)/.test(normalized)) {
    return sport === 'keiba' ? 'ワイド' : '拡連複';
  }
  if (/^(ワイド|拡大馬番連勝)/.test(normalized)) {
    return sport === 'kyotei' ? '拡連複' : 'ワイド';
  }
  if (/^(馬単|馬番連勝単式)/.test(normalized)) return '馬単';
  if (/^(馬連|馬番連勝)/.test(normalized)) return '馬連';
  if (/^(枠連|枠番連勝)/.test(normalized)) return '枠連';
  if (/^単勝/.test(normalized)) return '単勝';
  if (/^複勝/.test(normalized)) return '複勝';

  return normalized || (sport === 'kyotei' ? '3連単' : '単勝');
}

/** レース文字列（例: "8R", "11R 勝島王冠", "12R ファイナルレース（C1）"）からレース番号とレース名を抽出 */
function parseRaceField(rawRace: unknown): { raceNumber: number; raceTitle?: string } | null {
  if (typeof rawRace === 'number' && Number.isInteger(rawRace) && rawRace >= 1 && rawRace <= 12) {
    return { raceNumber: rawRace };
  }
  if (typeof rawRace !== 'string') return null;

  const half = rawRace
    .replace(/[０-９Ｒｒ]/g, (ch) => String.fromCharCode(ch.charCodeAt(0) - 0xfee0))
    .trim();
  const match = half.match(/^(\d{1,2})\s*R?(?:\s+(.*))?$/i);
  if (!match) return null;

  const num = Number(match[1]);
  if (!Number.isInteger(num) || num < 1 || num > 12) return null;
  const raceTitle = match[2]?.trim() || undefined;
  return { raceNumber: num, raceTitle };
}

/** 数値または数値文字列を非負整数へパース（"未取得" 等は null） */
function parseOptionalYen(raw: unknown): number | null {
  if (typeof raw === 'number' && Number.isFinite(raw) && raw >= 0) {
    return Math.floor(raw);
  }
  if (typeof raw === 'string') {
    const cleaned = raw.replace(/[,円¥\s]/g, '').trim();
    if (/^\d+$/.test(cleaned)) {
      return Math.floor(Number(cleaned));
    }
  }
  return null;
}

/** 備考テキスト等から「レース合計3,600円」のような合計購入額を抽出（フォールバック用） */
function extractFallbackRaceTotalStake(texts: readonly string[]): number | null {
  for (const text of texts) {
    const match = text.match(/(?:レース合計|合計|計)\s*[¥￥]?\s*([\d,]+)\s*円/);
    if (match) {
      const value = Number(match[1].replace(/,/g, ''));
      if (Number.isFinite(value) && value > 0) {
        return Math.floor(value);
      }
    }
  }
  return null;
}

/** 作成日時文字列を ISO 8601 に正規化 */
function normalizeCreatedAt(rawCreatedAt: unknown, fallbackDate: string): string {
  if (typeof rawCreatedAt === 'string' && rawCreatedAt.trim() !== '') {
    const parsed = new Date(rawCreatedAt);
    if (!Number.isNaN(parsed.getTime())) {
      return parsed.toISOString();
    }
  }
  return `${fallbackDate}T12:00:00.000Z`;
}

/**
 * 日本語ログ JSON（`{ "明細": [...], "レース別"?: [...] }` 形式）を BetRecord[] へ変換する
 * 同日・同競技・同場・同レース番号の明細行を 1 レース（1 BetRecord）に集約する
 */
export function parseJapaneseLogObject(obj: Record<string, unknown>): BackupParseResult {
  const details = obj['明細'];
  if (!Array.isArray(details)) {
    return { ok: false, error: '明細配列が見つかりません。' };
  }

  // 「レース別」サマリーがあれば（明細の購入金額が "未取得" のレース用に）マップ化
  const raceSummaryMap = new Map<string, { stake?: number; payout?: number }>();
  if (Array.isArray(obj['レース別'])) {
    for (const row of obj['レース別']) {
      if (typeof row !== 'object' || row === null) continue;
      const r = row as Record<string, unknown>;
      const date = typeof r['日付'] === 'string' ? r['日付'].trim() : '';
      const venue = String(r['競馬場'] ?? r['競艇場'] ?? r['開催場'] ?? '').trim();
      const parsedRace = parseRaceField(r['レース']);
      if (!date || !venue || !parsedRace) continue;
      const key = `${date}|${venue}|${parsedRace.raceNumber}`;
      const stake = parseOptionalYen(r['購入'] ?? r['購入金額']);
      const payout = parseOptionalYen(r['払戻'] ?? r['払戻金']);
      raceSummaryMap.set(key, {
        stake: stake ?? undefined,
        payout: payout ?? undefined,
      });
    }
  }

  interface GroupedRaceBuilder {
    id: string;
    date: string;
    sport: SportType;
    venue: string;
    raceNumber: number;
    betTypes: Set<string>;
    tickets: Ticket[];
    numericStakeSum: number;
    numericPayoutSum: number;
    hasAnyUnsettled: boolean;
    conditions: Set<string>;
    results: Set<string>;
    memos: Set<string>;
    fallbackSources: string[];
  }

  const groups = new Map<string, GroupedRaceBuilder>();
  const groupOrder: string[] = [];

  for (let i = 0; i < details.length; i++) {
    const raw = details[i];
    if (typeof raw !== 'object' || raw === null) {
      return { ok: false, error: `明細 ${i + 1} 行目がオブジェクトではありません。` };
    }
    const row = raw as Record<string, unknown>;

    const date = typeof row['日付'] === 'string' ? row['日付'].trim() : '';
    if (!DATE_REGEX.test(date)) {
      return { ok: false, error: `明細 ${i + 1} 行目の日付（YYYY-MM-DD）が不正です。` };
    }

    const rawKyoteiVenue = typeof row['競艇場'] === 'string' ? row['競艇場'].trim() : '';
    const rawKeibaVenue = typeof row['競馬場'] === 'string' ? row['競馬場'].trim() : '';
    const rawGenericVenue = typeof row['開催場'] === 'string' ? row['開催場'].trim() : '';
    const venue = (rawKeibaVenue || rawKyoteiVenue || rawGenericVenue)
      .replace(/競馬場$|競艇場$|ボートレース/g, '')
      .trim();
    if (!venue) {
      return { ok: false, error: `明細 ${i + 1} 行目の開催場名が空です。` };
    }

    const sport: SportType =
      rawKyoteiVenue !== '' || (rawKeibaVenue === '' && KYOTEI_VENUE_NAMES.has(venue))
        ? 'kyotei'
        : 'keiba';

    const parsedRace = parseRaceField(row['レース']);
    if (!parsedRace) {
      return { ok: false, error: `明細 ${i + 1} 行目のレース番号が読み取れません。` };
    }

    const rawBetType = typeof row['券種'] === 'string' ? row['券種'].trim() : '';
    const betType = normalizeImportedBetType(rawBetType, sport);
    const rawCombo = typeof row['買い目'] === 'string' ? row['買い目'].trim() : '';
    const combination = rawCombo || rawBetType || '買い目記録';

    const stakeNum = parseOptionalYen(row['購入金額']);
    const payoutNum = parseOptionalYen(row['払戻金']);
    const hitLabel = String(row['的中'] ?? row['結果'] ?? '').trim();
    const isRowUnsettled =
      payoutNum === null && (hitLabel === '' || /未確定|未記入|結果待ち/.test(hitLabel));

    const groupKey = `${date}|${sport}|${venue}|${parsedRace.raceNumber}`;
    let builder = groups.get(groupKey);
    if (!builder) {
      builder = {
        id: `import-${sport}-${date}-${venue}-${parsedRace.raceNumber}R`,
        date,
        sport,
        venue,
        raceNumber: parsedRace.raceNumber,
        betTypes: new Set<string>(),
        tickets: [],
        numericStakeSum: 0,
        numericPayoutSum: 0,
        hasAnyUnsettled: false,
        conditions: new Set<string>(),
        results: new Set<string>(),
        memos: new Set<string>(),
        fallbackSources: [],
      };
      groups.set(groupKey, builder);
      groupOrder.push(groupKey);
    }

    builder.betTypes.add(betType);
    builder.tickets.push({
      betType,
      combination,
      stake: stakeNum ?? 0,
      payout: isRowUnsettled ? null : (payoutNum ?? 0),
    });

    if (stakeNum !== null) {
      builder.numericStakeSum += stakeNum;
    }
    if (isRowUnsettled) {
      builder.hasAnyUnsettled = true;
    } else if (payoutNum !== null) {
      builder.numericPayoutSum += payoutNum;
    }

    const rawCondition = typeof row['クラス・条件'] === 'string' ? row['クラス・条件'].trim() : '';
    if (rawCondition) {
      builder.conditions.add(rawCondition);
    } else if (parsedRace.raceTitle) {
      builder.conditions.add(parsedRace.raceTitle);
    }

    const rawResult = String(row['着順結果'] ?? row['着順'] ?? '').trim();
    if (rawResult && rawResult !== '未取得') {
      builder.results.add(rawResult);
    }

    const rawMemo = typeof row['備考'] === 'string' ? row['備考'].trim() : '';
    if (rawMemo) {
      builder.memos.add(rawMemo);
      builder.fallbackSources.push(rawMemo);
    }
    const rawSource = typeof row['出典'] === 'string' ? row['出典'].trim() : '';
    if (rawSource) {
      builder.fallbackSources.push(rawSource);
    }
  }

  const rootCreatedAt = obj['作成日時'];
  const records: BetRecord[] = groupOrder.map((key) => {
    const b = groups.get(key)!;
    const summary = raceSummaryMap.get(`${b.date}|${b.venue}|${b.raceNumber}`);

    let stake = b.numericStakeSum;
    if (stake === 0) {
      if (summary?.stake !== undefined && summary.stake > 0) {
        stake = summary.stake;
      } else {
        const extracted = extractFallbackRaceTotalStake(b.fallbackSources);
        if (extracted !== null) {
          stake = extracted;
        }
      }
    }

    const payout = b.hasAnyUnsettled
      ? null
      : b.numericPayoutSum > 0
        ? b.numericPayoutSum
        : (summary?.payout ?? 0);

    const raceCondition = Array.from(b.conditions).join(' / ') || undefined;
    const raceResult = Array.from(b.results).join(' / ') || undefined;
    const memo = Array.from(b.memos).join(' / ') || undefined;

    const record: BetRecord = {
      id: b.id,
      date: b.date,
      sport: b.sport,
      venue: b.venue,
      raceNumber: b.raceNumber,
      betTypes: Array.from(b.betTypes),
      tickets: b.tickets,
      stake,
      payout,
      source: 'manual',
      createdAt: normalizeCreatedAt(rootCreatedAt, b.date),
    };
    if (raceCondition) record.raceCondition = raceCondition;
    if (raceResult) record.raceResult = raceResult;
    if (memo) record.memo = memo;
    return record;
  });

  // 日付降順 → レース番号降順で整列
  records.sort((a, b) => {
    if (a.date !== b.date) return a.date < b.date ? 1 : -1;
    if (a.venue !== b.venue) return a.venue.localeCompare(b.venue, 'ja');
    return b.raceNumber - a.raceNumber;
  });

  return { ok: true, records };
}

/**
 * 既存レコード配列へインポートレコードを追加マージする（純粋関数）
 * 同一 ID または 同一レース・金額（日付/競技/場/R/投資/払戻）の重複レコードはスキップする
 */
export function mergeBackupRecords(
  existing: readonly BetRecord[],
  incoming: readonly BetRecord[],
): BackupMergeResult {
  const existingIds = new Set(existing.map((r) => r.id));
  const fingerprint = (r: BetRecord) =>
    `${r.date}|${r.sport}|${r.venue}|${r.raceNumber}|${r.stake}|${r.payout ?? 'null'}`;
  const existingFingerprints = new Set(existing.map(fingerprint));

  const merged: BetRecord[] = [...existing];
  let addedCount = 0;
  let skippedCount = 0;

  for (const rec of incoming) {
    const fp = fingerprint(rec);
    if (existingIds.has(rec.id) || existingFingerprints.has(fp)) {
      skippedCount += 1;
      continue;
    }
    existingIds.add(rec.id);
    existingFingerprints.add(fp);
    merged.push(rec);
    addedCount += 1;
  }

  return { merged, addedCount, skippedCount };
}

/**
 * レコード配列をバックアップ用 JSON 文字列へエクスポートする（純粋関数）
 */
export function exportBackupJson(
  records: readonly BetRecord[],
  exportedAt: string = new Date().toISOString(),
): string {
  const payload: BackupPayload = {
    version: BACKUP_SCHEMA_VERSION,
    exportedAt,
    records: [...records],
  };
  return JSON.stringify(payload, null, 2);
}

/**
 * JSON 文字列をパース・バリデーションして BetRecord[] を復元する（純粋関数）
 * 以下の 3 形式を自動判別して受け付ける:
 * 1. アプリ標準形式 `{ version, exportedAt, records: BetRecord[] }`
 * 2. 配列直書き形式 `BetRecord[]`
 * 3. 日本語ログ形式 `{ "明細": [...] }`（JRA / 地方競馬ログ等）
 */
export function parseBackupJson(jsonText: string): BackupParseResult {
  let parsed: unknown;
  try {
    parsed = JSON.parse(jsonText);
  } catch {
    return {
      ok: false,
      error: 'JSON の解析に失敗しました。ファイル形式を確認してください。',
    };
  }

  let rawRecords: unknown;
  if (Array.isArray(parsed)) {
    rawRecords = parsed;
  } else if (typeof parsed === 'object' && parsed !== null) {
    const obj = parsed as Record<string, unknown>;
    if (Array.isArray(obj['明細'])) {
      return parseJapaneseLogObject(obj);
    }
    if (obj.version !== undefined && typeof obj.version !== 'number') {
      return {
        ok: false,
        error: 'バックアップのバージョン情報が不正です。',
      };
    }
    if (!Array.isArray(obj.records)) {
      return {
        ok: false,
        error: 'バックアップデータ内に records（または 明細）配列が見つかりません。',
      };
    }
    rawRecords = obj.records;
  } else {
    return {
      ok: false,
      error: 'バックアップデータの形式が正しくありません。',
    };
  }

  const records: BetRecord[] = [];
  const seenIds = new Set<string>();
  const list = rawRecords as unknown[];

  for (let i = 0; i < list.length; i++) {
    const validated = validateRecord(list[i], i);
    if (typeof validated === 'string') {
      return { ok: false, error: validated };
    }
    if (seenIds.has(validated.id)) {
      return {
        ok: false,
        error: `レコード ID「${validated.id}」が重複しています。`,
      };
    }
    seenIds.add(validated.id);
    records.push(validated);
  }

  return { ok: true, records };
}
