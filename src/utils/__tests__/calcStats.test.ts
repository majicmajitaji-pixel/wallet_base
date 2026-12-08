import { describe, expect, it } from 'vitest';
import type { BetRecord } from '../../types/bet';
import {
  calcPercentage,
  calcStats,
  calcStatsByBetType,
  calcStatsByVenue,
  filterRecordsByPeriod,
  filterRecordsBySport,
  judgeBetRecord,
} from '../calcStats';

/** テスト用レコード生成ヘルパー */
function createRecord(overrides: Partial<BetRecord> = {}): BetRecord {
  return {
    id: 'rec-1',
    date: '2026-05-10',
    sport: 'keiba',
    venue: '東京',
    raceNumber: 11,
    betTypes: ['馬連'],
    tickets: [],
    stake: 1000,
    payout: 0,
    source: 'manual',
    createdAt: '2026-05-10T06:00:00.000Z',
    ...overrides,
  };
}

describe('calcPercentage（ゼロ除算ガード・丸め処理）', () => {
  it('分母が0または負のときは0を返す', () => {
    expect(calcPercentage(1000, 0)).toBe(0);
    expect(calcPercentage(0, 0)).toBe(0);
    expect(calcPercentage(500, -100)).toBe(0);
  });

  it('小数第1位まで丸め誤差なく算出できる', () => {
    expect(calcPercentage(1000, 300)).toBe(333.3);
    expect(calcPercentage(2000, 300)).toBe(666.7);
    expect(calcPercentage(1, 3)).toBe(33.3);
    expect(calcPercentage(2, 3)).toBe(66.7);
    expect(calcPercentage(1500, 1000)).toBe(150);
  });
});

describe('judgeBetRecord（判定区分）', () => {
  it('payout === null は pending（結果待ち）と判定される', () => {
    expect(judgeBetRecord({ stake: 1000, payout: null })).toBe('pending');
  });

  it('payout === 0 は miss（ハズレ）と判定される', () => {
    expect(judgeBetRecord({ stake: 1000, payout: 0 })).toBe('miss');
  });

  it('payout > stake は hit（的中・プラス）と判定される', () => {
    expect(judgeBetRecord({ stake: 1000, payout: 1001 })).toBe('hit');
    expect(judgeBetRecord({ stake: 1000, payout: 5400 })).toBe('hit');
  });

  it('0 < payout <= stake は torigami（トリガミ）と判定される（同額境界を含む）', () => {
    expect(judgeBetRecord({ stake: 1000, payout: 1000 })).toBe('torigami');
    expect(judgeBetRecord({ stake: 1000, payout: 800 })).toBe('torigami');
    expect(judgeBetRecord({ stake: 1000, payout: 1 })).toBe('torigami');
  });
});

describe('calcStats（収支集計ロジック）', () => {
  it('空配列のときすべて0でゼロ除算が発生しない', () => {
    const summary = calcStats([]);
    expect(summary).toEqual({
      totalStake: 0,
      totalPayout: 0,
      netProfit: 0,
      recoveryRate: 0,
      hitCount: 0,
      hitRate: 0,
      settledCount: 0,
      pendingCount: 0,
      pendingStake: 0,
    });
  });

  it('結果待ち（payout: null）のみの場合、確定集計は0となり未確定枠に分離される', () => {
    const records = [
      createRecord({ id: 'p1', stake: 2000, payout: null }),
      createRecord({ id: 'p2', stake: 1500, payout: null }),
    ];
    const summary = calcStats(records);
    expect(summary).toEqual({
      totalStake: 0,
      totalPayout: 0,
      netProfit: 0,
      recoveryRate: 0,
      hitCount: 0,
      hitRate: 0,
      settledCount: 0,
      pendingCount: 2,
      pendingStake: 3500,
    });
  });

  it('確定済み（的中・トリガミ・ハズレ）と結果待ちが混在しても正確に集計される', () => {
    const records = [
      createRecord({ id: 'r1', stake: 1000, payout: 4500 }), // 的中（+3500）
      createRecord({ id: 'r2', stake: 2000, payout: 1500 }), // トリガミ（-500、払戻あり）
      createRecord({ id: 'r3', stake: 1000, payout: 0 }), // ハズレ（-1000）
      createRecord({ id: 'r4', stake: 3000, payout: null }), // 結果待ち（集計除外）
    ];
    const summary = calcStats(records);
    expect(summary.totalStake).toBe(4000);
    expect(summary.totalPayout).toBe(6000);
    expect(summary.netProfit).toBe(2000);
    expect(summary.recoveryRate).toBe(150);
    expect(summary.settledCount).toBe(3);
    expect(summary.hitCount).toBe(2);
    expect(summary.hitRate).toBe(66.7);
    expect(summary.pendingCount).toBe(1);
    expect(summary.pendingStake).toBe(3000);
  });

  it('確定済み総投資額が0円のとき回収率は0（ゼロ除算ガード）になる', () => {
    const records = [createRecord({ id: 'free', stake: 0, payout: 0 })];
    const summary = calcStats(records);
    expect(summary.totalStake).toBe(0);
    expect(summary.recoveryRate).toBe(0);
    expect(summary.settledCount).toBe(1);
    expect(summary.hitRate).toBe(0);
  });
});

