const BOT_TOKEN = process.env.BOT_TOKEN;
const ADMIN_ID = process.env.ADMIN_ID;
const CHANNEL_ID = process.env.CHANNEL_ID || "@TatiliFars";
const BACKUP_CHANNEL_ID = process.env.BACKUP_CHANNEL_ID || "";
const LOGO_URL =
  process.env.LOGO_URL ||
  "https://raw.githubusercontent.com/parsapejman11-creator/tatilifars-bot-/main/1796460018947.png";

const TELEGRAM_API = `https://api.telegram.org/bot${BOT_TOKEN}`;
const SIGNATURE = "🌐 تعطیلی مدارس شیراز و فارس\n🆔 @TatiliFars";

const AVAILABLE_MODELS = {
  lite: { id: "gemini-3.5-flash-lite", label: "⚡ جمینای 3.5 Flash-Lite (سریع)" },
  flash: { id: "gemini-3.5-flash", label: "🧠 جمینای 3.5 Flash (قوی‌تر)" },
};

const POSTER_CATEGORIES = {
  fori: "🚨 خبر فوری",
  etela: "📢 اطلاعیه",
  hava: "🌤 هواشناسی فارس",
  aqi: "🌫 آلودگی هوا",
  takzib: "🛡 تکذیب شایعه",
  none: "",
};

let activeModelKey = "lite";
let aiChatMode = false;

const CHANNEL_URL = CHANNEL_ID.startsWith("@")
  ? `https://t.me/${CHANNEL_ID.slice(1)}`
  : "https://t.me/TatiliFars";

const CHANNEL_BUTTON = {
  inline_keyboard: [[{ text: "📢 عضویت در تعطیلی فارس", url: CHANNEL_URL }]],
};

const FARS_CITIES = [
  { name: "شیراز", lat: 29.5918, lon: 52.5837 },
  { name: "سپیدان", lat: 30.2606, lon: 51.9839 },
  { name: "مرودشت", lat: 29.8742, lon: 52.8025 },
  { name: "فسا", lat: 28.9383, lon: 53.6482 },
  { name: "جهرم", lat: 28.5, lon: 53.5605 },
  { name: "کازرون", lat: 29.6195, lon: 51.6541 },
  { name: "آباده", lat: 31.1608, lon: 52.6506 },
  { name: "داراب", lat: 28.7519, lon: 54.5444 },
  { name: "لار", lat: 27.6835, lon: 54.3414 },
];

const TEMPLATES = {
  1: "📌 اطلاع‌رسانی مهم\n\nتا این لحظه هیچ اطلاعیه رسمی مبنی بر تعطیلی یا غیرحضوری شدن مدارس استان فارس از سوی استانداری و آموزش و پرورش صادر نشده است.\n\nدر صورت اعلام هرگونه تصمیم جدید، بلافاصله در همین کانال اطلاع‌رسانی خواهد شد.",
  2: "🛡 تکذیب شایعه\n\nاخبار و تصاویر منتشرشده در فضای مجازی مبنی بر تعطیلی مدارس استان فارس صحت ندارد و جعلی است.\n\nلطفاً اخبار تعطیلی را فقط از منابع رسمی و کانال تعطیلی مدارس شیراز و فارس دنبال کنید.",
  3: "✅ اطلاعیه رسمی\n\nطبق اعلام مراجع رسمی، فردا تمامی مدارس استان فارس در همه دوره‌های تحصیلی به صورت حضوری و طبق روال عادی دایر خواهد بود.",
  4: "⏳ در حال پیگیری...\n\nجلسه بررسی وضعیت مدارس استان فارس در حال برگزاری است و به‌محض اعلام نتیجه قطعی از سوی استانداری و آموزش و پرورش، جزئیات کامل شهرها و مقاطع همینجا منتشر می‌شود.",
};

const bannedUsers = new Set(
  (process.env.BANNED_IDS || "")
    .split(",")
    .map((id) => id.trim())
    .filter(Boolean)
);

const recentNewsHashes = [];
const customButtonsMap = new Map();
const publishedChannelMsgMap = new Map();
const scheduledQueue = [];

const stats = {
  startedAt: new Date(),
  published: 0,
  aiRewrites: 0,
  ocrCount: 0,
  voiceCount: 0,
  reportsCount: 0,
  postersCount: 0,
  imagesGenerated: 0,
};

function getActiveModelId() {
  return AVAILABLE_MODELS[activeModelKey]?.id || "gemini-3.5-flash-lite";
}

function getGeminiKeysWithNames() {
  const list = [];
  for (const [envName, envVal] of Object.entries(process.env)) {
    if (envVal && /^GEMINI_API_KEY(_\d+)?$/i.test(envName)) {
      envVal
        .split(",")
        .map((k) => k.trim())
        .filter(Boolean)
        .forEach((k, idx) => {
          if (!list.some((item) => item.key === k)) {
            list.push({
              name: idx === 0 ? envName : `${envName}[${idx + 1}]`,
              key: k,
            });
          }
        });
    }
  }
  return list;
}

