import type { BetRecord } from '../types/bet';
import { formatLocalDate } from './calcStats';

/** 基準日から n 日ずらした YYYY-MM-DD を返す */
function offsetDate(base: Date, days: number): string {
  const d = new Date(base.getFullYear(), base.getMonth(), base.getDate() + days);
  return formatLocalDate(d);
}

/**
 * 動作確認・デモ復元用のリアルなサンプルレコードを生成する
 * 今日を基準に今月内の的中・トリガミ・ハズレ・結果待ちをバランスよく配置
 */
export function createSampleRecords(baseDate: Date = new Date()): BetRecord[] {
  const today = offsetDate(baseDate, 0);
  const d1 = offsetDate(baseDate, -1);
  const d2 = offsetDate(baseDate, -2);
  const d4 = offsetDate(baseDate, -4);
  const d6 = offsetDate(baseDate, -6);
  const d9 = offsetDate(baseDate, -9);

  return [
    {
      id: 'demo-pending-keiba-1',
      date: today,
      sport: 'keiba',
      venue: '東京',
      raceNumber: 11,
      betTypes: ['3連複'],
      tickets: [
        { betType: '3連複', combination: '01-03-07', stake: 500, payout: null },
        { betType: '3連複', combination: '01-03-10', stake: 500, payout: null },
        { betType: '3連複', combination: '01-07-10', stake: 500, payout: null },
        { betType: '3連複', combination: '03-07-10', stake: 500, payout: null },
      ],
      stake: 2000,
      payout: null,
      source: 'manual',
      memo: 'メイン重賞 4頭BOX',
      createdAt: `${today}T05:30:00.000Z`,
    },
    {
      id: 'demo-pending-kyotei-1',
      date: today,
      sport: 'kyotei',
      venue: '住之江',
      raceNumber: 12,
      betTypes: ['3連単'],
      tickets: [
        { betType: '3連単', combination: '01>02>03', stake: 300, payout: null },
        { betType: '3連単', combination: '01>02>04', stake: 300, payout: null },
        { betType: '3連単', combination: '01>03>02', stake: 300, payout: null },
        { betType: '3連単', combination: '01>03>04', stake: 300, payout: null },
      ],
      stake: 1200,
      payout: null,
      source: 'manual',
      memo: 'ナイター優勝戦 1号艇逃げ本線',
      createdAt: `${today}T09:10:00.000Z`,
    },
    {
      id: 'demo-hit-keiba-1',
      date: d1,
      sport: 'keiba',
      venue: '東京',
      raceNumber: 11,
      betTypes: ['馬連'],
      tickets: [
        { betType: '馬連', combination: '02-07', stake: 1000, payout: 7400 },
        { betType: '馬連', combination: '02-11', stake: 1000, payout: 0 },
        { betType: '馬連', combination: '07-11', stake: 1000, payout: 0 },
      ],
      stake: 3000,
      payout: 7400,
      source: 'manual',
      memo: '差し決着で本線的中',
      createdAt: `${d1}T06:45:00.000Z`,
    },
    {
      id: 'demo-torigami-kyotei-1',
      date: d2,
      sport: 'kyotei',
      venue: '大村',
      raceNumber: 10,
      betTypes: ['3連単'],
      tickets: [
        { betType: '3連単', combination: '01>02>03', stake: 500, payout: 2100 },
        { betType: '3連単', combination: '01>02>04', stake: 500, payout: 0 },
        { betType: '3連単', combination: '01>03>02', stake: 500, payout: 0 },
        { betType: '3連単', combination: '01>03>04', stake: 500, payout: 0 },
        { betType: '3連単', combination: '01>04>02', stake: 500, payout: 0 },
      ],
      stake: 2500,
      payout: 2100,
      source: 'manual',
      memo: '堅すぎた本命サイド',
      createdAt: `${d2}T10:15:00.000Z`,
    },
    {
      id: 'demo-miss-keiba-1',
      date: d4,
      sport: 'keiba',
      venue: '京都',
      raceNumber: 9,
      betTypes: ['ワイド'],
      tickets: [
        { betType: 'ワイド', combination: '04-08', stake: 1000, payout: 0 },
        { betType: 'ワイド', combination: '04-12', stake: 1000, payout: 0 },
      ],
      stake: 2000,
      payout: 0,
      source: 'manual',
      memo: '4着惜敗',
      createdAt: `${d4}T05:25:00.000Z`,
    },
    {
      id: 'demo-hit-kyotei-2',
      date: d6,
      sport: 'kyotei',
      venue: '平和島',
      raceNumber: 11,
      betTypes: ['3連単'],
      tickets: [
        { betType: '3連単', combination: '03>01>05', stake: 500, payout: 9600 },
        { betType: '3連単', combination: '03>05>01', stake: 500, payout: 0 },
        { betType: '3連単', combination: '01>03>05', stake: 500, payout: 0 },
      ],
      stake: 1500,
      payout: 9600,
      source: 'manual',
      memo: '3コースまくり差し一閃',
      createdAt: `${d6}T07:05:00.000Z`,
    },
    {
      id: 'demo-miss-kyotei-2',
      date: d9,
      sport: 'kyotei',
      venue: '住之江',
      raceNumber: 8,
      betTypes: ['2連単'],
      tickets: [
        { betType: '2連単', combination: '01>02', stake: 1000, payout: 0 },
        { betType: '2連単', combination: '01>03', stake: 1000, payout: 0 },
      ],
      stake: 2000,
      payout: 0,
      source: 'manual',
      memo: 'イン飛んで波乱',
      createdAt: `${d9}T08:40:00.000Z`,
    },
  ];
}
