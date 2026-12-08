import { describe, expect, it } from 'vitest';
import {
  calcTicketsTotalStake,
  expandBox,
  expandFormation,
  expandNagashi,
  expandTickets,
  normalizeCombination,
} from '../ticketExpander';

describe('normalizeCombination（表記正規化）', () => {
  it('単勝系は2桁ゼロ埋め文字列に正規化される', () => {
    expect(normalizeCombination([7], false)).toBe('07');
    expect(normalizeCombination([12], false)).toBe('12');
  });

  it('順不同の賭式は昇順ハイフン区切りに正規化される', () => {
    expect(normalizeCombination([7, 1, 3], false)).toBe('01-03-07');
    expect(normalizeCombination([18, 2], false)).toBe('02-18');
  });

  it('順序ありの賭式は入力順を保持し矢印区切りに正規化される', () => {
    expect(normalizeCombination([7, 1, 3], true)).toBe('07>01>03');
    expect(normalizeCombination([3, 1], true)).toBe('03>01');
  });
});

describe('expandBox（BOX 展開）', () => {
  it('単勝・複勝は選択番号が2桁ゼロ埋めで1点ずつ展開される', () => {
    expect(expandBox('単勝', [7, 1, 7], { sport: 'keiba' })).toEqual(['01', '07']);
    expect(expandBox('複勝', [3, 1], { sport: 'kyotei' })).toEqual(['01', '03']);
  });

  it('馬連（順不同2頭）3頭BOXは3点、昇順ハイフンで展開される', () => {
    expect(expandBox('馬連', [7, 1, 3], { sport: 'keiba' })).toEqual([
      '01-03',
      '01-07',
      '03-07',
    ]);
  });

  it('馬単（順序あり2頭）3頭BOXは6点、矢印区切りで展開される', () => {
    expect(expandBox('馬単', [3, 1, 7], { sport: 'keiba' })).toEqual([
      '01>03',
      '01>07',
      '03>01',
      '03>07',
      '07>01',
      '07>03',
    ]);
  });

  it('3連複4頭BOXは4点、3連単3頭BOXは6点に展開される', () => {
    expect(expandBox('3連複', [1, 3, 7, 10], { sport: 'keiba' })).toEqual([
      '01-03-07',
      '01-03-10',
      '01-07-10',
      '03-07-10',
    ]);
    expect(expandBox('3連単', [1, 2, 3], { sport: 'kyotei' })).toEqual([
      '01>02>03',
      '01>03>02',
      '02>01>03',
      '02>03>01',
      '03>01>02',
      '03>02>01',
    ]);
  });

  it('枠連のゾロ目オプションが有効な場合のみ同一枠番号が含まれる', () => {
    expect(expandBox('枠連', [1, 2], { sport: 'keiba' })).toEqual(['01-02']);
    expect(expandBox('枠連', [1, 2], { sport: 'keiba', includeSameNumber: true })).toEqual([
      '01-01',
      '01-02',
      '02-02',
    ]);
  });

  it('競技の最大番号を超える値や不正値は除外される', () => {
    // 競艇は 1〜6 号艇のみ有効
    expect(expandBox('2連複', [1, 2, 7, 0, -1], { sport: 'kyotei' })).toEqual(['01-02']);
  });
});

describe('expandNagashi（1着・軸流し展開）', () => {
  it('馬連・ワイドの軸1頭流しは軸と相手の重複を除き昇順ハイフンで展開される', () => {
    expect(expandNagashi('馬連', [5], [1, 5, 8, 12], { sport: 'keiba' })).toEqual([
      '01-05',
      '05-08',
      '05-12',
    ]);
  });

  it('馬単・2連単の1着流しとマルチ展開が正しく動作する', () => {
    expect(expandNagashi('2連単', [1], [2, 3], { sport: 'kyotei' })).toEqual([
      '01>02',
      '01>03',
    ]);
    expect(expandNagashi('2連単', [1], [2, 3], { sport: 'kyotei', multi: true })).toEqual([
      '01>02',
      '01>03',
      '02>01',
      '03>01',
    ]);
  });

  it('3連単の1着軸流し（相手3艇）は6点、1・2着軸流し（相手3艇）は3点になる', () => {
    expect(expandNagashi('3連単', [1], [2, 3, 4], { sport: 'kyotei' })).toEqual([
      '01>02>03',
      '01>02>04',
      '01>03>02',
      '01>03>04',
      '01>04>02',
      '01>04>03',
    ]);

    expect(expandNagashi('3連単', [1, 3], [2, 4, 5], { sport: 'kyotei' })).toEqual([
      '01>03>02',
      '01>03>04',
      '01>03>05',
    ]);
  });

  it('3連複の軸1頭流し（相手3頭）は3点、軸2頭流し（相手3頭）は3点になる', () => {
    expect(expandNagashi('3連複', [7], [1, 3, 7, 10], { sport: 'keiba' })).toEqual([
      '01-03-07',
      '01-07-10',
      '03-07-10',
    ]);

    expect(expandNagashi('3連複', [3, 7], [1, 3, 5, 10], { sport: 'keiba' })).toEqual([
      '01-03-07',
      '03-05-07',
      '03-07-10',
    ]);
  });

  it('3連単軸2頭マルチ（相手2艇）は12点になる', () => {
    const combos = expandNagashi('3連単', [1, 2], [3, 4], { sport: 'kyotei', multi: true });
    expect(combos).toHaveLength(12);
    expect(combos).toContain('03>01>02');
    expect(combos).toContain('04>02>01');
  });
});

describe('expandFormation（フォーメーション展開）', () => {
  it('競艇3連単フォーメーション [1]-[2,3]-[2,3,4] は4点に展開される', () => {
    expect(expandFormation('3連単', [[1], [2, 3], [2, 3, 4]], { sport: 'kyotei' })).toEqual([
      '01>02>03',
      '01>02>04',
      '01>03>02',
      '01>03>04',
    ]);
  });

  it('順不同の馬連フォーメーション [1,2]-[2,3] は重複を除き3点に正規化される', () => {
    expect(expandFormation('馬連', [[1, 2], [2, 3]], { sport: 'keiba' })).toEqual([
      '01-02',
      '01-03',
      '02-03',
    ]);
  });

  it('枠連フォーメーションは同一枠のゾロ目を許容しつつ重複を排除する', () => {
    expect(expandFormation('枠連', [[1, 2], [1, 2]], { sport: 'keiba' })).toEqual([
      '01-01',
      '01-02',
      '02-02',
    ]);
  });

  it('いずれかのスロットが空の場合は空配列を返す', () => {
    expect(expandFormation('3連単', [[1], [], [2, 3]], { sport: 'kyotei' })).toEqual([]);
  });
});

describe('expandTickets・calcTicketsTotalStake（統合API）', () => {
  it('展開された Ticket 配列に1点あたり金額と payout: null が設定され合計金額が一致する', () => {
    const tickets = expandTickets({
      mode: 'formation',
      betType: '3連単',
      sport: 'kyotei',
      slots: [[1], [2, 3], [2, 3, 4, 5]],
      stakePerTicket: 200,
    });

    expect(tickets).toHaveLength(6);
    expect(tickets[0]).toEqual({
      betType: '3連単',
      combination: '01>02>03',
      stake: 200,
      payout: null,
    });
    expect(calcTicketsTotalStake(tickets)).toBe(1200);
  });
});