function getGeminiKeys() {
  return getGeminiKeysWithNames().map((item) => item.key);
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function tg(method, body) {
  try {
    const res = await fetch(`${TELEGRAM_API}/${method}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    const text = await res.text();
    try {
      return JSON.parse(text);
    } catch {
      return { ok: false, description: `پاسخ نامعتبر تلگرام (${res.status})` };
    }
  } catch (err) {
    return { ok: false, description: err.message };
  }
}

async function safeEditText(chatId, messageId, text, extra = {}) {
  if (!messageId) return tg("sendMessage", { chat_id: chatId, text, ...extra });
  const res = await tg("editMessageText", { chat_id: chatId, message_id: messageId, text, ...extra });
  if (!res.ok && String(res.description || "").includes("message is not modified")) {
    return { ok: true };
  }
  return res;
}

async function safeEditCaption(chatId, messageId, caption, extra = {}) {
  if (!messageId) return { ok: false, description: "message_id نامعتبر" };
  const res = await tg("editMessageCaption", { chat_id: chatId, message_id: messageId, caption, ...extra });
  if (!res.ok && String(res.description || "").includes("message is not modified")) {
    return { ok: true };
  }
  return res;
}

function escapeHtml(str) {
  return (str || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function normalizeForDuplicate(text) {
  return (text || "")
    .replaceAll(SIGNATURE, "")
    .replace(/[^\u0600-\u06FFa-zA-Z0-9]/g, "")
    .slice(0, 120);
}

function isDuplicateNews(text) {
  const norm = normalizeForDuplicate(text);
  if (norm.length < 25) return false;
  return recentNewsHashes.some(
    (h) => h === norm || h.includes(norm.slice(0, 45)) || norm.includes(h.slice(0, 45))
  );
}

function rememberNews(text) {
  const norm = normalizeForDuplicate(text);
  if (norm.length < 25) return;
  recentNewsHashes.push(norm);
  if (recentNewsHashes.length > 35) recentNewsHashes.shift();
}

function cleanText(rawText, entities = []) {
  if (!rawText) return "";

  let text = rawText;

  const toRemove = [...entities]
    .filter((e) => ["mention", "url", "text_link"].includes(e.type))
    .sort((a, b) => b.offset - a.offset);

  let lastStart = Infinity;
  for (const e of toRemove) {
    const start = Math.max(0, e.offset);
    const end = Math.min(text.length, e.offset + e.length);
    if (end <= lastStart && start < end) {
      text = text.slice(0, start) + text.slice(end);
      lastStart = start;
    }
  }

  text = text
    .replace(/@[a-zA-Z0-9_]{3,}/g, "")
    .replace(/https?:\/\/\S+/gi, "")
    .replace(/(?:t\.me|telegram\.me|eitaa\.com|rubika\.ir|ble\.ir)\/\S+/gi, "");

  const lines = text
    .split("\n")
    .map((line) => line.replace(/[ \t]{2,}/g, " ").trimEnd())
    .filter((line) => {
      const trimmed = line.trim();
      if (!trimmed) return true;

      const alnumOnly = trimmed.replace(/[^\u0600-\u06FFa-zA-Z0-9\s]/g, "").trim();
      if (!alnumOnly) return false;

      const junkPattern =
        /^(?:عضویت|لینک کانال|لینک عضویت|کانال|منبع|همراه ما باشید|اینجا کلیک کنید|بیشتر بخوانید|آیدی کانال)$/;
      if (junkPattern.test(alnumOnly)) return false;

      return true;
    });

  return lines
    .join("\n")
    .replace(/[『』【】]/g, "")
    .replace(/\*\*/g, "")
    .replace(/^#{1,6}\s+/gm, "")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

function stripSignature(text) {
  if (!text) return "";
  return text.replaceAll(SIGNATURE, "").trim();
}

function formatWithSignature(text, maxTotal = 4096) {
  const cleaned = (text || "").trim();
  if (!cleaned) return SIGNATURE;

  const full = `${cleaned}\n\n${SIGNATURE}`;
  if (full.length <= maxTotal) return full;

  const allowedLen = Math.max(0, maxTotal - SIGNATURE.length - 5);
  return `${cleaned.slice(0, allowedLen).trim()}...\n\n${SIGNATURE}`;
}

function formatExpandableHtml(title, bodyLines) {
  const safeTitle = escapeHtml(title);
  const safeBody = escapeHtml(bodyLines.join("\n"));
  return `<b>${safeTitle}</b>\n\n<blockquote expandable>${safeBody}</blockquote>\n\n${escapeHtml(SIGNATURE)}`;
}

function buildKeyboard({ withBtn = true, isRewritten = false, isPhoto = false, menu = "main", theme = "glass" } = {}) {
  const b = withBtn ? 1 : 0;
  const r = isRewritten ? 1 : 0;
  const p = isPhoto ? 1 : 0;

  if (menu === "ai") {
    const rows = [
      [
        { text: isRewritten ? "🔄 بازنویسی مجدد" : "✨ بازنویسی AI", callback_data: `ai:${b}:${p}` },
        { text: "✂️ خلاصه‌سازی ۳ خطی", callback_data: `sum:${b}:${p}` },
      ],
      [{ text: "🎯 تفکیک مقاطع تحصیلی", callback_data: `split:${b}:${p}` }],
    ];
    if (isPhoto) {
      rows.push([{ text: "📸 خواندن متن اصلی عکس (OCR)", callback_data: `ocr:${b}:${r}` }]);
    }
    rows.push([{ text: "🔙 بازگشت به منوی اصلی", callback_data: `menu:main:${b}:${r}:${p}` }]);
    return { inline_keyboard: rows };
  }

  if (menu === "poster") {
    const rows = [
      [
        { text: "🖤 تم مشکی", callback_data: `ptheme:dark:${b}:${r}:${p}` },
        { text: "🧊 تم شیشه‌ای", callback_data: `ptheme:glass:${b}:${r}:${p}` },
      ],
      [{ text: "🚨 تم فوری قرمز-سرمه‌ای", callback_data: `ptheme:urgent:${b}:${r}:${p}` }],
    ];
    if (isPhoto) {
      rows.push([{ text: "🎨 بازسازی پوستر از عکس با لوگوی ما", callback_data: "reposter:glass:etela" }]);
    }
    rows.push([{ text: "🔙 بازگشت به منوی اصلی", callback_data: `menu:main:${b}:${r}:${p}` }]);
    return { inline_keyboard: rows };
  }

  if (menu === "pcat") {
    return {
      inline_keyboard: [
        [
          { text: "🚨 خبر فوری", callback_data: `pgen:${theme}:fori` },
          { text: "📢 اطلاعیه", callback_data: `pgen:${theme}:etela` },
        ],
        [
          { text: "🌤 هواشناسی", callback_data: `pgen:${theme}:hava` },
          { text: "🌫 آلودگی هوا", callback_data: `pgen:${theme}:aqi` },
        ],
        [
          { text: "🛡 تکذیب شایعه", callback_data: `pgen:${theme}:takzib` },
          { text: "⚪ بدون تیتر (ساده)", callback_data: `pgen:${theme}:none` },
        ],
        [{ text: "🔙 بازگشت به انتخاب تم", callback_data: `menu:poster:${b}:${r}:${p}` }],
      ],
    };
  }

  return {
    inline_keyboard: [
      [
        { text: "✅ ارسال به کانال", callback_data: `ask:pub0:${b}:${r}:${p}` },
        { text: "📌 ارسال و سنجاق", callback_data: `ask:pubpin:${b}:${r}:${p}` },
      ],
      [
        { text: "🔕 ارسال بی‌صدا", callback_data: `ask:pub1:${b}:${r}:${p}` },
        { text: "📢 هر دو کانال", callback_data: `ask:pubboth:${b}:${r}:${p}` },
      ],
      [
        { text: "✨ ابزارهای AI", callback_data: `menu:ai:${b}:${r}:${p}` },
        { text: "🖼️ پوسترساز", callback_data: `menu:poster:${b}:${r}:${p}` },
      ],
      [
        { text: withBtn ? "🔗 دکمه عضویت: روشن" : "🔗 دکمه عضویت: خاموش", callback_data: `tog:${withBtn ? 0 : 1}:${r}:${p}` },
        { text: "❌ لغو", callback_data: "cancel" },
      ],
    ],
  };
}

function buildConfirmKeyboard(action, b, r, p) {
  const labels = {
    pub0: "✅ بله، در کانال منتشر کن",
    pub1: "🔕 بله، بی‌صدا منتشر کن",
    pubpin: "📌 بله، منتشر و سنجاق کن",
    pubboth: "📢 بله، در هر دو کانال بفرست",
  };
  return {
    inline_keyboard: [
      [{ text: labels[action] || "✅ بله، منتشر کن", callback_data: `do:${action}:${b}` }],
      [{ text: "🔙 نه، دستم خورد (انصراف)", callback_data: `menu:main:${b}:${r}:${p}` }],
    ],
  };
}

function getPublishReplyMarkup(messageId, withBtn) {
  const custom = customButtonsMap.get(messageId);
  if (custom) {
    return { inline_keyboard: [[{ text: custom.text, url: custom.url }]] };
  }
  return withBtn ? CHANNEL_BUTTON : undefined;
}

async function processScheduledQueue() {
  const now = Date.now();
  for (let i = scheduledQueue.length - 1; i >= 0; i--) {
    const job = scheduledQueue[i];
    if (job.runAt <= now) {
      scheduledQueue.splice(i, 1);
      const copyBody = {
        chat_id: CHANNEL_ID,
        from_chat_id: job.fromChatId,
        message_id: job.messageId,
      };
      const rm = getPublishReplyMarkup(job.messageId, job.withBtn);
      if (rm) copyBody.reply_markup = rm;

      const res = await tg("copyMessage", copyBody);
      if (res.ok) {
        stats.published += 1;
        if (res.result?.message_id) {
          publishedChannelMsgMap.set(job.messageId, {
            channelMsgId: res.result.message_id,
            isCaption: Boolean(job.isCaption),
            replyMarkup: rm,
          });
        }
        if (job.rawText) rememberNews(job.rawText);
        await tg("sendMessage", {
          chat_id: ADMIN_ID,
          text: "⏰ پست زمان‌بندی‌شده با موفقیت در کانال منتشر شد.",
        });
      } else {
        await tg("sendMessage", {
          chat_id: ADMIN_ID,
          text: `⚠️ خطا در انتشار پست زمان‌بندی‌شده: ${res.description || "نامشخص"}`,
        });
      }
    }
  }
}

function extractGeminiText(data) {
  const partsArr = data?.candidates?.[0]?.content?.parts || [];
  return partsArr
    .filter((p) => !p.thought && typeof p.text === "string")
    .map((p) => p.text)
    .join("\n")
    .trim();
}

async function callGemini(parts, temperature = 0.3, modelOverride = null) {
  const keys = getGeminiKeys();
  if (keys.length === 0) {
    throw new Error("هیچ کلید GEMINI_API_KEY در نتلیفای پیدا نشد!");
  }

  const modelId = modelOverride || getActiveModelId();
  let lastError = "پاسخ خالی از سرور جمینای دریافت شد.";

  for (let round = 0; round < 2; round++) {
    let shouldRetryRound = false;
    for (let i = 0; i < keys.length; i++) {
      const apiKey = keys[i];
      const url = `https://generativelanguage.googleapis.com/v1beta/models/${modelId}:generateContent?key=${apiKey}`;

      try {
        const res = await fetch(url, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            contents: [{ parts }],
            generationConfig: { temperature },
          }),
        });

        const data = await res.json();
        const output = extractGeminiText(data);

        if (output) return output;

        const finishReason = data?.candidates?.[0]?.finishReason;
        if (finishReason && finishReason !== "STOP") {
          lastError = `پاسخ توسط جمینای متوقف شد (${finishReason})`;
        } else {
          lastError = data?.error?.message || `خطا با کلید شماره ${i + 1}`;
        }

        if (res.status === 429 || res.status >= 500) {
          shouldRetryRound = true;
        }
      } catch (err) {
        lastError = err.message;
        shouldRetryRound = true;
      }
    }

    if (round === 0 && shouldRetryRound) {
      await sleep(1200);
    } else {
      break;
    }
  }

  throw new Error(lastError);
}

async function downloadTelegramPhotoBase64(photos) {
  const bestPhoto = photos[photos.length - 1];
  const fileInfo = await tg("getFile", { file_id: bestPhoto.file_id });
  if (!fileInfo.ok || !fileInfo.result?.file_path) throw new Error("دریافت فایل عکس ناموفق بود.");

  const filePath = fileInfo.result.file_path;
  const imgRes = await fetch(`https://api.telegram.org/file/bot${BOT_TOKEN}/${filePath}`);
  if (!imgRes.ok) throw new Error("دانلود عکس ناموفق بود.");

  const base64Image = Buffer.from(await imgRes.arrayBuffer()).toString("base64");
  const mimeType = filePath.toLowerCase().endsWith(".png") ? "image/png" : "image/jpeg";
  return { base64Image, mimeType };
}

async function generateImageWithGemini(promptText) {
  const keys = getGeminiKeys();
  if (keys.length === 0) throw new Error("کلید GEMINI_API_KEY یافت نشد.");

  let lastError = "مدل تولید عکس روی کلید رایگان API در دسترس نیست.";
  for (const apiKey of keys) {
    const url = `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash-image:generateContent?key=${apiKey}`;
    try {
      const res = await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          contents: [{ parts: [{ text: promptText }] }],
          generationConfig: { responseModalities: ["IMAGE", "TEXT"] },
        }),
      });
      const data = await res.json();
      const parts = data?.candidates?.[0]?.content?.parts || [];
      const imgPart = parts.find((p) => p.inlineData?.data);
      if (imgPart) {
        return {
          base64: imgPart.inlineData.data,
          mimeType: imgPart.inlineData.mimeType || "image/png",
        };
      }
      lastError = data?.error?.message || lastError;
    } catch (err) {
      lastError = err.message;
    }
  }
  throw new Error(lastError);
}

async function sendBase64Photo(chatId, base64Data, mimeType, caption) {
  const ext = mimeType.includes("jpeg") ? "jpg" : "png";
  const buffer = Buffer.from(base64Data, "base64");
  const form = new FormData();
  form.append("chat_id", String(chatId));
  if (caption) form.append("caption", caption);
  form.append("photo", new Blob([buffer], { type: mimeType }), `image.${ext}`);

  const res = await fetch(`${TELEGRAM_API}/sendPhoto`, {
    method: "POST",
    body: form,
  });
  return res.json();
}

