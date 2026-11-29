export async function onRequestPost(context) {
  const { request, env } = context;

  try {
    if (!env.GEMINI_API_KEY) {
      return jsonResponse(
        { error: "GEMINI_API_KEY が設定されていません。" },
        500
      );
    }

    const body = await request.json();
    const imageBase64 = body && body.imageBase64;
    const mimeType = (body && body.mimeType) || "image/jpeg";

    if (!imageBase64 || typeof imageBase64 !== "string") {
      return jsonResponse(
        { error: "画像データが見つかりません。" },
        400
      );
    }

    const prompt = [
      "画像に写っている成分表示・原材料表示・ラベルの文字を、できるだけ正確に文字起こししてください。",
      "余計な前置きや解説、マークダウン記法（```など）は付けず、読み取ったテキストのみを出力してください。",
      "改行や記号も見える通りに再現してください。",
    ].join("\n");

    const model = "gemini-2.5-flash";
    const endpoint = `[https://generativelanguage.googleapis.com/v1beta/models/$](https://generativelanguage.googleapis.com/v1beta/models/$){model}:generateContent?key=${encodeURIComponent(
      env.GEMINI_API_KEY
    )}`;

    const geminiResponse = await fetch(endpoint, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        contents: [
          {
            parts: [
              { text: prompt },
              {
                inlineData: {
                  mimeType,
                  data: imageBase64,
                },
              },
            ],
          },
        ],
      }),
    });

    const data = await geminiResponse.json();

    if (!geminiResponse.ok) {
      const apiMessage =
        (data && data.error && data.error.message) ||
        "Gemini API の呼び出しに失敗しました。";
      return jsonResponse({ error: apiMessage }, geminiResponse.status);
    }

    const text = extractTextFromGemini(data).trim();
    return jsonResponse({ text }, 200);
  } catch (err) {
    return jsonResponse(
      { error: err && err.message ? err.message : "サーバーエラーが発生しました。" },
      500
    );
  }
}

function extractTextFromGemini(data) {
  const candidates = data && data.candidates;
  if (!Array.isArray(candidates) || candidates.length === 0) {
    return "";
  }
  const parts =
    candidates[0] &&
    candidates[0].content &&
    Array.isArray(candidates[0].content.parts)
      ? candidates[0].content.parts
      : [];

  return parts
    .map((part) => (part && typeof part.text === "string" ? part.text : ""))
    .join("");
}

function jsonResponse(payload, status = 200) {
  return new Response(JSON.stringify(payload), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
    },
  });
}