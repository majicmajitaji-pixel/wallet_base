import { afterEach, describe, expect, it, vi } from 'vitest';
import type { BetRecord, Ticket } from '../../types/bet';
import {
  DEFAULT_GEMINI_MODEL,
  clearGeminiApiKey,
  detectImageMimeType,
  extractGeminiJsonText,
  getOcrConnectionMode,
  getStoredGeminiApiKey,
  getStoredGeminiModel,
  normalizeOcrBetType,
  normalizeOcrCombination,
  normalizeOcrVenue,
  parseResultScreenshot,
  parseTicketScreenshot,
  runDemoResultOcr,
  runDemoTicketOcr,
  sanitizeGeminiApiKey,
  saveGeminiApiKey,
  saveGeminiModel,
  settleTicketsByPayoutList,
  testGeminiApiConnection,
  validateGeminiApiKeyFormat,
} from '../ocrService';

function createMemoryStorage(): Storage {
  const map = new Map<string, string>();
  return {
    get length() {
      return map.size;
    },
    clear() {
      map.clear();
    },
    getItem(key: string) {
      return map.has(key) ? (map.get(key) ?? null) : null;
    },
    key(index: number) {
      return Array.from(map.keys())[index] ?? null;
    },
    removeItem(key: string) {
      map.delete(key);
    },
    setItem(key: string, value: string) {
      map.set(key, String(value));
    },
  };
}