function renderPosterHtml(theme, rawText, catKey = "etela") {
  const text = (rawText || "").trim();
  const len = text.length;
  const lineCount = text.split("\n").length;
  const effectiveLen = Math.max(len, lineCount * 48);

  let fontSize = 42;
  let lineHeight = 1.85;
  if (effectiveLen > 750) {
    fontSize = 23;
    lineHeight = 1.55;
  } else if (effectiveLen > 550) {
    fontSize = 26;
    lineHeight = 1.62;
  } else if (effectiveLen > 380) {
    fontSize = 30;
    lineHeight = 1.7;
  } else if (effectiveLen > 220) {
    fontSize = 35;
    lineHeight = 1.78;
  }

  const safeText = escapeHtml(text).replace(/\n/g, "<br>");
  const badgeLabel = POSTER_CATEGORIES[catKey] ?? "";

  const themes = {
    dark: {
      bg: "linear-gradient(135deg, #0f172a 0%, #090d16 100%)",
      card: "#131c31",
      border: "1.5px solid rgba(148, 163, 184, 0.25)",
      badgeBg: "#38bdf8",
      badgeColor: "#0f172a",
      textColor: "#f8fafc",
      footerColor: "#94a3b8",
    },
    glass: {
      bg: "linear-gradient(135deg, #0f172a 0%, #1d4ed8 50%, #0284c7 100%)",
      card: "rgba(255, 255, 255, 0.16)",
      border: "2px solid rgba(255, 255, 255, 0.35)",
      badgeBg: "rgba(255, 255, 255, 0.24)",
      badgeColor: "#ffffff",
      textColor: "#ffffff",
      footerColor: "rgba(255, 255, 255, 0.9)",
    },
    urgent: {
      bg: "linear-gradient(135deg, #450a0a 0%, #991b1b 50%, #0f172a 100%)",
      card: "rgba(15, 23, 42, 0.86)",
      border: "2px solid rgba(248, 113, 113, 0.65)",
      badgeBg: "#ef4444",
      badgeColor: "#ffffff",
      textColor: "#ffffff",
      footerColor: "#fca5a5",
    },
  };

  const t = themes[theme] || themes.dark;

  return `<!DOCTYPE html>
<html lang="fa" dir="rtl">
<head>
<meta charset="UTF-8" />
<link href="https://fonts.googleapis.com/css2?family=Vazirmatn:wght@400;700;900&display=swap" rel="stylesheet">
<style>
  * { box-sizing: border-box; margin: 0; padding: 0; }
  body {
    width: 1080px; height: 1080px;
    font-family: 'Vazirmatn', sans-serif;
    background: ${t.bg};
    display: flex; align-items: center; justify-content: center;
    padding: 56px; overflow: hidden;
  }
  .card {
    width: 100%; height: 100%;
    background: ${t.card}; border: ${t.border};
    border-radius: 42px; padding: 52px 58px;
    display: flex; flex-direction: column; justify-content: space-between;
    box-shadow: 0 24px 64px rgba(0,0,0,0.4);
  }
  .badge {
    align-self: flex-start; background: ${t.badgeBg}; color: ${t.badgeColor};
    font-weight: 900; font-size: 28px; padding: 12px 30px;
    border-radius: 999px; margin-bottom: 24px; flex-shrink: 0;
  }
  .content {
    color: ${t.textColor};
    font-size: ${fontSize}px;
    line-height: ${lineHeight};
    font-weight: 700;
    flex: 1;
    display: flex;
    align-items: center;
    overflow: hidden;
    word-break: break-word;
  }
  .footer {
    margin-top: 30px; padding-top: 24px; flex-shrink: 0;
    border-top: 1px solid rgba(255,255,255,0.2);
    display: flex; justify-content: space-between; align-items: center;
    color: ${t.footerColor}; font-size: 27px; font-weight: 700;
  }
  .brand { display: flex; align-items: center; gap: 16px; }
  .logo {
    width: 58px; height: 58px; border-radius: 16px;
    object-fit: cover; box-shadow: 0 4px 16px rgba(0,0,0,0.35);
  }
</style>
</head>
<body>
  <div class="card">
    ${badgeLabel ? `<div class="badge">${escapeHtml(badgeLabel)}</div>` : ""}
    <div class="content"><div>${safeText}</div></div>
    <div class="footer">
      <span class="brand">
        <img class="logo" src="${escapeHtml(LOGO_URL)}" onerror="this.style.display='none'" />
        <span>تعطیلی مدارس شیراز و فارس</span>
      </span>
      <span dir="ltr">@TatiliFars</span>
    </div>
  </div>
</body>
</html>`;
}

async function sendGeneratedPoster(chatId, baseUrl, theme, cat, bodyText) {
  if (!baseUrl) {
    await tg("sendMessage", { chat_id: chatId, text: "⚠️ آدرس سرور برای ساخت پوستر در دسترس نیست." });
    return;
  }

  const posterSlice = bodyText.slice(0, 750);
  const encoded = Buffer.from(posterSlice, "utf8").toString("base64url");
  const posterPageUrl = `${baseUrl}?poster=1&theme=${encodeURIComponent(theme)}&cat=${encodeURIComponent(cat)}&t=${encoded}`;
  const screenshotUrl = `https://image.thum.io/get/width/1080/crop/1080/wait/4/noanimate/${posterPageUrl}`;

  stats.postersCount += 1;
  const photoRes = await tg("sendPhoto", {
    chat_id: chatId,
    photo: screenshotUrl,
    caption: formatWithSignature(bodyText, 1020),
    reply_markup: buildKeyboard({ withBtn: true, isPhoto: false }),
  });

  if (!photoRes.ok) {
    await tg("sendMessage", {
      chat_id: chatId,
      text: "🖼️ پوستر آماده است؛ برای مشاهده با کیفیت اصلی بزن:",
      reply_markup: { inline_keyboard: [[{ text: "🎨 باز کردن پوستر", url: posterPageUrl }]] },
    });
  }
}

async function checkSystemStatus() {
  const keyItems = getGeminiKeysWithNames();
  if (keyItems.length === 0) return "⚠️ هیچ کلید GEMINI_API_KEY ثبت نشده است.";

  const modelId = getActiveModelId();
  const results = await Promise.all(
    keyItems.map(async (item, idx) => {
      const masked = item.key.length > 10 ? `${item.key.slice(0, 6)}...${item.key.slice(-4)}` : "کلید کوتاه";
      const url = `https://generativelanguage.googleapis.com/v1beta/models/${modelId}:generateContent?key=${item.key}`;
      const start = Date.now();
      try {
        const res = await fetch(url, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            contents: [{ parts: [{ text: "OK" }] }],
            generationConfig: { maxOutputTokens: 16, temperature: 0 },
          }),
        });
        const data = await res.json();
        const ms = Date.now() - start;
        if (extractGeminiText(data)) {
          return `✅ کلید ${idx + 1} (${item.name} | ${masked}): سالم (${ms}ms)`;
        }
        return `⚠️ کلید ${idx + 1} (${item.name}): ${(data?.error?.message || "خطا").slice(0, 60)}`;
      } catch (err) {
        return `❌ کلید ${idx + 1} (${item.name}): ${err.message}`;
      }
    })
  );

  const healthyCount = results.filter((r) => r.startsWith("✅")).length;
  return [
    "🛠 وضعیت سیستم و کلیدهای API",
    `🤖 مدل فعال: ${modelId}`,
    `🔑 کلیدهای سالم: ${healthyCount} از ${keyItems.length}`,
    `⏰ صف زمان‌بندی: ${scheduledQueue.length} پست`,
    `🚫 مسدودشده‌ها: ${bannedUsers.size} نفر`,
    "",
    ...results,
  ].join("\n");
}

async function getTomorrowCalendarReport() {
  const tomorrow = new Date(Date.now() + 24 * 60 * 60 * 1000);
  const persianDate = new Intl.DateTimeFormat("fa-IR-u-ca-persian", {
    weekday: "long", day: "numeric", month: "long", year: "numeric", timeZone: "Asia/Tehran",
  }).format(tomorrow);
  const hijriDate = new Intl.DateTimeFormat("fa-IR-u-ca-islamic", {
    day: "numeric", month: "long", year: "numeric", timeZone: "Asia/Tehran",
  }).format(tomorrow);
  const gregorianDate = new Intl.DateTimeFormat("en-US", {
    day: "numeric", month: "long", year: "numeric", timeZone: "Asia/Tehran",
  }).format(tomorrow);

  const prompt = `برای تاریخ فردا (شمسی: ${persianDate} | قمری: ${hijriDate} | میلادی: ${gregorianDate}) مناسبت‌های رسمی تقویم ایران و وضعیت تعطیلی رسمی تقویم را خیلی کوتاه در ۲ تا ۳ خط بنویس. بدون مارک‌داون (** یا ##) و بدون امضا.`;

  let occasions = "مناسبت‌ها در دسترس نیست.";
  try {
    const out = cleanText(await callGemini([{ text: prompt }], 0.2));
    if (out) occasions = out;
  } catch {}

  return {
    title: "📅 تقویم و مناسبت‌های فردا",
    lines: [
      `🇮🇷 شمسی: ${persianDate}`,
      `🌙 قمری: ${hijriDate}`,
      `🌍 میلادی: ${gregorianDate}`,
      "",
      "📌 مناسبت‌ها و وضعیت تقویم:",
      occasions,
    ],
  };
}

async function rewriteWithGemini(text, isCaption = false) {
  const maxNote = isCaption ? "حداکثر ۶۰۰ کاراکتر باشد." : "کوتاه، خوش‌خوان و بدون حاشیه باشد.";
  const prompt = `تو ادمین حرفه‌ای کانال تلگرامی «تعطیلی مدارس شیراز و فارس» هستی.
متن زیر را با لحن خبری طبیعی، شفاف و جذاب تلگرامی (نه خشک و رباتی) بازنویسی کن:
- یک تیتر کوتاه و گویا با ایموجی مناسب در خط اول بذار.
- تمام جزئیات مهم (نام شهرها، مقاطع، تاریخ و علت) دقیق حفظ بشه و هیچ چیز از خودت اضافه نکن.
- اسم هر کانال یا پیج دیگر رو حذف کن.
- از مارک‌داون (** یا ##) و امضای کانال استفاده نکن. ${maxNote}

متن اصلی:
${text}`;
  return callGemini([{ text: prompt }], 0.4);
}

async function summarizeWithGemini(text) {
  const prompt = `متن زیر را در حداکثر ۳ خط کلیدی، دقیق و خیلی خوانا با ایموجی ▪️ خلاصه کن. بدون مارک‌داون (** یا ##) و بدون امضا:\n\n${text}`;
  return callGemini([{ text: prompt }], 0.25);
}

async function splitLevelsWithGemini(text) {
  const prompt = `متن خبری زیر را به صورت مرتب و خط‌به‌خط بر اساس مقاطع تحصیلی (ابتدایی، متوسطه اول، متوسطه دوم، دانشگاه‌ها) و شهرها با ایموجی ▪️ دسته‌بندی کن. بدون مارک‌داون (** یا ##) و بدون امضا:\n\n${text}`;
  return callGemini([{ text: prompt }], 0.2);
}

async function buildBreakingNews(rawNote) {
  const prompt = `از جمله زیر یک پست «🚨 فوری | ...» رسمی، کوتاه و استاندارد برای کانال «تعطیلی مدارس شیراز و فارس» بساز. چیزی از خودت اضافه نکن. بدون مارک‌داون (** یا ##) و بدون امضا:\n\n${rawNote}`;
  return callGemini([{ text: prompt }], 0.3);
}

async function extractTextFromPhoto(photos) {
  const { base64Image, mimeType } = await downloadTelegramPhotoBase64(photos);
  const prompt = `فقط تیتر اصلی و پیام کلیدی این تصویر را برای انتشار در کانال تلگرامی «تعطیلی مدارس شیراز و فارس» خیلی کوتاه و مستقیم بنویس.
- به هیچ وجه سراغ نوشته‌های ریز، واترمارک‌ها، اسم پیج‌ها یا جزئیات حاشیه‌ای نرو.
- اگر تصویر «نقشه تعطیلی مدارس ایران» است، فقط تیتر و تاریخ نقشه + وضعیت استان فارس را کوتاه و واضح بگو (مثلاً: نقشه تعطیلی مدارس کشور در تاریخ ... | وضعیت فارس: ...).
- بدون مارک‌داون (** یا ##) و بدون امضا.`;
  return callGemini([{ text: prompt }, { inlineData: { mimeType, data: base64Image } }], 0.2);
}

