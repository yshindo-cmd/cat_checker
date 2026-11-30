// 照合するNG成分。要素を追加するだけで確認対象を増やせます。
// 照合は部分一致です。短い語は、より長い成分名の一部としてヒットすることがあります。
const NG_INGREDIENTS = [
  "キシリトール",
  "プロピレングリコール",
  "タマネギ",
  "ブドウ",
  "チョコレート",
];

const MAX_OCR_DIMENSION = 1000; // 長辺の最大ピクセル数
const JPEG_QUALITY = 0.8;       // 圧縮率（0.0〜1.0）

const imageInput = document.getElementById("image-input");
const cropArea = document.getElementById("crop-area");
const preview = document.getElementById("preview");
const cropOcrButton = document.getElementById("crop-ocr-button");
const ocrStatus = document.getElementById("ocr-status");
const ingredientText = document.getElementById("ingredient-text");
const checkButton = document.getElementById("check-button");
const result = document.getElementById("result");

let previewUrl = "";
let cropper = null;
let ocrToken = 0;

imageInput.addEventListener("change", onImageSelected);
cropOcrButton.addEventListener("click", onCropAndRecognize);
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

  if (cropper) {
    cropper.destroy();
    cropper = null;
  }

  if (previewUrl) {
    URL.revokeObjectURL(previewUrl);
  }
  previewUrl = URL.createObjectURL(file);
  preview.src = previewUrl;
  cropArea.hidden = false;
  ocrStatus.textContent = "成分の部分に合わせて枠を調整してください。";

  cropper = new Cropper(preview, {
    viewMode: 1,
    autoCropArea: 0.8,
    responsive: true,
    background: false,
  });
}

async function onCropAndRecognize() {
  if (!cropper) {
    return;
  }

  const token = ++ocrToken;
  ocrStatus.textContent = "画像を最適化して読み取り中...";
  cropOcrButton.disabled = true;

  try {
    const croppedCanvas = cropper.getCroppedCanvas({
      maxWidth: MAX_OCR_DIMENSION,
      maxHeight: MAX_OCR_DIMENSION,
      fillColor: "#ffffff",
    });

    if (!croppedCanvas) {
      throw new Error("画像の切り抜きに失敗しました。");
    }

    const dataUrl = croppedCanvas.toDataURL("image/jpeg", JPEG_QUALITY);
    const commaIndex = dataUrl.indexOf(",");
    const base64 = dataUrl.slice(commaIndex + 1);
    const mimeType = "image/jpeg";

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
        "文字を読み取れませんでした。枠を調整し直すか、直接入力してください。";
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
  } finally {
    cropOcrButton.disabled = false;
  }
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