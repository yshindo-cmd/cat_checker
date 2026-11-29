// 照合するNG成分。要素を追加するだけで確認対象を増やせます。
// 照合は部分一致です。短い語は、より長い成分名の一部としてヒットすることがあります。
const NG_INGREDIENTS = [
  "キシリトール",
  "プロピレングリコール",
  "タマネギ",
  "ブドウ",
  "チョコレート",
];

const imageInput = document.getElementById("image-input");
const preview = document.getElementById("preview");
const ocrStatus = document.getElementById("ocr-status");
const ingredientText = document.getElementById("ingredient-text");
const checkButton = document.getElementById("check-button");
const result = document.getElementById("result");

let previewUrl = "";
let ocrToken = 0;

imageInput.addEventListener("change", onImageSelected);
checkButton.addEventListener("click", checkIngredients);

function onImageSelected() {
  const file = imageInput.files && imageInput.files[0];
  if (!file) {
    return;
  }

  if (!file.type.startsWith("image/")) {
    ocrStatus.textContent =
      "画像を選択してください。テキストボックスに直接入力または貼り付けしてください。";
    return;
  }

  if (previewUrl) {
    URL.revokeObjectURL(previewUrl);
  }
  previewUrl = URL.createObjectURL(file);
  preview.src = previewUrl;
  preview.hidden = false;

  recognizeImage(file);
}

async function recognizeImage(file) {
  const token = ++ocrToken;
  ocrStatus.textContent = "読み取り中...";

  try {
    const { base64, mimeType } = await fileToBase64Payload(file);

    const response = await fetch("/api/ocr", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        imageBase64: base64,
        mimeType,
      }),
    });

    const data = await response.json().catch(() => ({}));
    if (token !== ocrToken) {
      return;
    }

    if (!response.ok) {
      throw new Error(data.error || "読み取りに失敗しました。");
    }

    const text = (data && data.text ? data.text : "").trim();
    if (!text) {
      ocrStatus.textContent =
        "文字を読み取れませんでした。テキストボックスに直接入力または貼り付けしてください。";
      return;
    }

    ingredientText.value = text;
    ocrStatus.textContent =
      "読み取りが完了しました。内容を確認し、必要なら編集してください。";
  } catch (error) {
    if (token !== ocrToken) {
      return;
    }
    const detail = error && error.message ? `（${error.message}）` : "";
    ocrStatus.textContent = `読み取りに失敗しました${detail}。テキストボックスに直接入力または貼り付けしてください。`;
  }
}

function fileToBase64Payload(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const resultStr = String(reader.result || "");
      const commaIndex = resultStr.indexOf(",");
      if (commaIndex === -1) {
        reject(new Error("画像データの変換に失敗しました。"));
        return;
      }
      const header = resultStr.slice(0, commaIndex);
      const base64 = resultStr.slice(commaIndex + 1);
      const match = header.match(/data:([^;]+);base64/);
      const mimeType = (match && match[1]) || file.type || "image/jpeg";
      resolve({ base64, mimeType });
    };
    reader.onerror = () => reject(new Error("ファイルの読み込みに失敗しました。"));
    reader.readAsDataURL(file);
  });
}

function checkIngredients() {
  const text = normalizeForMatch(ingredientText.value);

  if (!text) {
    showResult("result-info", "成分を入力または読み取ってください");
    return;
  }

  const hits = NG_INGREDIENTS.filter((name) => {
    const key = normalizeForMatch(name);
    return key !== "" && text.includes(key);
  });

  if (hits.length === 0) {
    showResult("result-ok", "問題なし: 登録したNG成分は見つかりませんでした。");
    return;
  }

  const message = document.createElement("p");
  message.textContent = "注意: 登録したNG成分が見つかりました。";

  const list = document.createElement("ul");
  hits.forEach((name) => {
    const item = document.createElement("li");
    item.textContent = name;
    list.appendChild(item);
  });

  showResult("result-warn", [message, list]);
}

function normalizeForMatch(value) {
  return String(value ?? "")
    .replace(/[\uFF01-\uFF5E]/g, (ch) =>
      String.fromCharCode(ch.charCodeAt(0) - 0xfee0)
    )
    .replace(/\u3000/g, "")
    .replace(/\s+/g, "")
    .toLowerCase();
}

function showResult(kind, content) {
  result.className = kind;
  result.replaceChildren();

  if (typeof content === "string") {
    result.textContent = content;
    return;
  }

  content.forEach((node) => {
    result.appendChild(node);
  });
}