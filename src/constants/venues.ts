import type { SportType } from '../types/bet';

/** 競馬 開催場定義 */
export interface KeibaVenue {
  /** 開催場名 */
  name: string;
  /** 中央（JRA）または 地方（NAR） */
  category: 'jra' | 'nar';
}

/** 競艇 開催場定義（Boatrace Open API の場コード付き） */
export interface KyoteiVenue {
  /** 公式場コード（"01"〜"24"） */
  code: string;
  /** 開催場名 */
  name: string;
}

/** 競馬：中央 10 場（JRA） */
export const KEIBA_JRA_VENUES: readonly KeibaVenue[] = [
  { name: '札幌', category: 'jra' },
  { name: '函館', category: 'jra' },
  { name: '福島', category: 'jra' },
  { name: '新潟', category: 'jra' },
  { name: '東京', category: 'jra' },
  { name: '中山', category: 'jra' },
  { name: '中京', category: 'jra' },
  { name: '京都', category: 'jra' },
  { name: '阪神', category: 'jra' },
  { name: '小倉', category: 'jra' },
] as const;

/** 競馬：主要地方 14 場（NAR） */
export const KEIBA_NAR_VENUES: readonly KeibaVenue[] = [
  { name: '門別', category: 'nar' },
  { name: '帯広', category: 'nar' },
  { name: '盛岡', category: 'nar' },
  { name: '水沢', category: 'nar' },
  { name: '浦和', category: 'nar' },
  { name: '船橋', category: 'nar' },
  { name: '大井', category: 'nar' },
  { name: '川崎', category: 'nar' },
  { name: '金沢', category: 'nar' },
  { name: '笠松', category: 'nar' },
  { name: '名古屋', category: 'nar' },
  { name: '園田', category: 'nar' },
  { name: '高知', category: 'nar' },
  { name: '佐賀', category: 'nar' },
] as const;

/** 競馬：全 24 場（中央 10 場 + 主要地方 14 場） */
export const KEIBA_VENUES: readonly KeibaVenue[] = [
  ...KEIBA_JRA_VENUES,
  ...KEIBA_NAR_VENUES,
];

/** 競艇：全国 24 場（公式場コード 01:桐生 〜 24:大村） */
export const KYOTEI_VENUES: readonly KyoteiVenue[] = [
  { code: '01', name: '桐生' },
  { code: '02', name: '戸田' },
  { code: '03', name: '江戸川' },
  { code: '04', name: '平和島' },
  { code: '05', name: '多摩川' },
  { code: '06', name: '浜名湖' },
  { code: '07', name: '蒲郡' },
  { code: '08', name: '常滑' },
  { code: '09', name: '津' },
  { code: '10', name: '三国' },
  { code: '11', name: 'びわこ' },
  { code: '12', name: '住之江' },
  { code: '13', name: '尼崎' },
  { code: '14', name: '鳴門' },
  { code: '15', name: '丸亀' },
  { code: '16', name: '児島' },
  { code: '17', name: '宮島' },
  { code: '18', name: '徳山' },
  { code: '19', name: '下関' },
  { code: '20', name: '若松' },
  { code: '21', name: '芦屋' },
  { code: '22', name: '福岡' },
  { code: '23', name: '唐津' },
  { code: '24', name: '大村' },
] as const;

/** 競艇場名から公式場コード（"01"〜"24"）を取得 */
export function getKyoteiVenueCode(venueName: string): string | undefined {
  const normalized = venueName.replace(/競艇場$|ボートレース|^ボートレース/g, '').trim();
  return KYOTEI_VENUES.find((v) => v.name === normalized)?.code;
}

/** 競艇場コード（"01"〜"24" または数値）から開催場名を取得 */
export function getKyoteiVenueName(code: string | number): string | undefined {
  const padded = String(code).padStart(2, '0');
  return KYOTEI_VENUES.find((v) => v.code === padded)?.name;
}

/** 競技種別に応じた全開催場名リストを取得 */
export function getVenueNamesBySport(sport: SportType): string[] {
  if (sport === 'keiba') {
    return KEIBA_VENUES.map((v) => v.name);
  }
  return KYOTEI_VENUES.map((v) => v.name);
}
