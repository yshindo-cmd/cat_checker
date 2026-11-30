// 照合するNG成分。要素を追加するだけで確認対象を増やせます。
// 照合は部分一致です。短い語は、より長い成分名の一部としてヒットすることがあります。
const NG_INGREDIENTS = [
  "キシリトール",
  "プロピレングリコール",
  "タマネギ",
  "ブドウ",
  "チョコレート",
];

const SCALE_FACTOR = 1.8;       // 切り抜き後の拡大率（文字の潰れ軽減用）
const MAX_OUTPUT_WIDTH = 1600;  // 大きくなりすぎないよう横幅上限を設定
const CONTRAST_FACTOR = 1.25;   // 「白黒くっきり」のコントラスト強調の強さ
const BINARIZE_THRESHOLD = 50; // 「白黒くっきり」の二値化しきい値（0〜255）

const imageInput = document.getElementById("image-input");
const cropArea = document.getElementById("crop-area");
const preview = document.getElementById("preview");
const confirmCropButton = document.getElementById("confirm-crop-button");
const candidateArea = document.getElementById("candidate-area");
const bwCanvas = document.getElementById("gray-canvas");
const originalCanvas = document.getElementById("original-canvas");
const recognizeButton = document.getElementById("recognize-button");
const ocrStatus = document.getElementById("ocr-status");
const ingredientText = document.getElementById("ingredient-text");
const checkButton = document.getElementById("check-button");
const result = document.getElementById("result");

let previewUrl = "";
let cropper = null;
let ocrToken = 0;

imageInput.addEventListener("change", onImageSelected);
confirmCropButton.addEventListener("click", onConfirmCrop);
recognizeButton.addEventListener("click", onRecognizeSelected);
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
  candidateArea.hidden = true;
  ocrStatus.textContent = "成分の部分に合わせて枠を調整してください。";

  cropper = new Cropper(preview, {
    viewMode: 1,
    autoCropArea: 0.8,
    responsive: true,
    background: false,
  });
}

function getTargetDimensions(sourceCanvas) {
  const targetWidth = Math.min(
    MAX_OUTPUT_WIDTH,
    Math.max(1, Math.round(sourceCanvas.width * SCALE_FACTOR))
  );
  const ratio = targetWidth / sourceCanvas.width;
  const targetHeight = Math.max(1, Math.round(sourceCanvas.height * ratio));
  return { targetWidth, targetHeight };
}

function drawOriginalCandidate(sourceCanvas, targetCanvas) {
  const { targetWidth, targetHeight } = getTargetDimensions(sourceCanvas);
  targetCanvas.width = targetWidth;
  targetCanvas.height = targetHeight;

  const ctx = targetCanvas.getContext("2d");
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = "high";
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, targetWidth, targetHeight);
  ctx.drawImage(sourceCanvas, 0, 0, targetWidth, targetHeight);
}

function drawBwCandidate(sourceCanvas, targetCanvas) {
  const { targetWidth, targetHeight } = getTargetDimensions(sourceCanvas);
  targetCanvas.width = targetWidth;
  targetCanvas.height = targetHeight;

  const ctx = targetCanvas.getContext("2d", { willReadFrequently: true });
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = "high";
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, targetWidth, targetHeight);
  ctx.drawImage(sourceCanvas, 0, 0, targetWidth, targetHeight);

  const imageData = ctx.getImageData(0, 0, targetWidth, targetHeight);
  const pixels = imageData.data;

  for (let i = 0; i < pixels.length; i += 4) {
    const gray =
      0.299 * pixels[i] + 0.587 * pixels[i + 1] + 0.114 * pixels[i + 2];

    let adjusted = (gray - 128) * CONTRAST_FACTOR + 128;
    adjusted = Math.max(0, Math.min(255, adjusted));

    const finalValue = adjusted >= BINARIZE_THRESHOLD ? 255 : 0;

    pixels[i] = finalValue;
    pixels[i + 1] = finalValue;
    pixels[i + 2] = finalValue;
  }

  ctx.putImageData(imageData, 0, 0);
}

function onConfirmCrop() {
  if (!cropper) {
    return;
  }

  const rawCropped = cropper.getCroppedCanvas({
    fillColor: "#ffffff",
  });

  if (!rawCropped) {
    ocrStatus.textContent =
      "画像の切り抜きに失敗しました。もう一度枠を調整してください。";
    return;
  }

  drawBwCandidate(rawCropped, bwCanvas);
  drawOriginalCandidate(rawCropped, originalCanvas);
  candidateArea.hidden = false;
  ocrStatus.textContent =
    "上下の画像を比べて、読みやすい方を選んで「選んだ画像で読み取る」を押してください。";
}

function getSelectedCandidateCanvas() {
  const selected = document.querySelector('input[name="ocr-candidate"]:checked');
  if (selected && selected.value === "original") {
    return originalCanvas;
  }
  return bwCanvas;
}

async function onRecognizeSelected() {
  const targetCanvas = getSelectedCandidateCanvas();
  if (!targetCanvas || targetCanvas.width === 0 || targetCanvas.height === 0) {
    ocrStatus.textContent = "先に画像の切り抜きを確定してください。";
    return;
  }

  const token = ++ocrToken;
  ocrStatus.textContent =
    "文字を読み取り中...（初回は日本語データの読み込みに少し時間がかかります）";
  recognizeButton.disabled = true;
  confirmCropButton.disabled = true;

  try {
    const recognition = await Tesseract.recognize(targetCanvas, "jpn", {
      logger: (info) => {
        if (token !== ocrToken) {
          return;
        }
        if (
          info &&
          info.status === "recognizing text" &&
          typeof info.progress === "number"
        ) {
          const percent = Math.round(info.progress * 100);
          ocrStatus.textContent = `文字を読み取り中...（${percent}%）`;
        }
      },
    });

    if (token !== ocrToken) {
      return;
    }

    const text = (
      recognition && recognition.data && recognition.data.text
        ? recognition.data.text
        : ""
    ).trim();

    if (!text) {
      ocrStatus.textContent =
        "文字を読み取れませんでした。もう一方の画像を選ぶか、枠を調整し直すか、直接入力してください。";
      return;
    }

    ingredientText.value = text;
    ocrStatus.textContent =
      "読み取りが完了しました。内容を確認・修正してから「確認する」を押してください。";
  } catch (error) {
    if (token !== ocrToken) {
      return;
    }
    const detail = error && error.message ? `（${error.message}）` : "";
    ocrStatus.textContent = `読み取りに失敗しました${detail}。テキストボックスに直接入力または貼り付けしてください。`;
  } finally {
    recognizeButton.disabled = false;
    confirmCropButton.disabled = false;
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
