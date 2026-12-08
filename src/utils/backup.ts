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

const DATE_REGEX = /^\d{4}-\d{2}-\d{2}$/;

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

  if (obj.memo !== undefined) {
    normalized.memo = obj.memo;
  }

  return normalized;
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
 * `{ version, exportedAt, records }` 形式、および配列直書き形式の両方を受け付ける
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
    if (obj.version !== undefined && typeof obj.version !== 'number') {
      return {
        ok: false,
        error: 'バックアップのバージョン情報が不正です。',
      };
    }
    if (!Array.isArray(obj.records)) {
      return {
        ok: false,
        error: 'バックアップデータ内に records 配列が見つかりません。',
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
