/**
 * TURF & WAVE ドメインモデル型定義
 */

/** 競技種別（競馬 / 競艇） */
export type SportType = 'keiba' | 'kyotei';

/** 競技フィルタ（すべて / 競馬 / 競艇） */
export type SportFilter = 'all' | SportType;

/** 期間フィルタ（今日 / 今週 / 今月 / 今年 / 全期間） */
export type PeriodFilter = 'today' | 'week' | 'month' | 'year' | 'all';

/** 登録ソース（手動入力 / スクショ AI 読み取り） */
export type BetSource = 'manual' | 'ocr';

/** 収支判定区分（的中・プラス / トリガミ / ハズレ / 結果待ち） */
export type ResultStatus = 'hit' | 'torigami' | 'miss' | 'pending';

/** 展開済みの個別買い目（1点単位） */
export interface Ticket {
  /** 賭式（例: '単勝' | '馬連' | '3連単'） */
  betType: string;
  /** 正規化済み組み合わせ（順不同: "01-03-07" / 順序あり: "01>03>07" / 単勝系: "07"） */
  combination: string;
  /** 1点あたりの購入額（円） */
  stake: number;
  /** 照合後の払戻額（未確定は null） */
  payout: number | null;
}

/** 1レース分の収支レコード */
export interface BetRecord {
  /** 一意なID（UUID 等） */
  id: string;
  /** 開催日（YYYY-MM-DD） */
  date: string;
  /** 競技種別 */
  sport: SportType;
  /** 開催場名 */
  venue: string;
  /** レース番号（1〜12） */
  raceNumber: number;
  /** 購入した賭式リスト */
  betTypes: string[];
  /** 展開済み買い目配列（かんたん金額のみ登録時は空配列可） */
  tickets: Ticket[];
  /** 総投資額（円） */
  stake: number;
  /** 総払戻額（円。null の場合は「結果待ち」） */
  payout: number | null;
  /** 登録経路 */
  source: BetSource;
  /** レース名・クラス・コース条件（例: 天皇賞（秋）GI 芝2000m） */
  raceCondition?: string;
  /** 確定着順（例: 17-10-3） */
  raceResult?: string;
  /** 任意メモ */
  memo?: string;
  /** 作成日時（ISO 8601 文字列） */
  createdAt: string;
}

/** 新規作成時の入力型（id / createdAt は自動付与可能） */
export type NewBetRecordInput = Omit<BetRecord, 'id' | 'createdAt'> & {
  id?: string;
  createdAt?: string;
};

/** 更新時のパッチ型 */
export type UpdateBetRecordInput = Partial<Omit<BetRecord, 'id' | 'createdAt'>>;

/** 集計サマリー */
export interface StatsSummary {
  /** 確定済みレコードの総投資額（円） */
  totalStake: number;
  /** 確定済みレコードの総払戻額（円） */
  totalPayout: number;
  /** 純収支（totalPayout - totalStake） */
  netProfit: number;
  /** 回収率（%、小数第1位丸め。総投資額 0 のときは 0） */
  recoveryRate: number;
  /** 的中件数（確定済みかつ payout > 0 の件数） */
  hitCount: number;
  /** 的中率（%、小数第1位丸め。確定済み件数 0 のときは 0） */
  hitRate: number;
  /** 結果確定済み件数 */
  settledCount: number;
  /** 結果待ち件数（payout === null） */
  pendingCount: number;
  /** 結果待ち投資額合計（円） */
  pendingStake: number;
}

/** グループ別（開催場別・賭式別・競技別など）の集計結果 */
export interface GroupStats extends StatsSummary {
  /** グループキー（開催場名・賭式名など） */
  key: string;
}
