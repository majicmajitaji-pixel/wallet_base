import Dexie, { type EntityTable } from 'dexie';
import type { BetRecord, SportType, UpdateBetRecordInput } from '../types/bet';
import type { BetRepository } from './betRepository';

/** Dexie.js データベース定義 */
export class TurfAndWaveDB extends Dexie {
  betRecords!: EntityTable<BetRecord, 'id'>;

  constructor(dbName = 'TurfAndWaveDB') {
    super(dbName);
    this.version(1).stores({
      betRecords: 'id, date, sport, venue, createdAt',
    });
  }
}

/** レコード一覧を開催日降順 → 作成日時降順でソート */
function sortRecordsDesc(records: BetRecord[]): BetRecord[] {
  return [...records].sort((a, b) => {
    if (a.date !== b.date) {
      return a.date < b.date ? 1 : -1;
    }
    if (a.createdAt !== b.createdAt) {
      return a.createdAt < b.createdAt ? 1 : -1;
    }
    return b.raceNumber - a.raceNumber;
  });
}

/**
 * Dexie.js (IndexedDB) を用いた BetRepository 実装
 */
export class IndexedDbBetRepository implements BetRepository {
  private readonly db: TurfAndWaveDB;

  constructor(db?: TurfAndWaveDB) {
    this.db = db ?? new TurfAndWaveDB();
  }

  async getAll(): Promise<BetRecord[]> {
    const records = await this.db.betRecords.toArray();
    return sortRecordsDesc(records);
  }

  async getById(id: string): Promise<BetRecord | undefined> {
    return this.db.betRecords.get(id);
  }

  async create(record: BetRecord): Promise<BetRecord> {
    await this.db.betRecords.put(record);
    return record;
  }

  async update(id: string, patch: UpdateBetRecordInput): Promise<BetRecord> {
    const existing = await this.db.betRecords.get(id);
    if (!existing) {
      throw new Error(`指定されたレコード（ID: ${id}）が見つかりません。`);
    }
    const updated: BetRecord = {
      ...existing,
      ...patch,
      id: existing.id,
      createdAt: existing.createdAt,
    };
    await this.db.betRecords.put(updated);
    return updated;
  }

  async delete(id: string): Promise<void> {
    await this.db.betRecords.delete(id);
  }

  async replaceAll(records: BetRecord[]): Promise<void> {
    await this.db.transaction('rw', this.db.betRecords, async () => {
      await this.db.betRecords.clear();
      if (records.length > 0) {
        await this.db.betRecords.bulkPut(records);
      }
    });
  }

  async clearAll(): Promise<void> {
    await this.db.betRecords.clear();
  }

  async getTopVenues(sport: SportType, limit = 4): Promise<string[]> {
    if (limit <= 0) return [];
    const records = await this.db.betRecords.where('sport').equals(sport).toArray();

    // 開催場ごとの利用回数と最終利用日時を集計
    const statsMap = new Map<string, { count: number; latestKey: string }>();
    for (const record of records) {
      const venue = record.venue.trim();
      if (!venue) continue;
      const latestKey = `${record.date}_${record.createdAt}`;
      const current = statsMap.get(venue);
      if (!current) {
        statsMap.set(venue, { count: 1, latestKey });
      } else {
        current.count += 1;
        if (latestKey > current.latestKey) {
          current.latestKey = latestKey;
        }
      }
    }

    return Array.from(statsMap.entries())
      .sort((a, b) => {
        if (b[1].count !== a[1].count) {
          return b[1].count - a[1].count;
        }
        if (b[1].latestKey !== a[1].latestKey) {
          return a[1].latestKey < b[1].latestKey ? 1 : -1;
        }
        return a[0].localeCompare(b[0], 'ja');
      })
      .slice(0, limit)
      .map(([venue]) => venue);
  }
}

/** アプリ全体で共有するデフォルトの IndexedDB リポジトリインスタンス */
export const indexedDbBetRepository = new IndexedDbBetRepository();