async function voiceToNewsPost(voiceObj) {
  const fileInfo = await tg("getFile", { file_id: voiceObj.file_id });
  if (!fileInfo.ok || !fileInfo.result?.file_path) throw new Error("دریافت فایل ویس ناموفق بود.");

  const audioRes = await fetch(`https://api.telegram.org/file/bot${BOT_TOKEN}/${fileInfo.result.file_path}`);
  if (!audioRes.ok) throw new Error("دانلود ویس ناموفق بود.");

  const base64Audio = Buffer.from(await audioRes.arrayBuffer()).toString("base64");
  const mimeType = voiceObj.mime_type || "audio/ogg";

  const prompt = `به این پیام صوتی فارسی گوش بده و محتوای آن را به یک پست خبری رسمی و کوتاه برای کانال «تعطیلی مدارس شیراز و فارس» تبدیل کن. بدون مارک‌داون (** یا ##) و بدون امضا.`;
  return callGemini([{ text: prompt }, { inlineData: { mimeType, data: base64Audio } }], 0.3);
}

function weatherCodeToFa(code) {
  if (code === 0) return "☀️ صاف";
  if (code === 1 || code === 2) return "🌤 نیمه‌ابری";
  if (code === 3) return "☁️ ابری";
  if (code === 45 || code === 48) return "🌫 مه‌آلود";
  if ([51, 53, 55, 56, 57].includes(code)) return "🌦 نم‌نم باران";
  if ([61, 63, 65, 66, 67, 80, 81, 82].includes(code)) return "🌧 بارانی";
  if ([71, 73, 75, 77, 85, 86].includes(code)) return "❄️ برفی";
  if ([95, 96, 99].includes(code)) return "⛈ رعدوبرق و بارش";
  return "🌤 متغیر";
}

function fmtTemp(n) {
  const val = Math.round(n);
  return val < 0 ? `\u200E-${Math.abs(val)}°` : `${val}°`;
}

function aqiToFa(aqi) {
  if (aqi <= 50) return "🟢 پاک";
  if (aqi <= 100) return "🟡 قابل قبول";
  if (aqi <= 150) return "🟠 ناسالم برای گروه‌های حساس";
  if (aqi <= 200) return "🔴 ناسالم برای همه";
  if (aqi <= 300) return "🟣 بسیار ناسالم";
  return "🟤 خطرناک";
}

async function fetchFarsWeatherRaw() {
  const lats = FARS_CITIES.map((c) => c.lat).join(",");
  const lons = FARS_CITIES.map((c) => c.lon).join(",");
  const url = `https://api.open-meteo.com/v1/forecast?latitude=${lats}&longitude=${lons}&current=temperature_2m,weather_code&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max&timezone=Asia%2FTehran&forecast_days=2`;
  const res = await fetch(url);
  if (!res.ok) throw new Error("سرور هواشناسی پاسخ نداد.");
  const raw = await res.json();
  if (raw?.error) throw new Error(raw.reason || "خطای سرور هواشناسی");
  return Array.isArray(raw) ? raw : [raw];
}

async function fetchFarsAqiRaw() {
  const lats = FARS_CITIES.map((c) => c.lat).join(",");
  const lons = FARS_CITIES.map((c) => c.lon).join(",");
  const url = `https://air-quality-api.open-meteo.com/v1/air-quality?latitude=${lats}&longitude=${lons}&current=us_aqi&timezone=Asia%2FTehran`;
  const res = await fetch(url);
  if (!res.ok) throw new Error("سرور آلودگی هوا پاسخ نداد.");
  const raw = await res.json();
  if (raw?.error) throw new Error(raw.reason || "خطای سرور آلودگی هوا");
  return Array.isArray(raw) ? raw : [raw];
}

async function getFarsWeatherReport() {
  const list = await fetchFarsWeatherRaw();
  const todayFa = new Intl.DateTimeFormat("fa-IR-u-ca-persian", {
    weekday: "long", day: "numeric", month: "long", timeZone: "Asia/Tehran",
  }).format(new Date());

  const lines = [`📅 ${todayFa}`, ""];
  FARS_CITIES.forEach((city, i) => {
    const item = list[i];
    if (!item?.current || !item?.daily) return;
    const status = weatherCodeToFa(item.current.weather_code);
    const now = fmtTemp(item.current.temperature_2m);
    const min = fmtTemp(item.daily.temperature_2m_min[0]);
    const max = fmtTemp(item.daily.temperature_2m_max[0]);
    const maxRain = Math.max(
      item.daily.precipitation_probability_max?.[0] ?? 0,
      item.daily.precipitation_probability_max?.[1] ?? 0
    );
    let line = `▪️ ${city.name}: ${status} | فعلی ${now} (${min} تا ${max})`;
    if (maxRain >= 15) line += ` | 💧 بارش ${maxRain}٪`;
    lines.push(line);
  });
  lines.push("", "📊 دماهای داخل پرانتز حداقل و حداکثر امروز است.");
  return { title: "🌤 وضعیت آب‌وهوای استان فارس", lines };
}

async function getFarsAqiReport() {
  const list = await fetchFarsAqiRaw();
  const todayFa = new Intl.DateTimeFormat("fa-IR-u-ca-persian", {
    weekday: "long", day: "numeric", month: "long", timeZone: "Asia/Tehran",
  }).format(new Date());

  const lines = [`📅 ${todayFa}`, ""];
  FARS_CITIES.forEach((city, i) => {
    const aqi = list[i]?.current?.us_aqi;
    if (typeof aqi !== "number") return;
    lines.push(`▪️ ${city.name}: شاخص ${Math.round(aqi)} (${aqiToFa(aqi)})`);
  });
  lines.push("", "📊 شاخص بر اساس استاندارد جهانی AQI محاسبه شده است.");
  return { title: "🌫 وضعیت کیفیت و آلودگی هوای استان فارس", lines };
}

async function generateTomorrowAnalysis() {
  const [weatherList, aqiList] = await Promise.all([fetchFarsWeatherRaw(), fetchFarsAqiRaw()]);
  const tomorrowFa = new Intl.DateTimeFormat("fa-IR-u-ca-persian", {
    weekday: "long", day: "numeric", month: "long", timeZone: "Asia/Tehran",
  }).format(new Date(Date.now() + 24 * 60 * 60 * 1000));

  const summaryLines = FARS_CITIES.map((city, i) => {
    const w = weatherList[i]?.daily;
    const a = aqiList[i]?.current;
    const minT = w ? Math.round(w.temperature_2m_min[1]) : "?";
    const maxT = w ? Math.round(w.temperature_2m_max[1]) : "?";
    const rain = w ? w.precipitation_probability_max[1] ?? 0 : 0;
    const cond = w ? weatherCodeToFa(w.weather_code[1]) : "";
    const aqi = typeof a?.us_aqi === "number" ? Math.round(a.us_aqi) : "?";
    return `${city.name}: ${cond}، دما ${minT} تا ${maxT}، بارش ${rain}%، شاخص هوا ${aqi}`;
  }).join("\n");

  const prompt = `بر اساس داده‌های زیر برای فردا (${tomorrowFa}) در استان فارس، یک تحلیل کوتاه (۶ خط)، منطقی و حرفه‌ای از احتمال تعطیلی مدارس فردا بنویس و یادآوری کن تصمیم نهایی با استانداری و آموزش و پرورش است. بدون مارک‌داون (** یا ##) و بدون امضا:\n\n${summaryLines}`;
  return callGemini([{ text: prompt }], 0.4);
}

function buildPollPreview(cmdText) {
  const body = cmdText.replace(/^\/poll\s*/i, "").trim();
  let question = "به نظرتون فردا مدارس استان فارس تعطیل می‌شه؟";
  let options = ["✅ بله، تعطیل می‌شه", "❌ نه، حضوریه", "🤔 فقط بعضی شهرها یا مقاطع"];

  if (body) {
    const parts = body.split("|").map((s) => s.trim()).filter(Boolean);
    if (parts.length < 3) {
      return null;
    }
    question = parts[0].slice(0, 300);
    options = parts.slice(1, 11).map((opt) => opt.slice(0, 100));
  }

  return [
    "📊 پیش‌نمایش نظرسنجی:",
    `سوال: ${question}`,
    ...options.map((opt, idx) => `${idx + 1}. ${opt}`),
  ].join("\n");
}

function parsePollPreview(text) {
  const lines = (text || "").split("\n").map((l) => l.trim()).filter(Boolean);
  const qLine = lines.find((l) => l.startsWith("سوال:"));
  const question = qLine ? qLine.replace(/^سوال:\s*/, "").trim().slice(0, 300) : "";
  const options = lines
    .filter((l) => /^\d+\.\s+/.test(l))
    .map((l) => l.replace(/^\d+\.\s+/, "").trim().slice(0, 100))
    .filter(Boolean)
    .slice(0, 10);
  return { question, options };
}

async function handlePublicReport(msg) {
  const userChatId = msg.chat.id;
  const userIdStr = String(msg.from?.id || userChatId);
  const textCmd = (msg.text || "").trim();

  if (bannedUsers.has(userIdStr)) return;

  if (textCmd === "/start") {
    await tg("sendMessage", {
      chat_id: userChatId,
      text:
        "سلام! به ربات رسمی کانال تعطیلی مدارس شیراز و فارس (@TatiliFars) خوش آمدید.\n\n" +
        "می‌توانید عکس، ویدیو یا گزارش وضعیت آب‌وهوا و مدارس شهر خود را همینجا بفرستید تا مستقیم برای ادمین ارسال شود.",
    });
    return;
  }

  stats.reportsCount += 1;
  const senderName = [msg.from?.first_name, msg.from?.last_name].filter(Boolean).join(" ") || "کاربر";
  const senderUser = msg.from?.username ? ` (@${msg.from.username})` : "";
  const header =
    `📩 گزارش مردمی از ${senderName}${senderUser}\n` +
    `🆔 آیدی عددی: ${userIdStr}\n` +
    `💬 برای پاسخ مستقیم به کاربر، روی همین پیام ریپلای کن.`;

  await tg("sendMessage", {
    chat_id: ADMIN_ID,
    text: header,
    reply_markup: { inline_keyboard: [[{ text: "🚫 مسدود کردن فرستنده", callback_data: `ban:${userIdStr}` }]] },
  });

  const rawText = msg.text || msg.caption || "";
  const cleaned = cleanText(rawText, msg.entities || msg.caption_entities || []);

  if (msg.photo) {
    await tg("sendPhoto", {
      chat_id: ADMIN_ID,
      photo: msg.photo[msg.photo.length - 1].file_id,
      caption: formatWithSignature(cleaned, 1020),
      reply_markup: buildKeyboard({ withBtn: true, isPhoto: true }),
    });
  } else if (msg.video) {
    await tg("sendVideo", {
      chat_id: ADMIN_ID,
      video: msg.video.file_id,
      caption: formatWithSignature(cleaned, 1020),
      reply_markup: buildKeyboard({ withBtn: true }),
    });
  } else if (msg.text) {
    await tg("sendMessage", {
      chat_id: ADMIN_ID,
      text: formatWithSignature(cleaned, 4090),
      disable_web_page_preview: true,
      reply_markup: buildKeyboard({ withBtn: true }),
    });
  } else {
    await tg("forwardMessage", { chat_id: ADMIN_ID, from_chat_id: userChatId, message_id: msg.message_id });
  }

  await tg("sendMessage", {
    chat_id: userChatId,
    text: "✅ گزارش شما با موفقیت برای ادمین ارسال شد. ممنون از همراهی شما!",
  });
}

