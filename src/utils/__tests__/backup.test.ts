import { describe, expect, it } from 'vitest';
import type { BetRecord } from '../../types/bet';
import {
  BACKUP_SCHEMA_VERSION,
  exportBackupJson,
  mergeBackupRecords,
  normalizeImportedBetType,
  parseBackupJson,
} from '../backup';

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
    raceCondition: 'NHKマイルC GI 芝1600m',
    raceResult: '1-3-7',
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
  it('エクスポートした JSON をインポートすると raceCondition / raceResult を含め元データと完全一致する', () => {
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

  it('券種表記ゆれをアプリ標準賭式名へ正規化できる', () => {
    expect(normalizeImportedBetType('3連単 フォーメーション', 'keiba')).toBe('3連単');
    expect(normalizeImportedBetType('三連複 10軸流し', 'keiba')).toBe('3連複');
    expect(normalizeImportedBetType('馬連ボックス', 'keiba')).toBe('馬連');
    expect(normalizeImportedBetType('ワイド ボックス', 'keiba')).toBe('ワイド');
    expect(normalizeImportedBetType('拡連複', 'kyotei')).toBe('拡連複');
  });

  it('JRA の日本語 明細 JSON を同レース単位に集約してインポートできる', () => {
    const jraLog = {
      作成日時: '2026-12-08',
      明細: [
        {
          日付: '2026-11-01',
          競馬場: '東京',
          レース: '11R',
          'クラス・条件': '天皇賞（秋）GI 芝2000m',
          券種: '3連複 軸1頭ながし',
          買い目: '17-10-3,5',
          購入金額: 600,
          払戻金: 4200,
          的中: '的中',
          着順結果: '17-10-3',
          備考: '軸決まり',
        },
        {
          日付: '2026-11-01',
          競馬場: '東京',
          レース: '11R',
          'クラス・条件': '天皇賞（秋）GI 芝2000m',
          券種: '馬連ボックス',
          買い目: '17-10',
          購入金額: 400,
          払戻金: 0,
          的中: '不的中',
          着順結果: '17-10-3',
          備考: '',
        },
      ],
    };

    const result = parseBackupJson(JSON.stringify(jraLog));
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.records).toHaveLength(1);
      const rec = result.records[0];
      expect(rec.sport).toBe('keiba');
      expect(rec.venue).toBe('東京');
      expect(rec.raceNumber).toBe(11);
      expect(rec.stake).toBe(1000);
      expect(rec.payout).toBe(4200);
      expect(rec.betTypes).toEqual(['3連複', '馬連']);
      expect(rec.tickets).toHaveLength(2);
      expect(rec.raceCondition).toBe('天皇賞（秋）GI 芝2000m');
      expect(rec.raceResult).toBe('17-10-3');
      expect(rec.memo).toBe('軸決まり');
    }
  });

  it('地方競馬ログのレース名混在・購入金額「未取得」も レース別 集計から復元できる', () => {
    const narLog = {
      作成日時: '2026-12-08',
      レース別: [
        {
          日付: '2026-12-02',
          競馬場: '大井',
          レース: '11R 勝島王冠',
          購入: 3600,
          払戻: 0,
        },
      ],
      明細: [
        {
          日付: '2026-12-02',
          競馬場: '大井',
          レース: '11R 勝島王冠',
          券種: '三連単1着流し',
          買い目: '⑦→②,⑥',
          購入金額: '未取得',
          払戻金: 0,
          結果: '不的中',
          着順: '1着⑦ 2着② 3着⑥',
          備考: 'レース合計3,600円',
        },
      ],
    };

    const result = parseBackupJson(JSON.stringify(narLog));
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.records).toHaveLength(1);
      const rec = result.records[0];
      expect(rec.venue).toBe('大井');
      expect(rec.raceNumber).toBe(11);
      expect(rec.stake).toBe(3600);
      expect(rec.payout).toBe(0);
      expect(rec.raceCondition).toBe('勝島王冠');
      expect(rec.raceResult).toBe('1着⑦ 2着② 3着⑥');
    }
  });

  it('mergeBackupRecords は新規レコードを追加し、同一 ID および同一レース・金額の重複をスキップする', () => {
    const incoming: BetRecord[] = [
      // 同一 ID → スキップ
      { ...sampleRecords[0] },
      // 別 ID だが同一レース・金額（フィンガープリント一致） → スキップ
      { ...sampleRecords[0], id: 'different-id-same-race' },
      // 新規レコード → 追加
      {
        id: 'rec-keiba-new',
        date: '2026-05-17',
        sport: 'keiba',
        venue: '東京',
        raceNumber: 11,
        betTypes: ['馬連'],
        tickets: [{ betType: '馬連', combination: '02-05', stake: 1000, payout: 0 }],
        stake: 1000,
        payout: 0,
        source: 'manual',
        createdAt: '2026-05-17T06:40:00.000Z',
      },
    ];

    const res = mergeBackupRecords(sampleRecords, incoming);
    expect(res.addedCount).toBe(1);
    expect(res.skippedCount).toBe(2);
    expect(res.merged).toHaveLength(3);
  });
});
