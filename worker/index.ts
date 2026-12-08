/**
 * TURF & WAVE — スクショ AI 読み取り用 Cloudflare Workers プロキシ
 *
 * 環境変数（Secret）:
 *   - GEMINI_API_KEY: Google Gemini API キー（wrangler secret put GEMINI_API_KEY）
 *   - ALLOWED_ORIGIN: 許可するフロントエンドオリジン（未設定時は "*"）
 *
 * 対応モード:
 *   - mode: "ticket" -> 明細スクショから { sport, date, venue, raceNumber, tickets[], totalPayout } を抽出
 *   - mode: "result" -> 払戻一覧スクショから { payouts: { betType, combination, payoutPer100 }[] } を抽出
 */

export interface WorkerEnv {
  GEMINI_API_KEY: string;
  ALLOWED_ORIGIN?: string;
}

interface WorkerRequestBody {
  mode: 'ticket' | 'result';
  sport?: 'keiba' | 'kyotei';
  imageBase64: string;
  mimeType?: string;
}

const GEMINI_MODEL = 'gemini-3.5-flash-lite';

/** モード 1（明細登録）用 Gemini Structured Outputs スキーマ */
const TICKET_RESPONSE_SCHEMA = {
  type: 'OBJECT',
  properties: {
    sport: { type: 'STRING', enum: ['keiba', 'kyotei'] },
    date: { type: 'STRING', description: '開催日（YYYY-MM-DD）' },
    venue: { type: 'STRING', description: '開催場名（例: 東京, 住之江）' },
    raceNumber: { type: 'INTEGER', description: 'レース番号（1〜12）' },
    tickets: {
      type: 'ARRAY',
      items: {
        type: 'OBJECT',
        properties: {
          betType: { type: 'STRING', description: '賭式（例: 単勝, 馬連, 3連単）' },
          combination: {
            type: 'STRING',
            description:
              '正規化組み合わせ（順不同は昇順ハイフン 01-03-07、順序ありは矢印 01>03>07、単勝系は2桁ゼロ埋め 07）',
          },
          stake: { type: 'INTEGER', description: '1点あたりの購入額（円）' },
        },
        required: ['betType', 'combination', 'stake'],
      },
    },
    totalPayout: {
      type: 'INTEGER',
      nullable: true,
      description: '払戻額が記載されている場合は数値（円）、未確定なら null',
    },
  },
  required: ['sport', 'date', 'venue', 'raceNumber', 'tickets', 'totalPayout'],
};

/** モード 2（結果精算）用 Gemini Structured Outputs スキーマ */
const RESULT_RESPONSE_SCHEMA = {
  type: 'OBJECT',
  properties: {
    payouts: {
      type: 'ARRAY',
      items: {
        type: 'OBJECT',
        properties: {
          betType: { type: 'STRING', description: '賭式（例: 単勝, 馬連, 3連単）' },
          combination: {
            type: 'STRING',
            description:
              '正規化組み合わせ（順不同は昇順ハイフン 01-03-07、順序ありは矢印 01>03>07、単勝系は2桁ゼロ埋め 07）',
          },
          payoutPer100: { type: 'INTEGER', description: '100円あたりの払戻金額（円）' },
        },
        required: ['betType', 'combination', 'payoutPer100'],
      },
    },
  },
  required: ['payouts'],
};

/** CORS ヘッダーを生成 */
function buildCorsHeaders(env: WorkerEnv): Record<string, string> {
  return {
    'Access-Control-Allow-Origin': env.ALLOWED_ORIGIN || '*',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type',
  };
}

/** JSON レスポンス生成ヘルパー */
function jsonResponse(body: unknown, status: number, env: WorkerEnv): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      ...buildCorsHeaders(env),
    },
  });
}

