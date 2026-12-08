import 'fake-indexeddb/auto';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createBetStore } from '../../store/useBetStore';
import type { BetRecord } from '../../types/bet';
import { IndexedDbBetRepository, TurfAndWaveDB } from '../indexedDbRepo';

/** テスト用レコード作成 */
function makeRecord(overrides: Partial<BetRecord> = {}): BetRecord {
  return {
    id: 'id-1',
    date: '2026-05-10',
    sport: 'keiba',
    venue: '東京',
    raceNumber: 11,
    betTypes: ['馬連'],
    tickets: [],
    stake: 1000,
    payout: 2500,
    source: 'manual',
    createdAt: '2026-05-10T06:00:00.000Z',
    ...overrides,
  };
}

describe('IndexedDbBetRepository & useBetStore（永続化・頻出開催場）', () => {
  let db: TurfAndWaveDB;
  let repo: IndexedDbBetRepository;

  beforeEach(() => {
    db = new TurfAndWaveDB(`TurfAndWaveTest_${Math.random().toString(36).slice(2)}`);
    repo = new IndexedDbBetRepository(db);
  });

  afterEach(async () => {
    await db.delete();
  });

  it('CRUD 操作と降順ソートが正しく動作する', async () => {
    const r1 = makeRecord({ id: 'a', date: '2026-05-01', venue: '京都' });
    const r2 = makeRecord({ id: 'b', date: '2026-05-10', venue: '東京' });
    await repo.create(r1);
    await repo.create(r2);

    const all = await repo.getAll();
    expect(all.map((r) => r.id)).toEqual(['b', 'a']);

    const updated = await repo.update('a', { payout: 5000, memo: '的中！' });
    expect(updated.payout).toBe(5000);
    expect(updated.memo).toBe('的中！');

    await repo.delete('b');
    const afterDelete = await repo.getAll();
    expect(afterDelete.map((r) => r.id)).toEqual(['a']);
  });

  it('getTopVenues は競技ごとの利用頻度トップ4を返す（同率時は最近利用順）', async () => {
    const seed: BetRecord[] = [
      makeRecord({ id: 'k1', sport: 'keiba', venue: '東京', date: '2026-05-01' }),
      makeRecord({ id: 'k2', sport: 'keiba', venue: '東京', date: '2026-05-02' }),
      makeRecord({ id: 'k3', sport: 'keiba', venue: '東京', date: '2026-05-03' }),
      makeRecord({ id: 'k4', sport: 'keiba', venue: '中山', date: '2026-05-04' }),
      makeRecord({ id: 'k5', sport: 'keiba', venue: '中山', date: '2026-05-05' }),
      makeRecord({ id: 'k6', sport: 'keiba', venue: '大井', date: '2026-05-09' }),
      makeRecord({ id: 'k7', sport: 'keiba', venue: '京都', date: '2026-05-08' }),
      makeRecord({ id: 'k8', sport: 'keiba', venue: '阪神', date: '2026-05-01' }),
      makeRecord({ id: 'b1', sport: 'kyotei', venue: '住之江', date: '2026-05-05' }),
    ];

    await repo.replaceAll(seed);

    const topKeiba = await repo.getTopVenues('keiba', 4);
    // 東京(3) > 中山(2) > 大井(1, 5/9) > 京都(1, 5/8) （阪神 5/1 は5位で除外）
    expect(topKeiba).toEqual(['東京', '中山', '大井', '京都']);

    const topKyotei = await repo.getTopVenues('kyotei', 4);
    expect(topKyotei).toEqual(['住之江']);
  });

  it('Zustand ストア経由で追加・精算・フィルタ・復元・初期化が連携する', async () => {
    const store = createBetStore(repo);

    // 結果待ちとして登録
    const added = await store.getState().addRecord({
      date: '2026-05-12',
      sport: 'kyotei',
      venue: '大村',
      raceNumber: 12,
      betTypes: ['3連単'],
      tickets: [{ betType: '3連単', combination: '01>02>03', stake: 1000, payout: null }],
      stake: 1000,
      payout: null,
      source: 'manual',
    });

    expect(store.getState().records).toHaveLength(1);
    expect(store.getState().topVenues.kyotei).toEqual(['大村']);

    // 精算確定
    await store.getState().settleRecord(added.id, 4200, [
      { betType: '3連単', combination: '01>02>03', stake: 1000, payout: 4200 },
    ]);
    expect(store.getState().records[0].payout).toBe(4200);

    // フィルタ変更
    store.getState().setSportFilter('kyotei');
    store.getState().setPeriodFilter('all');
    expect(store.getState().sportFilter).toBe('kyotei');
    expect(store.getState().periodFilter).toBe('all');

    // 初期化
    await store.getState().clearAllRecords();
    expect(store.getState().records).toHaveLength(0);
    expect(store.getState().topVenues.kyotei).toEqual([]);
  });
});