describe('フィルタ・グループ別集計', () => {
  const sampleRecords: BetRecord[] = [
    createRecord({
      id: '1',
      date: '2026-05-11', // 月曜
      sport: 'keiba',
      venue: '東京',
      betTypes: ['3連複'],
      stake: 1000,
      payout: 3000,
    }),
    createRecord({
      id: '2',
      date: '2026-05-14', // 木曜（基準日）
      sport: 'kyotei',
      venue: '住之江',
      betTypes: ['3連単'],
      stake: 1200,
      payout: 0,
    }),
    createRecord({
      id: '3',
      date: '2026-05-01', // 同月・別週
      sport: 'keiba',
      venue: '京都',
      betTypes: ['単勝', '馬連'],
      stake: 500,
      payout: 1000,
    }),
    createRecord({
      id: '4',
      date: '2026-01-15', // 同年・別月
      sport: 'kyotei',
      venue: '大村',
      betTypes: ['3連単'],
      stake: 600,
      payout: 2400,
    }),
    createRecord({
      id: '5',
      date: '2025-12-28', // 前年
      sport: 'keiba',
      venue: '中山',
      betTypes: ['馬連'],
      stake: 1000,
      payout: null,
    }),
  ];

  it('競技フィルタが正しく絞り込まれる', () => {
    expect(filterRecordsBySport(sampleRecords, 'all')).toHaveLength(5);
    expect(filterRecordsBySport(sampleRecords, 'keiba').map((r) => r.id)).toEqual(['1', '3', '5']);
    expect(filterRecordsBySport(sampleRecords, 'kyotei').map((r) => r.id)).toEqual(['2', '4']);
  });

  it('期間フィルタ（今日 / 今週 / 今月 / 今年 / 全期間）が正しく絞り込まれる', () => {
    const baseDate = new Date(2026, 4, 14); // 2026-05-14 (木)
    expect(filterRecordsByPeriod(sampleRecords, 'today', baseDate).map((r) => r.id)).toEqual(['2']);
    expect(filterRecordsByPeriod(sampleRecords, 'week', baseDate).map((r) => r.id)).toEqual([
      '1',
      '2',
    ]);
    expect(filterRecordsByPeriod(sampleRecords, 'month', baseDate).map((r) => r.id)).toEqual([
      '1',
      '2',
      '3',
    ]);
    expect(filterRecordsByPeriod(sampleRecords, 'year', baseDate).map((r) => r.id)).toEqual([
      '1',
      '2',
      '3',
      '4',
    ]);
    expect(filterRecordsByPeriod(sampleRecords, 'all', baseDate)).toHaveLength(5);
  });

  it('開催場別・賭式別ランキングが回収率降順で算出され結果待ちを除外する', () => {
    const byVenue = calcStatsByVenue(sampleRecords);
    expect(byVenue.map((g) => g.key)).toEqual(['大村', '東京', '京都', '住之江']);
    expect(byVenue[0].recoveryRate).toBe(400);

    const byBetType = calcStatsByBetType(sampleRecords);
    expect(byBetType[0].key).toBe('3連複');
    expect(byBetType[0].recoveryRate).toBe(300);
  });
});