export default {
  async fetch(request: Request, env: WorkerEnv): Promise<Response> {
    if (request.method === 'OPTIONS') {
      return new Response(null, { status: 204, headers: buildCorsHeaders(env) });
    }

    if (request.method !== 'POST') {
      return jsonResponse({ error: 'POST メソッドのみ受け付けています。' }, 405, env);
    }

    if (!env.GEMINI_API_KEY) {
      return jsonResponse(
        { error: 'サーバーに GEMINI_API_KEY が設定されていません。' },
        500,
        env,
      );
    }

    let payload: WorkerRequestBody;
    try {
      payload = (await request.json()) as WorkerRequestBody;
    } catch {
      return jsonResponse({ error: 'リクエストボディが正しい JSON ではありません。' }, 400, env);
    }

    if (!payload.imageBase64 || (payload.mode !== 'ticket' && payload.mode !== 'result')) {
      return jsonResponse(
        { error: 'mode（ticket / result）および imageBase64 を指定してください。' },
        400,
        env,
      );
    }

    const promptText =
      payload.mode === 'ticket'
        ? [
            'あなたは日本の競馬（JRA/NAR/即PAT）および競艇（テレボート）の投票明細・馬券・舟券を正確に読み取るOCRエンジンです。',
            '画像から競技(keiba/kyotei)・開催日(YYYY-MM-DD)・開催場名・レース番号(1〜12)・展開済みの各買い目(betType, combination, stake)・総払戻額(未確定ならnull)を抽出してください。',
            'BOXや流し表記がある場合は必ず1点ずつの買い目へ展開し、番号は2桁ゼロ埋めにしてください（順不同は昇順ハイフン "01-03-07"、順序ありは矢印 "01>03>07"、単勝/複勝は "07"）。',
          ].join('\n')
        : [
            'あなたは日本の競馬・競艇の払戻一覧スクリーンショットを読み取るOCRエンジンです。',
            '画像に含まれるすべての賭式の的中組み合わせと100円あたりの払戻金額（円）を payouts 配列として抽出してください。',
            '番号は2桁ゼロ埋めとし、順不同は昇順ハイフン（例: "01-03-07"）、順序ありは矢印（例: "01>03>07"）、単勝・複勝は2桁（例: "07"）に正規化してください。',
          ].join('\n');

    const responseSchema =
      payload.mode === 'ticket' ? TICKET_RESPONSE_SCHEMA : RESULT_RESPONSE_SCHEMA;

    const geminiEndpoint = `https://generativelanguage.googleapis.com/v1beta/models/${GEMINI_MODEL}:generateContent`;

    const geminiRes = await fetch(geminiEndpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-goog-api-key': env.GEMINI_API_KEY,
      },
      body: JSON.stringify({
        contents: [
          {
            role: 'user',
            parts: [
              { text: promptText },
              {
                inlineData: {
                  mimeType: payload.mimeType || 'image/png',
                  data: payload.imageBase64,
                },
              },
            ],
          },
        ],
        generationConfig: {
          responseMimeType: 'application/json',
          responseSchema,
        },
      }),
    });

    if (!geminiRes.ok) {
      const errorText = await geminiRes.text();
      return jsonResponse(
        { error: 'Gemini API の呼び出しに失敗しました。', detail: errorText },
        502,
        env,
      );
    }

    const geminiJson = (await geminiRes.json()) as {
      candidates?: Array<{
        content?: { parts?: Array<{ text?: string; thought?: boolean }> };
      }>;
    };

    const parts = geminiJson.candidates?.[0]?.content?.parts ?? [];
    const answerPart =
      parts.find((p) => !p.thought && typeof p.text === 'string' && p.text.trim() !== '') ??
      parts.find((p) => typeof p.text === 'string' && p.text.trim() !== '');
    const rawText = answerPart?.text?.trim();
    if (!rawText) {
      return jsonResponse({ error: 'Gemini API から有効な解析結果を取得できませんでした。' }, 502, env);
    }

    try {
      const cleaned = rawText.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '').trim();
      const structured = JSON.parse(cleaned);
      return jsonResponse(structured, 200, env);
    } catch {
      return jsonResponse({ error: '解析結果の JSON パースに失敗しました。' }, 502, env);
    }
  },
};