exports.handler = async (event) => {
  if (!BOT_TOKEN || !ADMIN_ID) {
    console.error("Missing BOT_TOKEN or ADMIN_ID environment variable.");
    return { statusCode: 200, body: "Missing configuration" };
  }

  await processScheduledQueue();

  if (event.httpMethod === "GET") {
    const q = event.queryStringParameters || {};
    if (q.poster === "1" && q.t) {
      let decoded = "";
      try {
        decoded = Buffer.from(q.t, "base64url").toString("utf8").trim();
      } catch {
        decoded = "";
      }
      if (!decoded) decoded = "تعطیلی مدارس شیراز و فارس";
      return {
        statusCode: 200,
        headers: { "Content-Type": "text/html; charset=utf-8" },
        body: renderPosterHtml(q.theme || "dark", decoded, q.cat || "etela"),
      };
    }
    return { statusCode: 200, body: "TatiliFars Bot is active." };
  }

  if (event.httpMethod !== "POST" || !event.body) {
    return { statusCode: 200, body: "OK" };
  }

  const host = event.headers?.["x-forwarded-host"] || event.headers?.host || "";
  const baseUrl = host ? `https://${host}/.netlify/functions/bot` : "";

  try {
    const update = JSON.parse(event.body);

    // 1. مدیریت دکمه‌های شیشه‌ای
    if (update.callback_query) {
      const cb = update.callback_query;
      if (String(cb.from.id) !== String(ADMIN_ID)) {
        await tg("answerCallbackQuery", { callback_query_id: cb.id });
        return { statusCode: 200, body: "OK" };
      }

      const data = cb.data || "";
      const chatId = cb.message?.chat?.id;
      const messageId = cb.message?.message_id;

      if (!chatId || !messageId) {
        await tg("answerCallbackQuery", { callback_query_id: cb.id });
        return { statusCode: 200, body: "OK" };
      }

      if (data === "noop") {
        await tg("answerCallbackQuery", { callback_query_id: cb.id });
        return { statusCode: 200, body: "OK" };
      }

      if (data === "cancel") {
        customButtonsMap.delete(messageId);
        await tg("deleteMessage", { chat_id: chatId, message_id: messageId });
        await tg("answerCallbackQuery", { callback_query_id: cb.id, text: "❌ لغو شد" });
        return { statusCode: 200, body: "OK" };
      }

      if (data.startsWith("menu:")) {
        const [, targetMenu, b, r, p] = data.split(":");
        await tg("editMessageReplyMarkup", {
          chat_id: chatId,
          message_id: messageId,
          reply_markup: buildKeyboard({
            withBtn: b === "1",
            isRewritten: r === "1",
            isPhoto: p === "1",
            menu: targetMenu,
          }),
        });
        await tg("answerCallbackQuery", { callback_query_id: cb.id });
        return { statusCode: 200, body: "OK" };
      }

      if (data.startsWith("ptheme:")) {
        const [, theme, b, r, p] = data.split(":");
        await tg("editMessageReplyMarkup", {
          chat_id: chatId,
          message_id: messageId,
          reply_markup: buildKeyboard({
            withBtn: b === "1",
            isRewritten: r === "1",
            isPhoto: p === "1",
            menu: "pcat",
            theme,
          }),
        });
        await tg("answerCallbackQuery", { callback_query_id: cb.id, text: "حالا تیتر بالای پوستر رو انتخاب کن" });
        return { statusCode: 200, body: "OK" };
      }

      if (data.startsWith("ask:")) {
        const [, action, b, r, p] = data.split(":");
        await tg("editMessageReplyMarkup", {
          chat_id: chatId,
          message_id: messageId,
          reply_markup: buildConfirmKeyboard(action, b, r, p),
        });
        await tg("answerCallbackQuery", { callback_query_id: cb.id, text: "مطمئنی؟ تایید رو بزن" });
        return { statusCode: 200, body: "OK" };
      }

      if (data.startsWith("do:")) {
        const [, action, bStr] = data.split(":");
        const withBtn = bStr === "1";
        const rm = getPublishReplyMarkup(messageId, withBtn);
        const isCaption = !cb.message.text && (typeof cb.message.caption === "string" || Boolean(cb.message.photo || cb.message.video || cb.message.animation || cb.message.document));
        const rawContent = cb.message.text || cb.message.caption || "";

        if (action === "pubboth") {
          if (!BACKUP_CHANNEL_ID) {
            await tg("answerCallbackQuery", {
              callback_query_id: cb.id,
              text: "متغیر BACKUP_CHANNEL_ID در نتلیفای تنظیم نشده!",
              show_alert: true,
            });
            return { statusCode: 200, body: "OK" };
          }
          const bodyMain = { chat_id: CHANNEL_ID, from_chat_id: chatId, message_id: messageId };
          const bodyBackup = { chat_id: BACKUP_CHANNEL_ID, from_chat_id: chatId, message_id: messageId };
          if (rm) {
            bodyMain.reply_markup = rm;
            bodyBackup.reply_markup = rm;
          }
          const [res1, res2] = await Promise.all([tg("copyMessage", bodyMain), tg("copyMessage", bodyBackup)]);
          if (res1.ok || res2.ok) {
            stats.published += 1;
            rememberNews(rawContent);
            publishedChannelMsgMap.set(messageId, {
              channelMsgId: res1.ok ? res1.result?.message_id : null,
              backupMsgId: res2.ok ? res2.result?.message_id : null,
              isCaption,
              replyMarkup: rm,
            });
            await tg("editMessageReplyMarkup", {
              chat_id: chatId,
              message_id: messageId,
              reply_markup: { inline_keyboard: [[{ text: "📢 در هر دو کانال منتشر شد (ریپلای = ویرایش)", callback_data: "noop" }]] },
            });
            await tg("answerCallbackQuery", { callback_query_id: cb.id, text: "✅ منتشر شد!" });
          } else {
            await tg("answerCallbackQuery", {
              callback_query_id: cb.id,
              text: `خطا در انتشار: ${res1.description || res2.description || "نامشخص"}`,
              show_alert: true,
            });
          }
          return { statusCode: 200, body: "OK" };
        }

        const silent = action === "pub1";
        const shouldPin = action === "pubpin";
        const copyBody = {
          chat_id: CHANNEL_ID,
          from_chat_id: chatId,
          message_id: messageId,
          disable_notification: silent,
        };
        if (rm) copyBody.reply_markup = rm;

        const res = await tg("copyMessage", copyBody);
        if (res.ok && res.result?.message_id) {
          stats.published += 1;
          publishedChannelMsgMap.set(messageId, {
            channelMsgId: res.result.message_id,
            isCaption,
            replyMarkup: rm,
          });
          rememberNews(rawContent);
          if (shouldPin) {
            await tg("pinChatMessage", { chat_id: CHANNEL_ID, message_id: res.result.message_id });
          }
          const doneLabel = shouldPin
            ? "📌 منتشر و سنجاق شد (ریپلای = ویرایش)"
            : silent
            ? "🔕 بی‌صدا منتشر شد (ریپلای = ویرایش)"
            : "✅ منتشر شد (ریپلای = ویرایش)";
          await tg("editMessageReplyMarkup", {
            chat_id: chatId,
            message_id: messageId,
            reply_markup: { inline_keyboard: [[{ text: doneLabel, callback_data: "noop" }]] },
          });
          await tg("answerCallbackQuery", { callback_query_id: cb.id, text: "✅ با موفقیت منتشر شد!" });
        } else {
          await tg("answerCallbackQuery", {
            callback_query_id: cb.id,
            text: `خطا: ${res.description || "ارسال ناموفق"}`,
            show_alert: true,
          });
        }
        return { statusCode: 200, body: "OK" };
      }

      if (data.startsWith("setmodel:")) {
        const key = data.split(":")[1];
        if (AVAILABLE_MODELS[key]) {
          activeModelKey = key;
          await safeEditText(
            chatId,
            messageId,
            `✅ مدل فعال ربات تغییر کرد به:\n<b>${AVAILABLE_MODELS[key].label}</b>`,
            { parse_mode: "HTML" }
          );
          await tg("answerCallbackQuery", { callback_query_id: cb.id, text: "مدل تغییر کرد!" });
        } else {
          await tg("answerCallbackQuery", { callback_query_id: cb.id, text: "مدل نامعتبر است." });
        }
        return { statusCode: 200, body: "OK" };
      }

      if (data.startsWith("tpl:")) {
        const tplText = TEMPLATES[data.split(":")[1]];
        if (tplText) {
          await tg("sendMessage", {
            chat_id: chatId,
            text: formatWithSignature(tplText, 4090),
            disable_web_page_preview: true,
            reply_markup: buildKeyboard({ withBtn: true }),
          });
          await tg("answerCallbackQuery", { callback_query_id: cb.id, text: "✅ قالب آماده شد" });
        } else {
          await tg("answerCallbackQuery", { callback_query_id: cb.id, text: "قالب پیدا نشد." });
        }
        return { statusCode: 200, body: "OK" };
      }

      if (data.startsWith("ban:")) {
        const targetId = data.split(":")[1];
        bannedUsers.add(targetId);
        await tg("editMessageReplyMarkup", {
          chat_id: chatId,
          message_id: messageId,
          reply_markup: { inline_keyboard: [[{ text: "🔓 رفع مسدودیت کاربر", callback_data: `unban:${targetId}` }]] },
        });
        await tg("answerCallbackQuery", { callback_query_id: cb.id, text: `🚫 کاربر ${targetId} مسدود شد.` });
        return { statusCode: 200, body: "OK" };
      }

      if (data.startsWith("unban:")) {
        const targetId = data.split(":")[1];
        bannedUsers.delete(targetId);
        await tg("editMessageReplyMarkup", {
          chat_id: chatId,
          message_id: messageId,
          reply_markup: { inline_keyboard: [[{ text: "🚫 مسدود کردن فرستنده", callback_data: `ban:${targetId}` }]] },
        });
        await tg("answerCallbackQuery", { callback_query_id: cb.id, text: "✅ مسدودیت برداشته شد." });
        return { statusCode: 200, body: "OK" };
      }

      if (data.startsWith("reposter:")) {
        const [, theme = "glass", cat = "etela"] = data.split(":");
        if (!cb.message.photo?.length) {
          await tg("answerCallbackQuery", { callback_query_id: cb.id, text: "عکسی پیدا نشد!", show_alert: true });
          return { statusCode: 200, body: "OK" };
        }
        await tg("answerCallbackQuery", { callback_query_id: cb.id, text: "🎨 در حال بازسازی پوستر..." });
        try {
          const extracted = cleanText(await extractTextFromPhoto(cb.message.photo));
          if (!extracted) throw new Error("متنی از عکس استخراج نشد.");
          await sendGeneratedPoster(chatId, baseUrl, theme, cat, extracted);
        } catch (err) {
          await tg("sendMessage", { chat_id: chatId, text: `⚠️ خطا در بازسازی پوستر:\n${err.message}` });
        }
        return { statusCode: 200, body: "OK" };
      }

      if (data.startsWith("pgen:")) {
        const [, theme = "glass", cat = "etela"] = data.split(":");
        const bodyText = stripSignature(cb.message.text || cb.message.caption || "");
        if (!bodyText) {
          await tg("answerCallbackQuery", { callback_query_id: cb.id, text: "متنی وجود ندارد!", show_alert: true });
          return { statusCode: 200, body: "OK" };
        }
        await tg("answerCallbackQuery", { callback_query_id: cb.id, text: "🖼️ در حال ساخت پوستر..." });
        await sendGeneratedPoster(chatId, baseUrl, theme, cat, bodyText);
        return { statusCode: 200, body: "OK" };
      }

      if (data.startsWith("pollpub:")) {
        const silent = data === "pollpub:1";
        const { question, options } = parsePollPreview(cb.message.text);
        if (!question || options.length < 2) {
          await tg("answerCallbackQuery", {
            callback_query_id: cb.id,
            text: "سوال یا گزینه‌های نظرسنجی نامعتبر است!",
            show_alert: true,
          });
          return { statusCode: 200, body: "OK" };
        }
        const res = await tg("sendPoll", {
          chat_id: CHANNEL_ID,
          question,
          options: options.map((text) => ({ text })),
          is_anonymous: true,
          disable_notification: silent,
        });
        if (res.ok) {
          stats.published += 1;
          await tg("editMessageReplyMarkup", {
            chat_id: chatId,
            message_id: messageId,
            reply_markup: { inline_keyboard: [[{ text: "📊 نظرسنجی منتشر شد", callback_data: "noop" }]] },
          });
          await tg("answerCallbackQuery", { callback_query_id: cb.id, text: "✅ نظرسنجی منتشر شد!" });
        } else {
          await tg("answerCallbackQuery", {
            callback_query_id: cb.id,
            text: `خطا در ارسال نظرسنجی: ${res.description || "نامشخص"}`,
            show_alert: true,
          });
        }
        return { statusCode: 200, body: "OK" };
      }

      if (data.startsWith("tog:")) {
        const [, newB, r, p] = data.split(":");
        const withBtn = newB === "1";
        await tg("editMessageReplyMarkup", {
          chat_id: chatId,
          message_id: messageId,
          reply_markup: buildKeyboard({ withBtn, isRewritten: r === "1", isPhoto: p === "1" }),
        });
        await tg("answerCallbackQuery", {
          callback_query_id: cb.id,
          text: withBtn ? "🔗 دکمه عضویت روشن شد" : "دکمه عضویت خاموش شد",
        });
        return { statusCode: 200, body: "OK" };
      }

      if (data.startsWith("sum:")) {
        const [, bStr, pStr] = data.split(":");
        const isCaption = !cb.message.text && typeof cb.message.caption === "string";
        const bodyText = stripSignature(isCaption ? cb.message.caption : cb.message.text || "");
        if (!bodyText) {
          await tg("answerCallbackQuery", { callback_query_id: cb.id, text: "متنی برای خلاصه‌سازی وجود ندارد!", show_alert: true });
          return { statusCode: 200, body: "OK" };
        }

        await tg("answerCallbackQuery", { callback_query_id: cb.id, text: "✂️ در حال خلاصه‌سازی..." });
        try {
          const summary = cleanText(await summarizeWithGemini(bodyText));
          if (!summary) throw new Error("خلاصه‌ای دریافت نشد.");
          const finalOut = formatWithSignature(summary, isCaption ? 1020 : 4090);
          const rm = buildKeyboard({ withBtn: bStr === "1", isRewritten: true, isPhoto: pStr === "1" });
          const editRes = isCaption
            ? await safeEditCaption(chatId, messageId, finalOut, { reply_markup: rm })
            : await safeEditText(chatId, messageId, finalOut, { disable_web_page_preview: true, reply_markup: rm });
          if (!editRes.ok) throw new Error(editRes.description || "خطا در ویرایش پیام");
        } catch (err) {
          await tg("sendMessage", { chat_id: chatId, text: `⚠️ خطا در خلاصه‌سازی:\n${err.message}` });
        }
        return { statusCode: 200, body: "OK" };
      }

      if (data.startsWith("split:")) {
        const [, bStr, pStr] = data.split(":");
        const isCaption = !cb.message.text && typeof cb.message.caption === "string";
        const bodyText = stripSignature(isCaption ? cb.message.caption : cb.message.text || "");
        if (!bodyText) {
          await tg("answerCallbackQuery", { callback_query_id: cb.id, text: "متنی برای تفکیک وجود ندارد!", show_alert: true });
          return { statusCode: 200, body: "OK" };
        }

        await tg("answerCallbackQuery", { callback_query_id: cb.id, text: "🎯 در حال تفکیک مقاطع..." });
        try {
          const splitted = cleanText(await splitLevelsWithGemini(bodyText));
          if (!splitted) throw new Error("نتیجه‌ای دریافت نشد.");
          const finalOut = formatWithSignature(splitted, isCaption ? 1020 : 4090);
          const rm = buildKeyboard({ withBtn: bStr === "1", isRewritten: true, isPhoto: pStr === "1" });
          const editRes = isCaption
            ? await safeEditCaption(chatId, messageId, finalOut, { reply_markup: rm })
            : await safeEditText(chatId, messageId, finalOut, { disable_web_page_preview: true, reply_markup: rm });
          if (!editRes.ok) throw new Error(editRes.description || "خطا در ویرایش پیام");
        } catch (err) {
          await tg("sendMessage", { chat_id: chatId, text: `⚠️ خطا:\n${err.message}` });
        }
        return { statusCode: 200, body: "OK" };
      }

      if (data.startsWith("ocr:")) {
        const [, bStr] = data.split(":");
        if (!cb.message.photo?.length) {
          await tg("answerCallbackQuery", { callback_query_id: cb.id, text: "عکسی پیدا نشد!", show_alert: true });
          return { statusCode: 200, body: "OK" };
        }
        await tg("answerCallbackQuery", { callback_query_id: cb.id, text: "📸 در حال خواندن متن اصلی عکس..." });
        try {
          stats.ocrCount += 1;
          const extracted = cleanText(await extractTextFromPhoto(cb.message.photo));
          if (!extracted) throw new Error("متنی در عکس تشخیص داده نشد.");
          await tg("sendMessage", {
            chat_id: chatId,
            text: formatWithSignature(extracted, 4090),
            reply_to_message_id: messageId,
            disable_web_page_preview: true,
            reply_markup: buildKeyboard({ withBtn: bStr === "1", isRewritten: false, isPhoto: false }),
          });
        } catch (err) {
          await tg("sendMessage", { chat_id: chatId, text: `⚠️ خطا در OCR:\n${err.message}` });
        }
        return { statusCode: 200, body: "OK" };
      }

      if (data.startsWith("ai:")) {
        const [, bStr, pStr] = data.split(":");
        const isCaption = !cb.message.text && typeof cb.message.caption === "string";
        const bodyText = stripSignature(isCaption ? cb.message.caption : cb.message.text || "");
        if (!bodyText) {
          await tg("answerCallbackQuery", { callback_query_id: cb.id, text: "متنی برای بازنویسی وجود ندارد!", show_alert: true });
          return { statusCode: 200, body: "OK" };
        }

        await tg("answerCallbackQuery", { callback_query_id: cb.id, text: "✨ در حال بازنویسی..." });
        try {
          stats.aiRewrites += 1;
          const rewritten = cleanText(await rewriteWithGemini(bodyText, isCaption));
          if (!rewritten) throw new Error("متنی از هوش مصنوعی دریافت نشد.");
          const finalOut = formatWithSignature(rewritten, isCaption ? 1020 : 4090);
          const rm = buildKeyboard({ withBtn: bStr === "1", isRewritten: true, isPhoto: pStr === "1" });
          const editRes = isCaption
            ? await safeEditCaption(chatId, messageId, finalOut, { reply_markup: rm })
            : await safeEditText(chatId, messageId, finalOut, { disable_web_page_preview: true, reply_markup: rm });
          if (!editRes.ok) throw new Error(editRes.description || "خطا در ویرایش پیام");
        } catch (err) {
          await tg("sendMessage", { chat_id: chatId, text: `⚠️ خطا:\n${err.message}` });
        }
        return { statusCode: 200, body: "OK" };
      }

      await tg("answerCallbackQuery", { callback_query_id: cb.id });
      return { statusCode: 200, body: "OK" };
    }

    // 2. مدیریت پیام‌های ورودی
    const msg = update.message;
    if (!msg) return { statusCode: 200, body: "OK" };

    if (String(msg.chat.id) !== String(ADMIN_ID)) {
      if (msg.chat.type === "private") await handlePublicReport(msg);
      return { statusCode: 200, body: "OK" };
    }

    const chatId = msg.chat.id;
    const textCmd = (msg.text || "").trim();

    if (textCmd.startsWith("/schedule")) {
      const mins = parseInt(textCmd.replace(/^\/schedule\s*/i, "").trim(), 10);
      if (!msg.reply_to_message || isNaN(mins) || mins < 1) {
        await tg("sendMessage", {
          chat_id: chatId,
          text: "⏰ روی پیش‌نویس خبر ریپلای کن و تعداد دقیقه رو بنویس؛ مثلاً:\n<code>/schedule 30</code>",
          parse_mode: "HTML",
        });
        return { statusCode: 200, body: "OK" };
      }
      const repliedMsg = msg.reply_to_message;
      scheduledQueue.push({
        runAt: Date.now() + mins * 60 * 1000,
        fromChatId: chatId,
        messageId: repliedMsg.message_id,
        withBtn: true,
        isCaption: !repliedMsg.text && typeof repliedMsg.caption === "string",
        rawText: repliedMsg.text || repliedMsg.caption || "",
      });
      await tg("sendMessage", {
        chat_id: chatId,
        text: `⏰ پست در صف زمان‌بندی برای ${mins} دقیقه دیگر ثبت شد.`,
      });
      return { statusCode: 200, body: "OK" };
    }

    if (msg.reply_to_message && textCmd && !textCmd.startsWith("/") && !aiChatMode) {
      const repliedMsg = msg.reply_to_message;
      const repliedText = repliedMsg.text || repliedMsg.caption || "";
      const repliedId = repliedMsg.message_id;

      const reportMatch = repliedText.match(/آیدی عددی:\s*(\d+)/);
      if (reportMatch) {
        const sendRes = await tg("sendMessage", {
          chat_id: reportMatch[1],
          text: `💬 پاسخ ادمین تعطیلی مدارس شیراز و فارس:\n\n${textCmd}`,
        });
        await tg("sendMessage", {
          chat_id: chatId,
          text: sendRes.ok ? "✅ پاسخ برای کاربر ارسال شد." : "⚠️ ارسال پاسخ ناموفق بود.",
        });
        return { statusCode: 200, body: "OK" };
      }

      if (repliedMsg.from?.is_bot && repliedText.includes(SIGNATURE)) {
        const cleanedReply = cleanText(textCmd);
        const pubInfo = publishedChannelMsgMap.get(repliedId);

        if (pubInfo) {
          const edited = formatWithSignature(cleanedReply, pubInfo.isCaption ? 1020 : 4090);
          const editExtra = { disable_web_page_preview: true };
          if (pubInfo.replyMarkup) editExtra.reply_markup = pubInfo.replyMarkup;

          const editCalls = [];
          if (pubInfo.channelMsgId) {
            editCalls.push(
              pubInfo.isCaption
                ? safeEditCaption(CHANNEL_ID, pubInfo.channelMsgId, edited, pubInfo.replyMarkup ? { reply_markup: pubInfo.replyMarkup } : {})
                : safeEditText(CHANNEL_ID, pubInfo.channelMsgId, edited, editExtra)
            );
          }
          if (pubInfo.backupMsgId && BACKUP_CHANNEL_ID) {
            editCalls.push(
              pubInfo.isCaption
                ? safeEditCaption(BACKUP_CHANNEL_ID, pubInfo.backupMsgId, edited, pubInfo.replyMarkup ? { reply_markup: pubInfo.replyMarkup } : {})
                : safeEditText(BACKUP_CHANNEL_ID, pubInfo.backupMsgId, edited, editExtra)
            );
          }

          const results = await Promise.all(editCalls);
          const firstSuccess = results.some((r) => r.ok);
          const firstErr = results.find((r) => !r.ok)?.description || "";

          await tg("sendMessage", {
            chat_id: chatId,
            text: firstSuccess
              ? "🔄 متن پست منتشرشده در کانال هم‌زمان ویرایش شد!"
              : `⚠️ خطا در ویرایش پست کانال: ${firstErr}`,
          });
        } else {
          const isDraftCaption = !repliedMsg.text && (typeof repliedMsg.caption === "string" || Boolean(repliedMsg.photo || repliedMsg.video || repliedMsg.animation || repliedMsg.document));
          const edited = formatWithSignature(cleanedReply, isDraftCaption ? 1020 : 4090);
          const rm = buildKeyboard({ withBtn: true, isPhoto: Boolean(repliedMsg.photo) });
          const editRes = isDraftCaption
            ? await safeEditCaption(chatId, repliedId, edited, { reply_markup: rm })
            : await safeEditText(chatId, repliedId, edited, { disable_web_page_preview: true, reply_markup: rm });

          await tg("sendMessage", {
            chat_id: chatId,
            text: editRes.ok ? "✏️ متن پیش‌نویس ویرایش شد." : `⚠️ خطا در ویرایش پیش‌نویس: ${editRes.description || ""}`,
          });
        }
        return { statusCode: 200, body: "OK" };
      }
    }

    if (textCmd.startsWith("/btn")) {
      const parts = textCmd.replace(/^\/btn\s*/i, "").trim().split("|").map((s) => s.trim());
      if (!msg.reply_to_message || parts.length < 2 || !parts[0] || !/^https?:\/\//i.test(parts[1])) {
        await tg("sendMessage", {
          chat_id: chatId,
          text: "⚠️ روی پیش‌نویس ریپلای کن و بنویس:\n<code>/btn متن دکمه | https://example.com</code>",
          parse_mode: "HTML",
        });
        return { statusCode: 200, body: "OK" };
      }
      customButtonsMap.set(msg.reply_to_message.message_id, { text: parts[0], url: parts[1] });
      await tg("sendMessage", { chat_id: chatId, text: `🔗 دکمه سفارشی «${parts[0]}» ثبت شد.` });
      return { statusCode: 200, body: "OK" };
    }

    if (textCmd === "/start") {
      await tg("sendMessage", {
        chat_id: chatId,
        text:
          "سلام! ربات پیشرفته مدیریت @TatiliFars آماده است.\n\n" +
          "دستورات اصلی:\n" +
          "• 💬 چت آزاد با هوش مصنوعی (متن و عکس): /chat\n" +
          "• 🤖 انتخاب مدل هوش مصنوعی: /model\n" +
          "• ✂️ خلاصه‌ساز فوری: /kholase متن\n" +
          "• ⚡ خبر فوری تعطیلی: /fori متن\n" +
          "• 📝 قالب‌های آماده: /template\n" +
          "• 🌤 هواشناسی: /hava | 🌫 آلودگی: /aqi\n" +
          "• 🔮 تحلیل فردا: /tahlil | 📅 تقویم: /taghvim\n" +
          "• 📊 نظرسنجی: /poll | 📈 آمار: /amar | 🛠 وضعیت: /status",
      });
      return { statusCode: 200, body: "OK" };
    }

    if (textCmd === "/model") {
      await tg("sendMessage", {
        chat_id: chatId,
        text: `🤖 مدل فعلی ربات: <b>${AVAILABLE_MODELS[activeModelKey].label}</b>\n\nمدل مورد نظرت رو انتخاب کن:`,
        parse_mode: "HTML",
        reply_markup: {
          inline_keyboard: [
            [{ text: AVAILABLE_MODELS.lite.label, callback_data: "setmodel:lite" }],
            [{ text: AVAILABLE_MODELS.flash.label, callback_data: "setmodel:flash" }],
          ],
        },
      });
      return { statusCode: 200, body: "OK" };
    }

    if (textCmd === "/chat") {
      aiChatMode = !aiChatMode;
      await tg("sendMessage", {
        chat_id: chatId,
        text: aiChatMode
          ? "💬 حالت چت آزاد با هوش مصنوعی روشن شد! الان هر متن یا عکسی بفرستی مستقیم با AI صحبت می‌کنی (برای برگشت به مدیریت کانال دوباره /chat بزن)."
          : "📢 حالت چت آزاد خاموش شد و ربات به حالت مدیریت کانال برگشت.",
      });
      return { statusCode: 200, body: "OK" };
    }

    if (textCmd === "/img" || textCmd.startsWith("/img ")) {
      const prompt = textCmd.replace(/^\/img\s*/i, "").trim();
      if (!prompt) {
        await tg("sendMessage", {
          chat_id: chatId,
          text: "🎨 نمونه:\n<code>/img شیراز بارانی در زمستان</code>",
          parse_mode: "HTML",
        });
        return { statusCode: 200, body: "OK" };
      }
      const waitMsg = await tg("sendMessage", { chat_id: chatId, text: "🎨 در حال طراحی عکس..." });
      const waitMsgId = waitMsg?.result?.message_id;
      try {
        const { base64, mimeType } = await generateImageWithGemini(prompt);
        stats.imagesGenerated += 1;
        await sendBase64Photo(chatId, base64, mimeType, `🎨 ${prompt}`);
        if (waitMsgId) await tg("deleteMessage", { chat_id: chatId, message_id: waitMsgId });
      } catch (err) {
        await safeEditText(chatId, waitMsgId, `⚠️ ساخت عکس روی این کلید API در دسترس نیست:\n${err.message}`);
      }
      return { statusCode: 200, body: "OK" };
    }

    if (textCmd === "/kholase" || textCmd.startsWith("/kholase ")) {
      const body = textCmd.replace(/^\/kholase\s*/i, "").trim();
      if (!body) {
        await tg("sendMessage", {
          chat_id: chatId,
          text: "✂️ متن طولانی رو جلوی <code>/kholase</code> بنویس.",
          parse_mode: "HTML",
        });
        return { statusCode: 200, body: "OK" };
      }
      const waitMsg = await tg("sendMessage", { chat_id: chatId, text: "✂️ در حال خلاصه‌سازی..." });
      const waitMsgId = waitMsg?.result?.message_id;
      try {
        const summary = cleanText(await summarizeWithGemini(body));
        await safeEditText(chatId, waitMsgId, formatWithSignature(summary, 4090), {
          disable_web_page_preview: true,
          reply_markup: buildKeyboard({ withBtn: true }),
        });
      } catch (err) {
        await safeEditText(chatId, waitMsgId, `⚠️ خطا:\n${err.message}`);
      }
      return { statusCode: 200, body: "OK" };
    }

    if (textCmd === "/template") {
      await tg("sendMessage", {
        chat_id: chatId,
        text: "📝 یکی از قالب‌های آماده متنی زیر را انتخاب کن:",
        reply_markup: {
          inline_keyboard: [
            [{ text: "📌 هنوز اطلاعیه‌ای صادر نشده", callback_data: "tpl:1" }],
            [{ text: "🛡 تکذیب شایعه تعطیلی", callback_data: "tpl:2" }],
            [{ text: "✅ فردا همه مدارس حضوری است", callback_data: "tpl:3" }],
            [{ text: "⏳ جلسه در حال برگزاری است", callback_data: "tpl:4" }],
          ],
        },
      });
      return { statusCode: 200, body: "OK" };
    }

    if (textCmd === "/fori" || textCmd.startsWith("/fori ")) {
      const note = textCmd.replace(/^\/fori\s*/i, "").trim();
      if (!note) {
        await tg("sendMessage", {
          chat_id: chatId,
          text: "⚡ نمونه:\n<code>/fori فردا مدارس ابتدایی شیراز غیرحضوری شد</code>",
          parse_mode: "HTML",
        });
        return { statusCode: 200, body: "OK" };
      }
      const waitMsg = await tg("sendMessage", { chat_id: chatId, text: "⚡ در حال ساخت خبر فوری..." });
      const waitMsgId = waitMsg?.result?.message_id;
      try {
        const post = cleanText(await buildBreakingNews(note));
        await safeEditText(chatId, waitMsgId, formatWithSignature(post, 4090), {
          disable_web_page_preview: true,
          reply_markup: buildKeyboard({ withBtn: true }),
        });
      } catch (err) {
        await safeEditText(chatId, waitMsgId, `⚠️ خطا:\n${err.message}`);
      }
      return { statusCode: 200, body: "OK" };
    }

    if (textCmd === "/amar") {
      const uptimeMin = Math.max(1, Math.round((Date.now() - stats.startedAt.getTime()) / 60000));
      await tg("sendMessage", {
        chat_id: chatId,
        text:
          "📊 آمار عملکرد ربات:\n\n" +
          `⏱ مدت فعالیت: ${uptimeMin} دقیقه\n` +
          `✅ پست‌های منتشرشده: ${stats.published}\n` +
          `✨ بازنویسی AI: ${stats.aiRewrites}\n` +
          `📸 OCR عکس: ${stats.ocrCount}\n` +
          `🎙 ویس به خبر: ${stats.voiceCount}\n` +
          `🖼️ پوسترها: ${stats.postersCount}\n` +
          `📩 گزارش‌های مردمی: ${stats.reportsCount}`,
      });
      return { statusCode: 200, body: "OK" };
    }

    if (textCmd === "/ban" || textCmd.startsWith("/ban ")) {
      let targetId = textCmd.replace(/^\/ban\s*/i, "").trim();
      if (!targetId && msg.reply_to_message?.text) {
        const match = msg.reply_to_message.text.match(/آیدی عددی:\s*(\d+)/);
        if (match) targetId = match[1];
      }
      if (!targetId) {
        await tg("sendMessage", {
          chat_id: chatId,
          text: "⚠️ روی هدر گزارش ریپلای کن و بزن <code>/ban</code> یا آیدی عددی را جلوی آن بنویس.",
          parse_mode: "HTML",
        });
        return { statusCode: 200, body: "OK" };
      }
      bannedUsers.add(targetId);
      await tg("sendMessage", { chat_id: chatId, text: `🚫 کاربر ${targetId} مسدود شد.` });
      return { statusCode: 200, body: "OK" };
    }

    if (textCmd === "/unban" || textCmd.startsWith("/unban ")) {
      let targetId = textCmd.replace(/^\/unban\s*/i, "").trim();
      if (!targetId && msg.reply_to_message?.text) {
        const match = msg.reply_to_message.text.match(/آیدی عددی:\s*(\d+)/);
        if (match) targetId = match[1];
      }
      if (!targetId) {
        await tg("sendMessage", {
          chat_id: chatId,
          text: "⚠️ روی هدر گزارش ریپلای کن و بزن <code>/unban</code> یا آیدی عددی را جلوی آن بنویس.",
          parse_mode: "HTML",
        });
        return { statusCode: 200, body: "OK" };
      }
      bannedUsers.delete(targetId);
      await tg("sendMessage", { chat_id: chatId, text: `✅ مسدودیت کاربر ${targetId} برداشته شد.` });
      return { statusCode: 200, body: "OK" };
    }

    if (textCmd === "/status") {
      const waitMsg = await tg("sendMessage", { chat_id: chatId, text: "🔍 در حال تست کلیدهای API..." });
      const statusText = await checkSystemStatus();
      await safeEditText(chatId, waitMsg?.result?.message_id, statusText);
      return { statusCode: 200, body: "OK" };
    }

    if (textCmd === "/taghvim") {
      const waitMsg = await tg("sendMessage", { chat_id: chatId, text: "📅 در حال دریافت تقویم فردا..." });
      const waitMsgId = waitMsg?.result?.message_id;
      try {
        const cal = await getTomorrowCalendarReport();
        await safeEditText(chatId, waitMsgId, formatExpandableHtml(cal.title, cal.lines), {
          parse_mode: "HTML",
          disable_web_page_preview: true,
          reply_markup: buildKeyboard({ withBtn: true }),
        });
      } catch (err) {
        await safeEditText(chatId, waitMsgId, `⚠️ خطا:\n${err.message}`);
      }
      return { statusCode: 200, body: "OK" };
    }

    if (textCmd === "/hava" || textCmd === "/weather") {
      try {
        const w = await getFarsWeatherReport();
        await tg("sendMessage", {
          chat_id: chatId,
          text: formatExpandableHtml(w.title, w.lines),
          parse_mode: "HTML",
          disable_web_page_preview: true,
          reply_markup: buildKeyboard({ withBtn: true }),
        });
      } catch (err) {
        await tg("sendMessage", { chat_id: chatId, text: `⚠️ خطا در هواشناسی:\n${err.message}` });
      }
      return { statusCode: 200, body: "OK" };
    }

    if (textCmd === "/aqi") {
      try {
        const a = await getFarsAqiReport();
        await tg("sendMessage", {
          chat_id: chatId,
          text: formatExpandableHtml(a.title, a.lines),
          parse_mode: "HTML",
          disable_web_page_preview: true,
          reply_markup: buildKeyboard({ withBtn: true }),
        });
      } catch (err) {
        await tg("sendMessage", { chat_id: chatId, text: `⚠️ خطا در آلودگی هوا:\n${err.message}` });
      }
      return { statusCode: 200, body: "OK" };
    }

    if (textCmd === "/tahlil") {
      const waitMsg = await tg("sendMessage", { chat_id: chatId, text: "🔮 در حال نوشتن تحلیل فردا..." });
      const waitMsgId = waitMsg?.result?.message_id;
      try {
        const analysis = cleanText(await generateTomorrowAnalysis());
        await safeEditText(chatId, waitMsgId, formatWithSignature(analysis, 4090), {
          disable_web_page_preview: true,
          reply_markup: buildKeyboard({ withBtn: true }),
        });
      } catch (err) {
        await safeEditText(chatId, waitMsgId, `⚠️ خطا:\n${err.message}`);
      }
      return { statusCode: 200, body: "OK" };
    }

    if (textCmd === "/poll" || textCmd.startsWith("/poll ")) {
      const preview = buildPollPreview(textCmd);
      if (!preview) {
        await tg("sendMessage", {
          chat_id: chatId,
          text: "📊 فرمت صحیح نظرسنجی (سوال و حداقل ۲ گزینه با | جدا شوند):\n<code>/poll فردا مدارس تعطیل می‌شه؟ | بله | نه | فقط ابتدایی</code>",
          parse_mode: "HTML",
        });
        return { statusCode: 200, body: "OK" };
      }
      await tg("sendMessage", {
        chat_id: chatId,
        text: preview,
        reply_markup: {
          inline_keyboard: [
            [
              { text: "📊 ارسال نظرسنجی به کانال", callback_data: "pollpub:0" },
              { text: "🔕 ارسال بی‌صدا", callback_data: "pollpub:1" },
            ],
            [{ text: "❌ لغو", callback_data: "cancel" }],
          ],
        },
      });
      return { statusCode: 200, body: "OK" };
    }

    // حالت چت آزاد با هوش مصنوعی (پشتیبانی از هم متن و هم عکس)
    if (aiChatMode && !textCmd.startsWith("/")) {
      if (msg.photo) {
        const waitMsg = await tg("sendMessage", { chat_id: chatId, text: "💭 در حال بررسی عکس..." });
        const waitMsgId = waitMsg?.result?.message_id;
        try {
          const { base64Image, mimeType } = await downloadTelegramPhotoBase64(msg.photo);
          const userPrompt = msg.caption?.trim() || "این عکس رو بررسی کن و به فارسی توضیح بده.";
          const reply = await callGemini(
            [{ text: userPrompt }, { inlineData: { mimeType, data: base64Image } }],
            0.5
          );
          await safeEditText(chatId, waitMsgId, (reply || "پاسخی دریافت نشد.").slice(0, 4090));
        } catch (err) {
          await safeEditText(chatId, waitMsgId, `⚠️ خطا در بررسی عکس:\n${err.message}`);
        }
        return { statusCode: 200, body: "OK" };
      }

      if (textCmd) {
        const waitMsg = await tg("sendMessage", { chat_id: chatId, text: "💭 در حال پاسخ..." });
        const waitMsgId = waitMsg?.result?.message_id;
        try {
          const reply = await callGemini([{ text: textCmd }], 0.6);
          await safeEditText(chatId, waitMsgId, (reply || "پاسخی دریافت نشد.").slice(0, 4090));
        } catch (err) {
          await safeEditText(chatId, waitMsgId, `⚠️ خطا:\n${err.message}`);
        }
        return { statusCode: 200, body: "OK" };
      }
    }

    if (msg.voice) {
      stats.voiceCount += 1;
      const waitMsg = await tg("sendMessage", {
        chat_id: chatId,
        text: "🎙 در حال تبدیل ویس به خبر...",
        reply_to_message_id: msg.message_id,
      });
      const waitMsgId = waitMsg?.result?.message_id;
      try {
        const newsText = cleanText(await voiceToNewsPost(msg.voice));
        await safeEditText(chatId, waitMsgId, formatWithSignature(newsText, 4090), {
          disable_web_page_preview: true,
          reply_markup: buildKeyboard({ withBtn: true }),
        });
      } catch (err) {
        await safeEditText(chatId, waitMsgId, `⚠️ خطا:\n${err.message}`);
      }
      return { statusCode: 200, body: "OK" };
    }

    const rawText = msg.text || msg.caption || "";
    const cleaned = cleanText(rawText, msg.entities || msg.caption_entities || []);

    if (cleaned && isDuplicateNews(cleaned)) {
      await tg("sendMessage", {
        chat_id: chatId,
        text: "⚠️ هشدار تکراری بودن: متنی بسیار شبیه این خبر اخیراً در کانال منتشر شده است!",
      });
    }

    if (msg.photo) {
      await tg("sendPhoto", {
        chat_id: chatId,
        photo: msg.photo[msg.photo.length - 1].file_id,
        caption: formatWithSignature(cleaned, 1020),
        reply_markup: buildKeyboard({ withBtn: true, isPhoto: true }),
      });
    } else if (msg.video) {
      await tg("sendVideo", {
        chat_id: chatId,
        video: msg.video.file_id,
        caption: formatWithSignature(cleaned, 1020),
        reply_markup: buildKeyboard({ withBtn: true }),
      });
    } else if (msg.animation) {
      await tg("sendAnimation", {
        chat_id: chatId,
        animation: msg.animation.file_id,
        caption: formatWithSignature(cleaned, 1020),
        reply_markup: buildKeyboard({ withBtn: true }),
      });
    } else if (msg.document) {
      await tg("sendDocument", {
        chat_id: chatId,
        document: msg.document.file_id,
        caption: formatWithSignature(cleaned, 1020),
        reply_markup: buildKeyboard({ withBtn: true }),
      });
    } else if (msg.text) {
      await tg("sendMessage", {
        chat_id: chatId,
        text: formatWithSignature(cleaned, 4090),
        disable_web_page_preview: true,
        reply_markup: buildKeyboard({ withBtn: true }),
      });
    }
  } catch (err) {
    console.error("Bot Error:", err);
  }

  return { statusCode: 200, body: "OK" };
};