describe('ocrService（スクショ AI 読み取り・払戻突合ロジック）', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('OCR 文字列を賭式ごとの正規化表記へ変換できる', () => {
    expect(normalizeOcrCombination('単勝', '7', 'keiba')).toBe('07');
    expect(normalizeOcrCombination('馬連', '11-2', 'keiba')).toBe('02-11');
    expect(normalizeOcrCombination('3連単', '1-3-2', 'kyotei')).toBe('01>03>02');
    expect(normalizeOcrCombination('三連単', '１→３→２', 'kyotei')).toBe('01>03>02');
  });

  it('賭式名・開催場名の表記揺れを正規化できる', () => {
    expect(normalizeOcrBetType('３連単', 'kyotei')).toBe('3連単');
    expect(normalizeOcrBetType('三連複', 'keiba')).toBe('3連複');
    expect(normalizeOcrBetType('二連単', 'kyotei')).toBe('2連単');
    expect(normalizeOcrBetType('ワイド', 'kyotei')).toBe('拡連複');
    expect(normalizeOcrVenue('東京競馬場', 'keiba')).toBe('東京');
    expect(normalizeOcrVenue('ボートレース住之江', 'kyotei')).toBe('住之江');
  });

  it('extractGeminiJsonText が思考パートを除外し JSON コードフェンスを除去できる', () => {
    const json = extractGeminiJsonText({
      candidates: [
        {
          content: {
            parts: [
              { thought: true, text: '思考過程のテキスト' },
              { text: '```json\n{"payouts":[]}\n```' },
            ],
          },
        },
      ],
    });
    expect(json).toBe('{"payouts":[]}');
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

  it('localStorage に Gemini API キーを保存すると直接 Gemini API モードで明細・払戻を解析できる', async () => {
    vi.stubGlobal('localStorage', createMemoryStorage());

    expect(getOcrConnectionMode()).toBe('mock');
    expect(getStoredGeminiModel()).toBe(DEFAULT_GEMINI_MODEL);

    saveGeminiApiKey('  test-gemini-key-123  ');
    saveGeminiModel('gemini-3.8-flash');
    expect(getStoredGeminiApiKey()).toBe('test-gemini-key-123');
    expect(getStoredGeminiModel()).toBe('gemini-3.8-flash');
    expect(getOcrConnectionMode()).toBe('gemini_direct');

    const mockFetch = vi.fn<typeof fetch>();
    mockFetch.mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          candidates: [
            {
              content: {
                parts: [
                  {
                    text: JSON.stringify({
                      sport: 'keiba',
                      date: '2026-12-07',
                      venue: '中山競馬場',
                      raceNumber: 11,
                      tickets: [{ betType: '三連単', combination: '7-2-11', stake: 300 }],
                      totalPayout: null,
                    }),
                  },
                ],
              },
            },
          ],
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      ),
    );

    const dummyFile = new File([new Uint8Array([137, 80, 78, 71])], 'slip.png', {
      type: 'image/png',
    });

    const ticketResult = await parseTicketScreenshot(dummyFile, 'keiba', mockFetch);
    expect(ticketResult.isMock).toBe(false);
    expect(ticketResult.venue).toBe('中山');
    expect(ticketResult.tickets).toEqual([
      { betType: '3連単', combination: '07>02>11', stake: 300, payout: null },
    ]);
    expect(ticketResult.stake).toBe(300);

    // 送信ヘッダ・URL・body（非推奨 temperature 未送信）を検証
    const [calledUrl, calledInit] = mockFetch.mock.calls[0];
    expect(String(calledUrl)).toContain('/models/gemini-3.8-flash:generateContent');
    expect((calledInit?.headers as Record<string, string>)['x-goog-api-key']).toBe(
      'test-gemini-key-123',
    );
    const parsedBody = JSON.parse(String(calledInit?.body)) as {
      generationConfig: Record<string, unknown>;
    };
    expect(parsedBody.generationConfig.temperature).toBeUndefined();

    // 払戻スクショ解析も検証
    mockFetch.mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          candidates: [
            {
              content: {
                parts: [
                  {
                    text: JSON.stringify({
                      payouts: [
                        { betType: '３連単', combination: '7>2>11', payoutPer100: 8420 },
                      ],
                    }),
                  },
                ],
              },
            },
          ],
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      ),
    );

    const record: BetRecord = {
      id: 'rec-1',
      date: '2026-12-07',
      sport: 'keiba',
      venue: '中山',
      raceNumber: 11,
      betTypes: ['3連単'],
      tickets: ticketResult.tickets,
      stake: 300,
      payout: null,
      source: 'ocr',
      createdAt: new Date().toISOString(),
    };

    const resultOcr = await parseResultScreenshot(dummyFile, record, mockFetch);
    expect(resultOcr.isMock).toBe(false);
    const settled = settleTicketsByPayoutList(record.tickets, resultOcr.payouts, 'keiba');
    expect(settled.hitTicketCount).toBe(1);
    expect(settled.totalPayout).toBe(3 * 8420);

    clearGeminiApiKey();
    expect(getOcrConnectionMode()).toBe('mock');
  });

  it('Gemini API の 401/429 エラー時に分かりやすい日本語エラーを返す', async () => {
    vi.stubGlobal('localStorage', createMemoryStorage());
    saveGeminiApiKey('invalid-key');

    const dummyFile = new File([new Uint8Array([1, 2, 3])], 'test.png', {
      type: 'image/png',
    });

    const fetch401 = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(new Response('{}', { status: 401 }));
    await expect(parseTicketScreenshot(dummyFile, 'keiba', fetch401)).rejects.toThrow(
      'Gemini API キーが無効',
    );

    const fetch429 = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ error: { message: 'Quota exceeded' } }), { status: 429 }),
      );
    await expect(parseTicketScreenshot(dummyFile, 'keiba', fetch429)).rejects.toThrow(
      '無料枠上限',
    );
  });

  it('マジックバイトから JPEG / PNG / WebP の MIME タイプを正確に判定できる', () => {
    expect(detectImageMimeType(new Uint8Array([0xff, 0xd8, 0xff, 0xe0]), '')).toBe('image/jpeg');
    expect(
      detectImageMimeType(new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), ''),
    ).toBe('image/png');
    expect(
      detectImageMimeType(
        new Uint8Array([0x52, 0x49, 0x46, 0x46, 0, 0, 0, 0, 0x57, 0x45, 0x42, 0x50]),
        '',
      ),
    ).toBe('image/webp');
  });

  it('モデル 404 時に利用可能モデルを自動検出してリトライ・保存し、接続テストも動作する', async () => {
    vi.stubGlobal('localStorage', createMemoryStorage());
    saveGeminiApiKey('valid-key');
    saveGeminiModel('gemini-3.5-flash-lite');

    const mockFetch = vi.fn<typeof fetch>();
    // 1回目: 指定モデル 404
    mockFetch.mockResolvedValueOnce(
      new Response(JSON.stringify({ error: { message: 'Model not found' } }), { status: 404 }),
    );
    // 2回目: models 一覧取得
    mockFetch.mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          models: [
            {
              name: 'models/gemini-2.5-flash',
              supportedGenerationMethods: ['generateContent'],
            },
          ],
        }),
        { status: 200 },
      ),
    );
    // 3回目: フォールバックモデルで成功
    mockFetch.mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          candidates: [
            {
              content: {
                parts: [
                  {
                    text: JSON.stringify({
                      sport: 'kyotei',
                      date: '2026-12-07',
                      venue: '大村',
                      raceNumber: 9,
                      tickets: [{ betType: '3連単', combination: '1-2-3', stake: 200 }],
                      totalPayout: null,
                    }),
                  },
                ],
              },
            },
          ],
        }),
        { status: 200 },
      ),
    );

    const dummyFile = new File([new Uint8Array([0xff, 0xd8, 0xff, 0xe0])], 'photo.jpg', {
      type: '',
    });
    const result = await parseTicketScreenshot(dummyFile, 'kyotei', mockFetch);
    expect(result.venue).toBe('大村');
    expect(getStoredGeminiModel()).toBe('gemini-2.5-flash');

    // 接続テストの検証
    const testFetch = vi.fn<typeof fetch>().mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          models: [
            {
              name: 'models/gemini-2.5-flash',
              supportedGenerationMethods: ['generateContent'],
            },
          ],
        }),
        { status: 200 },
      ),
    );
    const conn = await testGeminiApiConnection('valid-key', 'gemini-3.5-flash-lite', testFetch);
    expect(conn.ok).toBe(true);
    if (conn.ok) {
      expect(conn.activeModel).toBe('gemini-2.5-flash');
      expect(conn.switched).toBe(true);
    }
  });

  it('API キーのサニタイズ・不正文字検知と ?key= / ヘッダ自動フォールバックが動作する', async () => {
    expect(sanitizeGeminiApiKey('  "AIzaSyTest123"\n\u200B  ')).toBe('AIzaSyTest123');
    expect(validateGeminiApiKeyFormat('AIzaSyTest123')).toBeNull();
    expect(validateGeminiApiKeyFormat('マイキー AIza123')).toContain('無効な文字');

    vi.stubGlobal('localStorage', createMemoryStorage());
    saveGeminiApiKey('AIzaSyFallbackTest');

    const fallbackFetch = vi.fn<typeof fetch>();
    // 1回目（?key= 方式）がネットワーク/CORS 例外 → 2回目（x-goog-api-key ヘッダ方式）へ自動フォールバック
    fallbackFetch.mockRejectedValueOnce(new TypeError('Load failed'));
    fallbackFetch.mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          models: [
            {
              name: 'models/gemini-3.5-flash-lite',
              supportedGenerationMethods: ['generateContent'],
            },
          ],
        }),
        { status: 200 },
      ),
    );

    const okConn = await testGeminiApiConnection(
      'AIzaSyFallbackTest',
      'gemini-3.5-flash-lite',
      fallbackFetch,
    );
    expect(okConn.ok).toBe(true);
    expect(String(fallbackFetch.mock.calls[0][0])).toContain('?key=AIzaSyFallbackTest');
    expect(
      (fallbackFetch.mock.calls[1][1]?.headers as Record<string, string>)['x-goog-api-key'],
    ).toBe('AIzaSyFallbackTest');

    // 両方式とも失敗時はブラウザ側の原因メッセージを含める
    const failFetch = vi.fn<typeof fetch>().mockRejectedValue(new TypeError('Load failed'));
    const failConn = await testGeminiApiConnection(
      'AIzaSyFallbackTest',
      'gemini-3.5-flash-lite',
      failFetch,
    );
    expect(failConn.ok).toBe(false);
    if (!failConn.ok) {
      expect(failConn.error).toContain('Load failed');
    }
  });

  it('Safari の Window.fetch 制約（this が params オブジェクトにならないこと）を満たして呼び出せる', async () => {
    const strictThisFetch = (async function (this: unknown) {
      if (this !== undefined && this !== globalThis) {
        throw new TypeError('Can only call Window.fetch on instances of Window');
      }
      return new Response(
        JSON.stringify({
          models: [
            {
              name: 'models/gemini-3.5-flash-lite',
              supportedGenerationMethods: ['generateContent'],
            },
          ],
        }),
        { status: 200 },
      );
    }) as unknown as typeof fetch;

    const res = await testGeminiApiConnection(
      'AIzaSySafariThisTest',
      'gemini-3.5-flash-lite',
      strictThisFetch,
    );
    expect(res.ok).toBe(true);
  });

  it('HTTP 503（サーバー混雑）時に別モデルへ自動フォールバックして解析を成功させられる', async () => {
    vi.stubGlobal('localStorage', createMemoryStorage());
    saveGeminiApiKey('AIzaSyBusy503Test');
    saveGeminiModel('gemini-3.8-flash');

    const mockFetch = vi.fn<typeof fetch>();
    // 1回目: gemini-3.8-flash が 503 混雑
    mockFetch.mockResolvedValueOnce(
      new Response(JSON.stringify({ error: { message: 'High demand' } }), { status: 503 }),
    );
    // 2回目: models 一覧取得
    mockFetch.mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          models: [
            {
              name: 'models/gemini-3.8-flash',
              supportedGenerationMethods: ['generateContent'],
            },
            {
              name: 'models/gemini-3.5-flash-lite',
              supportedGenerationMethods: ['generateContent'],
            },
          ],
        }),
        { status: 200 },
      ),
    );
    // 3回目: gemini-3.5-flash-lite で成功
    mockFetch.mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          candidates: [
            {
              content: {
                parts: [
                  {
                    text: JSON.stringify({
                      sport: 'kyotei',
                      date: '2026-12-08',
                      venue: '平和島',
                      raceNumber: 5,
                      tickets: [{ betType: '3連単', combination: '1-2-3', stake: 100 }],
                      totalPayout: null,
                    }),
                  },
                ],
              },
            },
          ],
        }),
        { status: 200 },
      ),
    );

    const dummyFile = new File([new Uint8Array([0xff, 0xd8, 0xff, 0xe0])], 'slip.jpg', {
      type: 'image/jpeg',
    });
    const res = await parseTicketScreenshot(dummyFile, 'kyotei', mockFetch);
    expect(res.venue).toBe('平和島');
    expect(res.raceNumber).toBe(5);
    // 503 の一時フォールバックでは元の優先モデル設定を上書きしない
    expect(getStoredGeminiModel()).toBe('gemini-3.8-flash');
  });
});
