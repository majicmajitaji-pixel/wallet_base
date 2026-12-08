import { describe, expect, it } from 'vitest';
import type { BetRecord } from '../../types/bet';
import { BACKUP_SCHEMA_VERSION, exportBackupJson, parseBackupJson } from '../backup';

const sampleRecords: BetRecord[] = [
  {
    id: 'rec-keiba-1',
    date: '2026-05-10',
    sport: 'keiba',
    venue: '東京',
    raceNumber: 11,
    betTypes: ['3連複'],
    tickets: [
      { betType: '3連複', combination: '01-03-07', stake: 500, payout: 2400 },
      { betType: '3連複', combination: '01-03-10', stake: 500, payout: 0 },
    ],
    stake: 1000,
    payout: 2400,
    source: 'manual',
    memo: 'NHKマイルC',
    createdAt: '2026-05-10T06:40:00.000Z',
  },
  {
    id: 'rec-kyotei-1',
    date: '2026-05-11',
    sport: 'kyotei',
    venue: '住之江',
    raceNumber: 12,
    betTypes: ['3連単'],
    tickets: [{ betType: '3連単', combination: '01>02>03', stake: 1000, payout: null }],
    stake: 1000,
    payout: null,
    source: 'ocr',
    createdAt: '2026-05-11T11:20:00.000Z',
  },
];

describe('backup（JSON エクスポート・バリデーション付きインポート）', () => {
  it('エクスポートした JSON をインポートすると元データと完全一致する', () => {
    const json = exportBackupJson(sampleRecords, '2026-05-12T00:00:00.000Z');
    const parsedRaw = JSON.parse(json) as { version: number; exportedAt: string };
    expect(parsedRaw.version).toBe(BACKUP_SCHEMA_VERSION);
    expect(parsedRaw.exportedAt).toBe('2026-05-12T00:00:00.000Z');

    const result = parseBackupJson(json);
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.records).toEqual(sampleRecords);
    }
  });

  it('レコード配列直書き形式の JSON も正しくインポートできる', () => {
    const result = parseBackupJson(JSON.stringify(sampleRecords));
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.records).toHaveLength(2);
    }
  });

  it('構文不正の JSON はエラーを返す', () => {
    const result = parseBackupJson('{ broken json');
    expect(result.ok).toBe(false);
  });

  it('不正な競技種別や範囲外のレース番号はバリデーションエラーになる', () => {
    const invalidSport = [{ ...sampleRecords[0], sport: 'keirin' }];
    const res1 = parseBackupJson(JSON.stringify({ version: 1, records: invalidSport }));
    expect(res1.ok).toBe(false);

    const invalidRace = [{ ...sampleRecords[0], raceNumber: 13 }];
    const res2 = parseBackupJson(JSON.stringify({ version: 1, records: invalidRace }));
    expect(res2.ok).toBe(false);
  });

  it('負の購入額や重複 ID はバリデーションエラーになる', () => {
    const negativeStake = [{ ...sampleRecords[0], stake: -100 }];
    const res1 = parseBackupJson(JSON.stringify({ version: 1, records: negativeStake }));
    expect(res1.ok).toBe(false);

    const duplicateIds = [sampleRecords[0], { ...sampleRecords[1], id: sampleRecords[0].id }];
    const res2 = parseBackupJson(JSON.stringify({ version: 1, records: duplicateIds }));
    expect(res2.ok).toBe(false);
  });
});
