import { describe, expect, it, vi } from 'vitest';
import type { BetRecord, Ticket } from '../../types/bet';
import {
  autoSettleKyoteiRecords,
  buildBoatraceResultsUrl,
  matchBoatraceTickets,
  normalizeBoatraceCombination,
  type BoatraceApiRaceResult,
} from '../boatraceApi';

describe('boatraceApi（URL生成・表記正規化）', () => {
  it('YYYY-MM-DD から Boatrace Open API v2 の URL を正しく組み立てる', () => {
    expect(buildBoatraceResultsUrl('2026-05-10')).toBe(
      'https://boatraceopenapi.github.io/results/v2/2026/20260510.json',
    );
  });

  it('API の組み合わせ文字列を本アプリの正規化表記へ変換できる', () => {
    expect(normalizeBoatraceCombination('1-2-3', true)).toBe('01>02>03');
    expect(normalizeBoatraceCombination('3=1=2', false)).toBe('01-02-03');
    expect(normalizeBoatraceCombination('4-1', false)).toBe('01-04');
    expect(normalizeBoatraceCombination('5', false)).toBe('05');
  });
});

describe('matchBoatraceTickets（買い目自動照合）', () => {
  const sampleResult: BoatraceApiRaceResult = {
    race_date: '2026-05-10',
    race_stadium_number: 12, // 住之江
    race_number: 12,
    payouts: {
      win: [{ combination: '1', payout: 150 }],
      exacta: [{ combination: '1-3', payout: 420 }],
      quinella: [{ combination: '1=3', payout: 260 }],
      quinella_place: [
        { combination: '1=3', payout: 170 },
        { combination: '1=4', payout: 220 },
        { combination: '3=4', payout: 510 },
      ],
      trifecta: [{ combination: '1-3-4', payout: 1850 }],
      trio: [{ combination: '1=3=4', payout: 620 }],
    },
  };

  it('3連単・3連複・拡連複・単勝の的中を Math.floor(stake/100)*payoutPer100 で正確に算出する', () => {
    const tickets: Ticket[] = [
      { betType: '3連単', combination: '01>03>04', stake: 300, payout: null }, // 3 * 1850 = 5550
      { betType: '3連単', combination: '01>04>03', stake: 300, payout: null }, // ハズレ 0
      { betType: '3連複', combination: '01-03-04', stake: 200, payout: null }, // 2 * 620 = 1240
      { betType: '拡連複', combination: '03-04', stake: 500, payout: null }, // 5 * 510 = 2550
      { betType: '単勝', combination: '01', stake: 150, payout: null }, // floor(150/100)=1 * 150 = 150
    ];

    const matched = matchBoatraceTickets(tickets, sampleResult);
    expect(matched.hitTicketCount).toBe(4);
    expect(matched.totalPayout).toBe(5550 + 1240 + 2550 + 150);
    expect(matched.tickets.map((t) => t.payout)).toEqual([5550, 0, 1240, 2550, 150]);
  });

  it('すべてハズレの場合は totalPayout が 0 になり全 tickets.payout が 0 に確定する', () => {
    const tickets: Ticket[] = [
      { betType: '3連単', combination: '02>01>03', stake: 500, payout: null },
      { betType: '2連単', combination: '02>01', stake: 500, payout: null },
    ];
    const matched = matchBoatraceTickets(tickets, sampleResult);
    expect(matched.hitTicketCount).toBe(0);
    expect(matched.totalPayout).toBe(0);
    expect(matched.tickets.every((t) => t.payout === 0)).toBe(true);
  });
});

describe('autoSettleKyoteiRecords（API 一括照合と未公開 404 ハンドリング）', () => {
  const kyoteiPending: BetRecord = {
    id: 'k-pending-1',
    date: '2026-05-10',
    sport: 'kyotei',
    venue: '住之江',
    raceNumber: 12,
    betTypes: ['3連単'],
    tickets: [
      { betType: '3連単', combination: '01>02>03', stake: 500, payout: null },
      { betType: '3連単', combination: '01>03>02', stake: 500, payout: null },
    ],
    stake: 1000,
    payout: null,
    source: 'manual',
    createdAt: '2026-05-10T09:00:00.000Z',
  };

  it('場コード（12:住之江）と 12R で一致したレースを自動精算する', async () => {
    const mockFetch = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({
        results: [
          {
            race_stadium_number: 12,
            race_number: 12,
            payouts: {
              trifecta: [{ combination: '1-2-3', payout: 1240 }],
            },
          },
        ],
      }),
    }) as unknown as typeof fetch;

    const summary = await autoSettleKyoteiRecords([kyoteiPending], mockFetch);
    expect(summary.settled).toHaveLength(1);
    expect(summary.settled[0].totalPayout).toBe(6200);
    expect(summary.unmatchedCount).toBe(0);
    expect(mockFetch).toHaveBeenCalledTimes(1);
  });

  it('当日未公開（HTTP 404）の場合はクラッシュせず notPublishedDates として返す', async () => {
    const mockFetch = vi.fn().mockResolvedValue({
      ok: false,
      status: 404,
    }) as unknown as typeof fetch;

    const summary = await autoSettleKyoteiRecords([kyoteiPending], mockFetch);
    expect(summary.settled).toHaveLength(0);
    expect(summary.unmatchedCount).toBe(1);
    expect(summary.notPublishedDates).toEqual(['2026-05-10']);
    expect(summary.errorMessage).toBeUndefined();
  });

  it('結果未確定（payouts の各キーが null / 空配列）のレースはハズレ精算せず結果待ちのまま残す', async () => {
    const mockFetch = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({
        results: [
          {
            race_stadium_number: 12,
            race_number: 12,
            payouts: {
              win: null,
              place: null,
              exacta: null,
              quinella: null,
              quinella_place: null,
              trifecta: [],
              trio: null,
            },
          },
        ],
      }),
    }) as unknown as typeof fetch;

    const summary = await autoSettleKyoteiRecords([kyoteiPending], mockFetch);
    expect(summary.settled).toHaveLength(0);
    expect(summary.unmatchedCount).toBe(1);
  });

  it('レース中止（is_canceled: true）の場合はハズレ精算せず結果待ちのまま残す', async () => {
    const mockFetch = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({
        results: [
          {
            race_stadium_number: 12,
            race_number: 12,
            is_canceled: true,
            payouts: {
              trifecta: [{ combination: '1-2-3', payout: 1240 }],
            },
          },
        ],
      }),
    }) as unknown as typeof fetch;

    const summary = await autoSettleKyoteiRecords([kyoteiPending], mockFetch);
    expect(summary.settled).toHaveLength(0);
    expect(summary.unmatchedCount).toBe(1);
  });
});
