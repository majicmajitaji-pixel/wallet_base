import { describe, expect, it } from 'vitest';
import type { BetRecord, Ticket } from '../../types/bet';
import {
  normalizeOcrCombination,
  runDemoResultOcr,
  runDemoTicketOcr,
  settleTicketsByPayoutList,
} from '../ocrService';

describe('ocrService（スクショ AI 読み取り・払戻突合ロジック）', () => {
  it('OCR 文字列を賭式ごとの正規化表記へ変換できる', () => {
    expect(normalizeOcrCombination('単勝', '7', 'keiba')).toBe('07');
    expect(normalizeOcrCombination('馬連', '11-2', 'keiba')).toBe('02-11');
    expect(normalizeOcrCombination('3連単', '1-3-2', 'kyotei')).toBe('01>03>02');
  });

  it('settleTicketsByPayoutList が複数買い目から的中を抽出し払戻合計を算出する', () => {
    const tickets: Ticket[] = [
      { betType: '馬連', combination: '02-07', stake: 500, payout: null },
      { betType: '馬連', combination: '02-11', stake: 500, payout: null },
      { betType: '単勝', combination: '07', stake: 1000, payout: null },
    ];

    const payouts = [
      { betType: '単勝', combination: '7', payoutPer100: 380 },
      { betType: '馬連', combination: '7-2', payoutPer100: 1420 },
    ];

    const res = settleTicketsByPayoutList(tickets, payouts, 'keiba');
    expect(res.hitTicketCount).toBe(2);
    expect(res.totalPayout).toBe(5 * 1420 + 10 * 380);
    expect(res.tickets.map((t) => t.payout)).toEqual([7100, 0, 3800]);
  });

  it('モック解析モード（即PAT / テレボート明細 & 払戻デモ）が有効な構造化データを返す', () => {
    const keibaDemo = runDemoTicketOcr('keiba');
    expect(keibaDemo.sport).toBe('keiba');
    expect(keibaDemo.tickets.length).toBeGreaterThan(0);
    expect(keibaDemo.stake).toBe(1500);
    expect(keibaDemo.isMock).toBe(true);

    const kyoteiDemo = runDemoTicketOcr('kyotei');
    expect(kyoteiDemo.sport).toBe('kyotei');
    expect(kyoteiDemo.tickets).toHaveLength(4);
    expect(kyoteiDemo.stake).toBe(2000);

    const mockRecord: BetRecord = {
      id: 'rec-demo',
      date: kyoteiDemo.date,
      sport: 'kyotei',
      venue: kyoteiDemo.venue,
      raceNumber: kyoteiDemo.raceNumber,
      betTypes: kyoteiDemo.betTypes,
      tickets: kyoteiDemo.tickets,
      stake: kyoteiDemo.stake,
      payout: null,
      source: 'ocr',
      createdAt: new Date().toISOString(),
    };
    const resultDemo = runDemoResultOcr(mockRecord);
    const settled = settleTicketsByPayoutList(
      mockRecord.tickets,
      resultDemo.payouts,
      mockRecord.sport,
    );
    expect(settled.hitTicketCount).toBe(1);
    expect(settled.totalPayout).toBeGreaterThan(0);
  });
});
