import type { BetRecord, SportType, UpdateBetRecordInput } from '../types/bet';

/**
 * 収支レコード永続化リポジトリのインターフェース
 * 現在は IndexedDB（Dexie.js）で実装し、将来的に Supabase 実装へ差し替え可能な設計とする
 */
export interface BetRepository {
  /** 全レコードを取得する（開催日降順・作成日時降順） */
  getAll(): Promise<BetRecord[]>;

  /** ID 指定で単一レコードを取得する */
  getById(id: string): Promise<BetRecord | undefined>;

  /** 新規レコードを保存する */
  create(record: BetRecord): Promise<BetRecord>;

  /** 既存レコードを部分更新する */
  update(id: string, patch: UpdateBetRecordInput): Promise<BetRecord>;

  /** 指定 ID のレコードを削除する */
  delete(id: string): Promise<void>;

  /** 全レコードを一括置換する（バックアップ復元用） */
  replaceAll(records: BetRecord[]): Promise<void>;

  /** 全レコードを削除する（データ初期化用） */
  clearAll(): Promise<void>;

  /** 履歴からよく使う開催場の上位リスト（デフォルト上位4場）を返す */
  getTopVenues(sport: SportType, limit?: number): Promise<string[]>;
}
