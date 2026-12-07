const BOT_TOKEN = process.env.BOT_TOKEN;
const ADMIN_ID = process.env.ADMIN_ID;
const CHANNEL_ID = process.env.CHANNEL_ID || "@TatiliFars";
const BACKUP_CHANNEL_ID = process.env.BACKUP_CHANNEL_ID || "";

const TELEGRAM_API = `https://api.telegram.org/bot${BOT_TOKEN}`;
const GEMINI_MODEL = "gemini-3.5-flash-lite";
const SIGNATURE = "🌐 تعطیلی مدارس شیراز و فارس\n🆔 @TatiliFars";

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

// حافظه موقت سرور (تا زمان ریست سرور نتلیفای)
const bannedUsers = new Set(
  (process.env.BANNED_IDS || "")
    .split(",")
    .map((id) => id.trim())
    .filter(Boolean)
);

const recentNewsHashes = [];
const customButtonsMap = new Map(); // message_id -> { text, url }

const stats = {
  startedAt: new Date(),
  published: 0,
  aiRewrites: 0,
  ocrCount: 0,
  voiceCount: 0,
  reportsCount: 0,
  postersCount: 0,
};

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
  const res = await fetch(`${TELEGRAM_API}/${method}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  return res.json();
}

function normalizeForDuplicate(text) {
  return (text || "")
    .replace(SIGNATURE, "")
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

  for (const e of toRemove) {
    text = text.slice(0, e.offset) + text.slice(e.offset + e.length);
  }

  text = text
    .replace(/@[a-zA-Z0-9_]{3,}/g, "")
    .replace(/https?:\/\/\S+/gi, "")
    .replace(/(?:t\.me|telegram\.me|eitaa\.com|rubika\.ir|ble\.ir)\/\S+/gi, "");

  const lines = text.split("\n").filter((line) => {
    const trimmed = line.trim();
    if (!trimmed) return true;

    const lettersOnly = trimmed.replace(/[^\u0600-\u06FFa-zA-Z\s]/g, "").trim();
    if (!lettersOnly) return false;

    const junkPattern =
      /^(?:عضویت|لینک کانال|لینک عضویت|کانال|منبع|همراه ما باشید|اینجا کلیک کنید|بیشتر بخوانید|آیدی کانال)$/;
    if (junkPattern.test(lettersOnly)) return false;

    return true;
  });

  return lines
    .join("\n")
    .replace(/[『』【】]/g, "")
    .replace(/\*\*/g, "")
    .replace(/^#+\s*/gm, "")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

function stripSignature(text) {
  if (!text) return "";
  return text.replace(SIGNATURE, "").trim();
}

function formatWithSignature(text, maxTotal = 4096) {
  const cleaned = (text || "").trim();
  if (!cleaned) return SIGNATURE;

  const full = `${cleaned}\n\n${SIGNATURE}`;
  if (full.length <= maxTotal) return full;

  const allowedLen = Math.max(0, maxTotal - SIGNATURE.length - 5);
  return `${cleaned.slice(0, allowedLen).trim()}...\n\n${SIGNATURE}`;
}

function buildKeyboard({ withBtn = true, isRewritten = false, isPhoto = false } = {}) {
  const b = withBtn ? 1 : 0;
  const r = isRewritten ? 1 : 0;
  const p = isPhoto ? 1 : 0;

  const rows = [
    [
      { text: "✅ ارسال به کانال", callback_data: `pub:0:${b}` },
      { text: "📌 ارسال و سنجاق", callback_data: `pubpin:${b}` },
    ],
    [
      { text: "🔕 ارسال بی‌صدا", callback_data: `pub:1:${b}` },
      { text: "📢 ارسال به هر دو کانال", callback_data: `pubboth:${b}` },
    ],
  ];

  if (isPhoto) {
    rows.push([{ text: "📸 خواندن متن عکس", callback_data: `ocr:${b}:${r}` }]);
  }

  rows.push([
    {
      text: isRewritten ? "🔄 بازنویسی مجدد AI" : "✨ بازنویسی با AI",
      callback_data: `ai:${b}:${p}`,
    },
    { text: "🎯 تفکیک مقاطع", callback_data: `split:${b}:${p}` },
  ]);

  rows.push([
    { text: "🖤 پوستر مشکی", callback_data: "poster:dark" },
    { text: "🧊 پوستر شیشه‌ای", callback_data: "poster:glass" },
    { text: "🚨 پوستر فوری", callback_data: "poster:urgent" },
  ]);

  rows.push([
    {
      text: withBtn ? "🔗 دکمه عضویت: روشن" : "🔗 دکمه عضویت: خاموش",
      callback_data: `tog:${withBtn ? 0 : 1}:${r}:${p}`,
    },
    { text: "❌ لغو", callback_data: "cancel" },
  ]);

  return { inline_keyboard: rows };
}

function getPublishReplyMarkup(messageId, withBtn) {
  const custom = customButtonsMap.get(messageId);
  if (custom) {
    return {
      inline_keyboard: [[{ text: custom.text, url: custom.url }]],
    };
  }
  return withBtn ? CHANNEL_BUTTON : undefined;
}

async function callGemini(parts, temperature = 0.3) {
  const keys = getGeminiKeys();
  if (keys.length === 0) {
    throw new Error("هیچ کلید GEMINI_API_KEY در نتلیفای پیدا نشد!");
  }

  let lastError = "پاسخ خالی از سرور جمینای دریافت شد.";

  for (let round = 0; round < 2; round++) {
    for (let i = 0; i < keys.length; i++) {
      const apiKey = keys[i];
      const url = `https://generativelanguage.googleapis.com/v1beta/models/${GEMINI_MODEL}:generateContent?key=${apiKey}`;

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
        const output = data?.candidates?.[0]?.content?.parts?.[0]?.text?.trim();

        if (output) return output;

        lastError = data?.error?.message || `خطا با کلید شماره ${i + 1}`;
      } catch (err) {
        lastError = err.message;
      }
    }

    if (round === 0) {
      await sleep(1500);
    }
  }

  throw new Error(lastError);
}

// تولید صفحه HTML پوستر گرافیکی با ۳ تم (مشکی، شیشه‌ای، فوری قرمز-سرمه‌ای)
function renderPosterHtml(theme, rawText) {
  const safeText = (rawText || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/\n/g, "<br>");

  const themes = {
    dark: {
      bg: "radial-gradient(circle at top right, #1e293b, #090d16 70%)",
      card: "rgba(15, 23, 42, 0.92)",
      border: "1px solid rgba(148, 163, 184, 0.25)",
      badgeBg: "#38bdf8",
      badgeColor: "#0f172a",
      badgeText: "اطلاعیه مهم استان فارس",
      textColor: "#f8fafc",
      footerColor: "#94a3b8",
    },
    glass: {
      bg: "linear-gradient(135deg, #0f172a 0%, #1d4ed8 45%, #0ea5e9 100%)",
      card: "rgba(255, 255, 255, 0.14)",
      border: "1.5px solid rgba(255, 255, 255, 0.35)",
      badgeBg: "rgba(255, 255, 255, 0.25)",
      badgeColor: "#ffffff",
      badgeText: "گزارش اختصاصی تعطیلی فارس",
      textColor: "#ffffff",
      footerColor: "rgba(255, 255, 255, 0.85)",
    },
    urgent: {
      bg: "linear-gradient(135deg, #450a0a 0%, #991b1b 50%, #0f172a 100%)",
      card: "rgba(15, 23, 42, 0.82)",
      border: "2px solid rgba(248, 113, 113, 0.65)",
      badgeBg: "#ef4444",
      badgeColor: "#ffffff",
      badgeText: "🚨 خبر فوری تعطیلی مدارس",
      textColor: "#ffffff",
      footerColor: "#fca5a5",
    },
  };

  const t = themes[theme] || themes.dark;

  return `<!DOCTYPE html>
<html lang="fa" dir="rtl">
<head>
<meta charset="UTF-8" />
<meta name="viewport" content="width=device-width, initial-scale=1.0" />
<link href="https://fonts.googleapis.com/css2?family=Vazirmatn:wght@400;700;900&display=swap" rel="stylesheet">
<style>
  * { box-sizing: border-box; margin: 0; padding: 0; }
  body {
    width: 1080px;
    height: 1080px;
    font-family: 'Vazirmatn', sans-serif;
    background: ${t.bg};
    display: flex;
    align-items: center;
    justify-content: center;
    padding: 72px;
    overflow: hidden;
  }
  .card {
    width: 100%;
    min-height: 760px;
    background: ${t.card};
    border: ${t.border};
    backdrop-filter: blur(24px);
    -webkit-backdrop-filter: blur(24px);
    border-radius: 42px;
    padding: 64px;
    display: flex;
    flex-direction: column;
    justify-content: space-between;
    box-shadow: 0 30px 80px rgba(0,0,0,0.45);
  }
  .badge {
    align-self: flex-start;
    background: ${t.badgeBg};
    color: ${t.badgeColor};
    font-weight: 900;
    font-size: 30px;
    padding: 14px 32px;
    border-radius: 999px;
    margin-bottom: 40px;
  }
  .content {
    color: ${t.textColor};
    font-size: 40px;
    line-height: 1.85;
    font-weight: 700;
    flex: 1;
    display: flex;
    align-items: center;
  }
  .footer {
    margin-top: 48px;
    padding-top: 28px;
    border-top: 1px solid rgba(255,255,255,0.18);
    display: flex;
    justify-content: space-between;
    align-items: center;
    color: ${t.footerColor};
    font-size: 28px;
    font-weight: 700;
  }
</style>
</head>
<body>
  <div class="card">
    <div class="badge">${t.badgeText}</div>
    <div class="content"><div>${safeText}</div></div>
    <div class="footer">
      <span>🌐 تعطیلی مدارس شیراز و فارس</span>
      <span dir="ltr">@TatiliFars</span>
    </div>
  </div>
</body>
</html>`;
}

async function checkSystemStatus() {
  const keyItems = getGeminiKeysWithNames();
  if (keyItems.length === 0) {
    return "⚠️ هیچ کلید GEMINI_API_KEY در متغیرهای محیطی نتلیفای ثبت نشده است.";
  }

  const results = await Promise.all(
    keyItems.map(async (item, idx) => {
      const masked =
        item.key.length > 10
          ? `${item.key.slice(0, 6)}...${item.key.slice(-4)}`
          : "کلید کوتاه";
      const url = `https://generativelanguage.googleapis.com/v1beta/models/${GEMINI_MODEL}:generateContent?key=${item.key}`;
      const start = Date.now();

      try {
        const res = await fetch(url, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            contents: [{ parts: [{ text: "فقط بنویس: OK" }] }],
            generationConfig: { maxOutputTokens: 5, temperature: 0 },
          }),
        });
        const data = await res.json();
        const ms = Date.now() - start;

        if (data?.candidates?.[0]?.content?.parts?.[0]?.text) {
          return `✅ کلید ${idx + 1} (${item.name} | ${masked}): سالم (${ms}ms)`;
        }

        const errMsg = (data?.error?.message || "خطای نامشخص").slice(0, 65);
        return `⚠️ کلید ${idx + 1} (${item.name} | ${masked}): ${errMsg}`;
      } catch (err) {
        return `❌ کلید ${idx + 1} (${item.name}): خطای شبکه (${err.message})`;
      }
    })
  );

  const healthyCount = results.filter((r) => r.startsWith("✅")).length;

  return [
    "🛠 وضعیت سیستم و کلیدهای API جمینای",
    `🤖 مدل فعال: ${GEMINI_MODEL}`,
    `🔑 کلیدهای سالم: ${healthyCount} از ${keyItems.length}`,
    `📢 کانال بکاپ: ${BACKUP_CHANNEL_ID || "تنظیم نشده"}`,
    `🚫 کاربران مسدودشده: ${bannedUsers.size} نفر`,
    "",
    ...results,
  ].join("\n");
}

async function getTomorrowCalendarReport() {
  const tomorrow = new Date(Date.now() + 24 * 60 * 60 * 1000);

  const persianDate = new Intl.DateTimeFormat("fa-IR-u-ca-persian", {
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
    timeZone: "Asia/Tehran",
  }).format(tomorrow);

  const hijriDate = new Intl.DateTimeFormat("fa-IR-u-ca-islamic", {
    day: "numeric",
    month: "long",
    year: "numeric",
    timeZone: "Asia/Tehran",
  }).format(tomorrow);

  const gregorianDate = new Intl.DateTimeFormat("en-US", {
    day: "numeric",
    month: "long",
    year: "numeric",
    timeZone: "Asia/Tehran",
  }).format(tomorrow);

  const prompt = `برای تاریخ فردا یعنی:
- شمسی: ${persianDate}
- قمری: ${hijriDate}
- میلادی: ${gregorianDate}

مناسبت‌های رسمی تقویم ایران (مذهبی، ملی، آموزشی یا تعطیلی رسمی تقویم در صورت وجود) را خیلی کوتاه و دقیق در ۲ تا ۳ خط بنویس.
قوانین:
1. اگر فردا تعطیل رسمی تقویم ایران است، حتماً در خط اول با ایموجی 🔴 بنویس که فردا تعطیل رسمی است و دلیلش چیست.
2. اگر تعطیل رسمی نیست، فقط مناسبت‌های مهم آن روز را بنویس و اشاره کن که در تقویم تعطیلی رسمی ثبت نشده است.
3. از مارک‌داون (** یا ##) استفاده نکن و امضا یا سلام ننویس.`;

  let occasions = "";
  try {
    occasions = cleanText(await callGemini([{ text: prompt }], 0.2));
  } catch {
    occasions = "مناسبت‌ها در دسترس نیست.";
  }

  return [
    "📅 تقویم و مناسبت‌های فردا",
    "",
    `🇮🇷 شمسی: ${persianDate}`,
    `🌙 قمری: ${hijriDate}`,
    `🌍 میلادی: ${gregorianDate}`,
    "",
    `📌 مناسبت‌ها و وضعیت تقویم:`,
    occasions,
  ].join("\n");
}

async function rewriteWithGemini(text, isCaption = false) {
  const maxNote = isCaption
    ? "طول متن نهایی حداکثر ۷۵۰ کاراکتر باشد."
    : "متن کوتاه، روان، بدون تکرار و خوانا باشد.";

  const prompt = `تو سردبیر اختصاصی کانال تلگرامی «تعطیلی مدارس شیراز و فارس» هستی.
خبر زیر را برای انتشار اختصاصی در کانال ما بازنویسی کن و این قوانین را به شکل ۱۰۰٪ دقیق اجرا کن:
1. لحن رسمی، روان، دقیق و مناسب کانال خبری تلگرام باشد و از تکرار جملات مشابه جلوگیری کن.
2. تمام اطلاعات اصلی خبر شامل نام شهرها، شهرستان‌ها، تاریخ‌ها، مقاطع تحصیلی و جزئیات دقیقاً حفظ شود و هیچ اطلاعاتی از خودت اضافه نکن.
3. نام هر پیج اینستاگرام، کانال تلگرام، رسانه یا صفحه خبری دیگر را کاملاً حذف کن.
4. اگر در متن به اطلاع‌رسانی یا پیگیری خبر از طریق یک پیج یا کانال دیگر اشاره شده بود، حتماً آن را به «کانال تعطیلی مدارس شیراز و فارس» تغییر بده.
5. فقط نام نهادهای رسمی دولتی (مثل استانداری فارس، اداره کل آموزش و پرورش، هواشناسی، ستاد مدیریت بحران) را در صورت وجود حفظ کن.
6. از علامت‌های مارک‌داون مثل ستاره (**) یا هشتگ تیتر (##) استفاده نکن.
7. هیچ آیدی، لینک، امضا، سلام یا جمله اضافه‌ای ننویس؛ فقط و فقط خودِ متن خبر را برگردان.
8. ${maxNote}

متن خبر:
${text}`;

  return callGemini([{ text: prompt }], 0.35);
}

async function splitLevelsWithGemini(text) {
  const prompt = `متن خبری زیر را به صورت کاملاً مرتب و خط‌به‌خط بر اساس مقاطع تحصیلی (مانند ابتدایی، متوسطه اول، متوسطه دوم، مهدکودک‌ها و دانشگاه‌ها) و در صورت وجود بر اساس شهرها تفکیک و دسته‌بندی کن.
قوانین:
1. از ایموجی‌های تمیز مثل ▪️ و 📌 استفاده کن تا خواندن خبر در تلگرام خیلی سریع و راحت باشد.
2. هیچ اطلاعاتی از خودت اضافه نکن و فقط اطلاعات موجود در متن را مرتب کن.
3. از مارک‌داون (** یا ##) استفاده نکن و امضا یا سلام ننویس.

متن:
${text}`;

  return callGemini([{ text: prompt }], 0.2);
}

async function buildBreakingNews(rawNote) {
  const prompt = `از جمله کوتاه زیر یک پست «🚨 خبر فوری تعطیلی مدارس» رسمی، کوتاه، خوانا و استاندارد برای کانال تلگرامی «تعطیلی مدارس شیراز و فارس» بساز.
قوانین:
1. با تیتر «🚨 فوری | ...» شروع کن.
2. فقط بر اساس اطلاعات همین جمله بنویس و هیچ شهر یا جزئیاتی از خودت نساز.
3. از مارک‌داون (** یا ##) استفاده نکن و امضا ننویس.

جمله ورودی:
${rawNote}`;

  return callGemini([{ text: prompt }], 0.3);
}

async function extractTextFromPhoto(photos) {
  const bestPhoto = photos[photos.length - 1];
  const fileInfo = await tg("getFile", { file_id: bestPhoto.file_id });

  if (!fileInfo.ok || !fileInfo.result?.file_path) {
    throw new Error("دریافت فایل عکس از تلگرام ناموفق بود.");
  }

  const filePath = fileInfo.result.file_path;
  const imgRes = await fetch(`https://api.telegram.org/file/bot${BOT_TOKEN}/${filePath}`);
  if (!imgRes.ok) {
    throw new Error("دانلود عکس از سرور تلگرام ناموفق بود.");
  }

  const base64Image = Buffer.from(await imgRes.arrayBuffer()).toString("base64");
  const lowerPath = filePath.toLowerCase();
  const mimeType = lowerPath.endsWith(".png")
    ? "image/png"
    : lowerPath.endsWith(".webp")
    ? "image/webp"
    : "image/jpeg";

  const prompt = `تو سردبیر اختصاصی کانال تلگرامی «تعطیلی مدارس شیراز و فارس» هستی.
محتوای اصلی خبر داخل تصویر را بخوان و آن را به یک پست خبری مرتب، یکدست و اختصاصی برای کانال ما تبدیل کن.
قوانین:
1. اسم هر پیج اینستاگرام، کانال تلگرام، واترمارک روی عکس و نام رسانه‌های دیگر را کاملاً نادیده بگیر.
2. اگر داخل تصویر به پیگیری خبر از کانال دیگری اشاره شده بود، بنویس «از طریق کانال تعطیلی مدارس شیراز و فارس اطلاع‌رسانی می‌شود».
3. جملات تکراری را ادغام کن و تمام جزئیات واقعی (شهرها، تاریخ، مقاطع، ساعت) را دقیق حفظ کن.
4. از مارک‌داون (** یا ##) استفاده نکن و امضا ننویس.
5. اگر متن خبری در تصویر نبود، فقط بنویس: متنی در این تصویر پیدا نشد.`;

  return callGemini(
    [
      { text: prompt },
      { inlineData: { mimeType, data: base64Image } },
    ],
    0.2
  );
}

async function voiceToNewsPost(voiceObj) {
  const fileInfo = await tg("getFile", { file_id: voiceObj.file_id });
  if (!fileInfo.ok || !fileInfo.result?.file_path) {
    throw new Error("دریافت فایل ویس از تلگرام ناموفق بود.");
  }

  const filePath = fileInfo.result.file_path;
  const audioRes = await fetch(`https://api.telegram.org/file/bot${BOT_TOKEN}/${filePath}`);
  if (!audioRes.ok) {
    throw new Error("دانلود ویس از سرور تلگرام ناموفق بود.");
  }

  const base64Audio = Buffer.from(await audioRes.arrayBuffer()).toString("base64");
  const mimeType = voiceObj.mime_type || "audio/ogg";

  const prompt = `به این پیام صوتی فارسی با دقت گوش بده و محتوای آن را به یک پست خبری رسمی، کوتاه، روان و آماده انتشار برای کانال تلگرامی «تعطیلی مدارس شیراز و فارس» تبدیل کن.
قوانین:
1. تمام جزئیات گفته‌شده در صدا را دقیق حفظ کن و چیزی از خودت اضافه نکن.
2. لحن محاوره‌ای را به لحن خبری رسمی و خوانا تبدیل کن.
3. از مارک‌داون (** یا ##) استفاده نکن و امضا ننویس.`;

  return callGemini(
    [
      { text: prompt },
      { inlineData: { mimeType, data: base64Audio } },
    ],
    0.3
  );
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
  return Array.isArray(raw) ? raw : [raw];
}

async function fetchFarsAqiRaw() {
  const lats = FARS_CITIES.map((c) => c.lat).join(",");
  const lons = FARS_CITIES.map((c) => c.lon).join(",");
  const url = `https://air-quality-api.open-meteo.com/v1/air-quality?latitude=${lats}&longitude=${lons}&current=us_aqi,pm10,pm2_5&timezone=Asia%2FTehran`;

  const res = await fetch(url);
  if (!res.ok) throw new Error("سرور آلودگی هوا پاسخ نداد.");
  const raw = await res.json();
  return Array.isArray(raw) ? raw : [raw];
}

async function getFarsWeatherReport() {
  const list = await fetchFarsWeatherRaw();

  const todayFa = new Intl.DateTimeFormat("fa-IR-u-ca-persian", {
    weekday: "long",
    day: "numeric",
    month: "long",
    timeZone: "Asia/Tehran",
  }).format(new Date());

  const lines = [`🌤 وضعیت آب‌وهوای استان فارس`, `📅 ${todayFa}`, ""];

  FARS_CITIES.forEach((city, i) => {
    const item = list[i];
    if (!item?.current || !item?.daily) return;

    const status = weatherCodeToFa(item.current.weather_code);
    const now = fmtTemp(item.current.temperature_2m);
    const min = fmtTemp(item.daily.temperature_2m_min[0]);
    const max = fmtTemp(item.daily.temperature_2m_max[0]);
    const rainToday = item.daily.precipitation_probability_max?.[0] ?? 0;
    const rainTomorrow = item.daily.precipitation_probability_max?.[1] ?? 0;
    const maxRain = Math.max(rainToday, rainTomorrow);

    let line = `▪️ ${city.name}: ${status} | فعلی ${now} (${min} تا ${max})`;
    if (maxRain >= 15) {
      line += ` | 💧 بارش ${maxRain}٪`;
    }
    lines.push(line);
  });

  lines.push("", "📊 دماهای داخل پرانتز حداقل و حداکثر امروز است.");
  return lines.join("\n");
}

async function getFarsAqiReport() {
  const list = await fetchFarsAqiRaw();

  const todayFa = new Intl.DateTimeFormat("fa-IR-u-ca-persian", {
    weekday: "long",
    day: "numeric",
    month: "long",
    timeZone: "Asia/Tehran",
  }).format(new Date());

  const lines = [`🌫 وضعیت کیفیت و آلودگی هوای استان فارس`, `📅 ${todayFa}`, ""];

  FARS_CITIES.forEach((city, i) => {
    const item = list[i];
    const aqi = item?.current?.us_aqi;
    if (typeof aqi !== "number") return;

    lines.push(`▪️ ${city.name}: شاخص ${Math.round(aqi)} (${aqiToFa(aqi)})`);
  });

  lines.push("", "📊 شاخص بر اساس استاندارد جهانی AQI محاسبه شده است.");
  return lines.join("\n");
}

async function generateTomorrowAnalysis() {
  const [weatherList, aqiList] = await Promise.all([
    fetchFarsWeatherRaw(),
    fetchFarsAqiRaw(),
  ]);

  const tomorrowDate = new Date(Date.now() + 24 * 60 * 60 * 1000);
  const tomorrowFa = new Intl.DateTimeFormat("fa-IR-u-ca-persian", {
    weekday: "long",
    day: "numeric",
    month: "long",
    timeZone: "Asia/Tehran",
  }).format(tomorrowDate);

  const summaryLines = FARS_CITIES.map((city, i) => {
    const w = weatherList[i]?.daily;
    const a = aqiList[i]?.current;
    const minT = w ? Math.round(w.temperature_2m_min[1]) : "?";
    const maxT = w ? Math.round(w.temperature_2m_max[1]) : "?";
    const rain = w ? w.precipitation_probability_max[1] ?? 0 : 0;
    const cond = w ? weatherCodeToFa(w.weather_code[1]) : "";
    const aqi = typeof a?.us_aqi === "number" ? Math.round(a.us_aqi) : "?";
    return `${city.name}: ${cond}، دما ${minT} تا ${maxT} درجه، احتمال بارش ${rain}%، شاخص آلودگی هوا ${aqi}`;
  }).join("\n");

  const prompt = `تو سردبیر و تحلیل‌گر کانال خبری «تعطیلی مدارس شیراز و فارس» هستی.
بر اساس داده‌های واقعی زیر برای فردا (${tomorrowFa}) در استان فارس، یک «تحلیل کوتاه، منطقی و حرفه‌ای از احتمال تعطیلی مدارس فردا» بنویس:

داده‌های فردا:
${summaryLines}

قوانین:
1. واقع‌بینانه تحلیل کن؛ اگر هوا عادی است و آلودگی یا بارش شدید نیست، بگو احتمال تعطیلی پایین است و مبنا بر حضوری بودن است.
2. حتماً در پایان یادآوری کن که تصمیم نهایی بر عهده استانداری و آموزش و پرورش استان فارس است.
3. کوتاه (حداکثر ۶ تا ۸ خط)، روان و بدون مارک‌داون (** یا ##) و بدون امضا باشد.`;

  return callGemini([{ text: prompt }], 0.4);
}

function buildPollPreview(cmdText) {
  const body = cmdText.replace(/^\/poll\s*/i, "").trim();
  let question = "به نظرتون فردا مدارس استان فارس تعطیل می‌شه؟";
  let options = ["✅ بله، تعطیل می‌شه", "❌ نه، حضوریه", "🤔 فقط بعضی شهرها یا مقاطع"];

  if (body.includes("|")) {
    const parts = body
      .split("|")
      .map((s) => s.trim())
      .filter(Boolean);
    if (parts.length >= 3) {
      question = parts[0];
      options = parts.slice(1, 10);
    }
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
  const question = qLine ? qLine.replace(/^سوال:\s*/, "").trim() : "";
  const options = lines
    .filter((l) => /^\d+\.\s+/.test(l))
    .map((l) => l.replace(/^\d+\.\s+/, "").trim());
  return { question, options };
}

async function handlePublicReport(msg) {
  const userChatId = msg.chat.id;
  const userIdStr = String(msg.from?.id || userChatId);
  const textCmd = (msg.text || "").trim();

  if (bannedUsers.has(userIdStr)) {
    return;
  }

  if (textCmd === "/start") {
    await tg("sendMessage", {
      chat_id: userChatId,
      text:
        "سلام! به ربات رسمی کانال تعطیلی مدارس شیراز و فارس (@TatiliFars) خوش آمدید.\n\n" +
        "می‌توانید عکس، ویدیو یا گزارش وضعیت آب‌وهوا و مدارس شهر خود را همینجا بفرستید تا مستقیم برای ادمین ارسال شود و در صورت تایید در کانال منتشر گردد.",
    });
    return;
  }

  stats.reportsCount += 1;

  const senderName =
    [msg.from?.first_name, msg.from?.last_name].filter(Boolean).join(" ") || "کاربر";
  const senderUser = msg.from?.username ? ` (@${msg.from.username})` : "";
  const header =
    `📩 گزارش مردمی از ${senderName}${senderUser}\n` +
    `🆔 آیدی عددی: ${userIdStr}\n` +
    `💬 برای پاسخ مستقیم به کاربر، روی همین پیام ریپلای کن.`;

  await tg("sendMessage", {
    chat_id: ADMIN_ID,
    text: header,
    reply_markup: {
      inline_keyboard: [
        [{ text: "🚫 مسدود کردن فرستنده", callback_data: `ban:${userIdStr}` }],
      ],
    },
  });

  const rawText = msg.text || msg.caption || "";
  const entities = msg.entities || msg.caption_entities || [];
  const cleaned = cleanText(rawText, entities);

  if (msg.photo) {
    const fileId = msg.photo[msg.photo.length - 1].file_id;
    await tg("sendPhoto", {
      chat_id: ADMIN_ID,
      photo: fileId,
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
  } else if (msg.animation) {
    await tg("sendAnimation", {
      chat_id: ADMIN_ID,
      animation: msg.animation.file_id,
      caption: formatWithSignature(cleaned, 1020),
      reply_markup: buildKeyboard({ withBtn: true }),
    });
  } else if (msg.document) {
    await tg("sendDocument", {
      chat_id: ADMIN_ID,
      document: msg.document.file_id,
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
    await tg("forwardMessage", {
      chat_id: ADMIN_ID,
      from_chat_id: userChatId,
      message_id: msg.message_id,
    });
  }

  await tg("sendMessage", {
    chat_id: userChatId,
    text: "✅ گزارش شما با موفقیت برای ادمین ارسال شد. ممنون از همراهی شما!",
  });
}

exports.handler = async (event) => {
  // رندر صفحه HTML پوستر گرافیکی
  if (event.httpMethod === "GET") {
    const q = event.queryStringParameters || {};
    if (q.poster === "1" && q.t) {
      let decoded = "";
      try {
        decoded = Buffer.from(q.t, "base64url").toString("utf8");
      } catch {
        decoded = "تعطیلی مدارس شیراز و فارس";
      }
      return {
        statusCode: 200,
        headers: { "Content-Type": "text/html; charset=utf-8" },
        body: renderPosterHtml(q.theme || "dark", decoded),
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
        return { statusCode: 200, body: "OK" };
      }

      const data = cb.data || "";
      const chatId = cb.message.chat.id;
      const messageId = cb.message.message_id;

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

      // انتخاب قالب آماده متنی
      if (data.startsWith("tpl:")) {
        const tplId = data.split(":")[1];
        const tplText = TEMPLATES[tplId];
        if (tplText) {
          await tg("sendMessage", {
            chat_id: chatId,
            text: formatWithSignature(tplText, 4090),
            disable_web_page_preview: true,
            reply_markup: buildKeyboard({ withBtn: true }),
          });
          await tg("answerCallbackQuery", { callback_query_id: cb.id, text: "✅ قالب آماده شد" });
        }
        return { statusCode: 200, body: "OK" };
      }

      // مسدود کردن فرستنده
      if (data.startsWith("ban:")) {
        const targetId = data.split(":")[1];
        bannedUsers.add(targetId);
        await tg("editMessageReplyMarkup", {
          chat_id: chatId,
          message_id: messageId,
          reply_markup: {
            inline_keyboard: [[{ text: "🔓 رفع مسدودیت کاربر", callback_data: `unban:${targetId}` }]],
          },
        });
        await tg("answerCallbackQuery", { callback_query_id: cb.id, text: `🚫 کاربر ${targetId} مسدود شد.` });
        return { statusCode: 200, body: "OK" };
      }

      // رفع مسدودیت
      if (data.startsWith("unban:")) {
        const targetId = data.split(":")[1];
        bannedUsers.delete(targetId);
        await tg("editMessageReplyMarkup", {
          chat_id: chatId,
          message_id: messageId,
          reply_markup: {
            inline_keyboard: [[{ text: "🚫 مسدود کردن فرستنده", callback_data: `ban:${targetId}` }]],
          },
        });
        await tg("answerCallbackQuery", { callback_query_id: cb.id, text: `✅ مسدودیت کاربر ${targetId} برداشته شد.` });
        return { statusCode: 200, body: "OK" };
      }

      // تولید پوستر گرافیکی با ۳ تم
      if (data.startsWith("poster:")) {
        const theme = data.split(":")[1];
        const bodyText = stripSignature(cb.message.text || cb.message.caption || "");
        if (!bodyText) {
          await tg("answerCallbackQuery", {
            callback_query_id: cb.id,
            text: "متنی برای ساخت پوستر وجود ندارد!",
            show_alert: true,
          });
          return { statusCode: 200, body: "OK" };
        }

        await tg("answerCallbackQuery", {
          callback_query_id: cb.id,
          text: "🖼️ در حال ساخت پوستر گرافیکی...",
        });

        const encoded = Buffer.from(bodyText.slice(0, 420), "utf8").toString("base64url");
        const posterPageUrl = `${baseUrl}?poster=1&theme=${theme}&t=${encoded}`;
        const screenshotUrl = `https://image.thum.io/get/width/1080/crop/1080/wait/2/noanimate/${posterPageUrl}`;

        stats.postersCount += 1;
        const photoRes = await tg("sendPhoto", {
          chat_id: chatId,
          photo: screenshotUrl,
          caption: formatWithSignature(bodyText.slice(0, 800), 1020),
          reply_markup: buildKeyboard({ withBtn: true, isPhoto: false }),
        });

        if (!photoRes.ok) {
          await tg("sendMessage", {
            chat_id: chatId,
            text: "🖼️ پوستر آماده است؛ برای مشاهده و ذخیره با کیفیت اصلی روی دکمه زیر بزن:",
            reply_markup: {
              inline_keyboard: [[{ text: "🎨 باز کردن پوستر گرافیکی", url: posterPageUrl }]],
            },
          });
        }
        return { statusCode: 200, body: "OK" };
      }

      // انتشار نظرسنجی
      if (data.startsWith("pollpub:")) {
        const silent = data === "pollpub:1";
        const { question, options } = parsePollPreview(cb.message.text);

        if (!question || options.length < 2) {
          await tg("answerCallbackQuery", {
            callback_query_id: cb.id,
            text: "ساختار نظرسنجی معتبر نیست!",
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
            reply_markup: {
              inline_keyboard: [[{ text: "📊 نظرسنجی در کانال منتشر شد", callback_data: "noop" }]],
            },
          });
          await tg("answerCallbackQuery", { callback_query_id: cb.id, text: "✅ نظرسنجی منتشر شد!" });
        } else {
          await tg("answerCallbackQuery", {
            callback_query_id: cb.id,
            text: `خطا: ${res.description || ""}`,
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

      // ارسال و سنجاق خودکار در کانال
      if (data.startsWith("pubpin:")) {
        const withBtn = data.split(":")[1] === "1";
        const copyBody = {
          chat_id: CHANNEL_ID,
          from_chat_id: chatId,
          message_id: messageId,
          disable_notification: false,
        };
        const rm = getPublishReplyMarkup(messageId, withBtn);
        if (rm) copyBody.reply_markup = rm;

        const res = await tg("copyMessage", copyBody);
        if (res.ok && res.result?.message_id) {
          stats.published += 1;
          rememberNews(cb.message.text || cb.message.caption || "");
          await tg("pinChatMessage", {
            chat_id: CHANNEL_ID,
            message_id: res.result.message_id,
            disable_notification: false,
          });
          await tg("editMessageReplyMarkup", {
            chat_id: chatId,
            message_id: messageId,
            reply_markup: {
              inline_keyboard: [[{ text: "📌 در کانال منتشر و سنجاق شد", callback_data: "noop" }]],
            },
          });
          await tg("answerCallbackQuery", { callback_query_id: cb.id, text: "📌 منتشر و سنجاق شد!" });
        } else {
          await tg("answerCallbackQuery", {
            callback_query_id: cb.id,
            text: `خطا: ${res.description || "دسترسی ادمین و Pin را چک کن"}`,
            show_alert: true,
          });
        }
        return { statusCode: 200, body: "OK" };
      }

      // ارسال هم‌زمان به هر دو کانال (اصلی + بکاپ)
      if (data.startsWith("pubboth:")) {
        if (!BACKUP_CHANNEL_ID) {
          await tg("answerCallbackQuery", {
            callback_query_id: cb.id,
            text: "متغیر BACKUP_CHANNEL_ID در نتلیفای تنظیم نشده است!",
            show_alert: true,
          });
          return { statusCode: 200, body: "OK" };
        }

        const withBtn = data.split(":")[1] === "1";
        const rm = getPublishReplyMarkup(messageId, withBtn);

        const bodyMain = { chat_id: CHANNEL_ID, from_chat_id: chatId, message_id: messageId };
        const bodyBackup = { chat_id: BACKUP_CHANNEL_ID, from_chat_id: chatId, message_id: messageId };
        if (rm) {
          bodyMain.reply_markup = rm;
          bodyBackup.reply_markup = rm;
        }

        const [res1, res2] = await Promise.all([
          tg("copyMessage", bodyMain),
          tg("copyMessage", bodyBackup),
        ]);

        if (res1.ok || res2.ok) {
          stats.published += 1;
          rememberNews(cb.message.text || cb.message.caption || "");
          await tg("editMessageReplyMarkup", {
            chat_id: chatId,
            message_id: messageId,
            reply_markup: {
              inline_keyboard: [[{ text: "📢 در هر دو کانال منتشر شد", callback_data: "noop" }]],
            },
          });
          await tg("answerCallbackQuery", {
            callback_query_id: cb.id,
            text: `✅ اصلی: ${res1.ok ? "موفق" : "خطا"} | بکاپ: ${res2.ok ? "موفق" : "خطا"}`,
          });
        } else {
          await tg("answerCallbackQuery", {
            callback_query_id: cb.id,
            text: "خطا در ارسال به هر دو کانال!",
            show_alert: true,
          });
        }
        return { statusCode: 200, body: "OK" };
      }

      // ارسال معمولی یا بی‌صدا
      if (data.startsWith("pub:")) {
        const [, silentStr, bStr] = data.split(":");
        const silent = silentStr === "1";
        const withBtn = bStr === "1";

        const copyBody = {
          chat_id: CHANNEL_ID,
          from_chat_id: chatId,
          message_id: messageId,
          disable_notification: silent,
        };
        const rm = getPublishReplyMarkup(messageId, withBtn);
        if (rm) copyBody.reply_markup = rm;

        const res = await tg("copyMessage", copyBody);

        if (res.ok) {
          stats.published += 1;
          rememberNews(cb.message.text || cb.message.caption || "");
          await tg("editMessageReplyMarkup", {
            chat_id: chatId,
            message_id: messageId,
            reply_markup: {
              inline_keyboard: [
                [
                  {
                    text: silent ? "🔕 در کانال منتشر شد (بی‌صدا)" : "✅ در کانال منتشر شد",
                    callback_data: "noop",
                  },
                ],
              ],
            },
          });
          await tg("answerCallbackQuery", { callback_query_id: cb.id, text: "✅ با موفقیت در کانال منتشر شد!" });
        } else {
          await tg("answerCallbackQuery", {
            callback_query_id: cb.id,
            text: `خطا: ${res.description || "دسترسی ادمین را چک کن"}`,
            show_alert: true,
          });
        }
        return { statusCode: 200, body: "OK" };
      }

      // تفکیک خودکار مقاطع تحصیلی
      if (data.startsWith("split:")) {
        const [, bStr, pStr] = data.split(":");
        const withBtn = bStr === "1";
        const isPhoto = pStr === "1";
        const isCaption = !cb.message.text && typeof cb.message.caption === "string";
        const bodyText = stripSignature(isCaption ? cb.message.caption : cb.message.text || "");

        if (!bodyText) {
          await tg("answerCallbackQuery", { callback_query_id: cb.id, text: "متنی وجود ندارد!", show_alert: true });
          return { statusCode: 200, body: "OK" };
        }

        await tg("answerCallbackQuery", { callback_query_id: cb.id, text: "🎯 در حال تفکیک مقاطع..." });

        try {
          const splitted = cleanText(await splitLevelsWithGemini(bodyText));
          const finalOutput = formatWithSignature(splitted, isCaption ? 1020 : 4090);

          if (isCaption) {
            await tg("editMessageCaption", {
              chat_id: chatId,
              message_id: messageId,
              caption: finalOutput,
              reply_markup: buildKeyboard({ withBtn, isRewritten: true, isPhoto }),
            });
          } else {
            await tg("editMessageText", {
              chat_id: chatId,
              message_id: messageId,
              text: finalOutput,
              disable_web_page_preview: true,
              reply_markup: buildKeyboard({ withBtn, isRewritten: true, isPhoto }),
            });
          }
        } catch (err) {
          await tg("sendMessage", { chat_id: chatId, text: `⚠️ خطا در تفکیک مقاطع:\n${err.message}` });
        }
        return { statusCode: 200, body: "OK" };
      }

      if (data.startsWith("ocr:")) {
        const [, bStr, rStr] = data.split(":");
        const withBtn = bStr === "1";
        const isRewritten = rStr === "1";

        if (!cb.message.photo?.length) {
          await tg("answerCallbackQuery", { callback_query_id: cb.id, text: "عکسی پیدا نشد!", show_alert: true });
          return { statusCode: 200, body: "OK" };
        }

        await tg("answerCallbackQuery", { callback_query_id: cb.id, text: "📸 در حال خواندن متن عکس..." });

        try {
          stats.ocrCount += 1;
          const extracted = cleanText(await extractTextFromPhoto(cb.message.photo));
          const finalPost = formatWithSignature(extracted, 4090);

          await tg("sendMessage", {
            chat_id: chatId,
            text: finalPost,
            reply_to_message_id: messageId,
            disable_web_page_preview: true,
            reply_markup: buildKeyboard({ withBtn, isRewritten: false, isPhoto: false }),
          });
        } catch (err) {
          await tg("sendMessage", { chat_id: chatId, text: `⚠️ خطا در OCR:\n${err.message}` });
        } finally {
          await tg("editMessageReplyMarkup", {
            chat_id: chatId,
            message_id: messageId,
            reply_markup: buildKeyboard({ withBtn, isRewritten, isPhoto: true }),
          });
        }
        return { statusCode: 200, body: "OK" };
      }

      if (data.startsWith("ai:")) {
        const [, bStr, pStr] = data.split(":");
        const withBtn = bStr === "1";
        const isPhoto = pStr === "1";
        const isCaption = !cb.message.text && typeof cb.message.caption === "string";
        const bodyText = stripSignature(isCaption ? cb.message.caption : cb.message.text || "");

        if (!bodyText) {
          await tg("answerCallbackQuery", {
            callback_query_id: cb.id,
            text: "متنی برای بازنویسی وجود ندارد!",
            show_alert: true,
          });
          return { statusCode: 200, body: "OK" };
        }

        await tg("answerCallbackQuery", { callback_query_id: cb.id, text: "✨ در حال بازنویسی با AI..." });

        try {
          stats.aiRewrites += 1;
          const rewritten = cleanText(await rewriteWithGemini(bodyText, isCaption));
          const finalOutput = formatWithSignature(rewritten, isCaption ? 1020 : 4090);

          if (isCaption) {
            await tg("editMessageCaption", {
              chat_id: chatId,
              message_id: messageId,
              caption: finalOutput,
              reply_markup: buildKeyboard({ withBtn, isRewritten: true, isPhoto }),
            });
          } else {
            await tg("editMessageText", {
              chat_id: chatId,
              message_id: messageId,
              text: finalOutput,
              disable_web_page_preview: true,
              reply_markup: buildKeyboard({ withBtn, isRewritten: true, isPhoto }),
            });
          }
        } catch (err) {
          await tg("sendMessage", { chat_id: chatId, text: `⚠️ خطا در بازنویسی:\n${err.message}` });
        }
        return { statusCode: 200, body: "OK" };
      }

      return { statusCode: 200, body: "OK" };
    }

    // 2. مدیریت پیام‌های ورودی
    const msg = update.message;
    if (!msg) return { statusCode: 200, body: "OK" };

    // گزارش مردمی از کاربران عادی
    if (String(msg.chat.id) !== String(ADMIN_ID)) {
      if (msg.chat.type === "private") {
        await handlePublicReport(msg);
      }
      return { statusCode: 200, body: "OK" };
    }

    const chatId = msg.chat.id;
    const textCmd = (msg.text || "").trim();

    // پاسخ مستقیم ادمین به گزارش مردمی یا ویرایش پیش‌نویس با ریپلای
    if (msg.reply_to_message && textCmd && !textCmd.startsWith("/")) {
      const repliedText = msg.reply_to_message.text || "";

      // الف) پاسخ مستقیم به کاربر گزارش مردمی
      const reportMatch = repliedText.match(/آیدی عددی:\s*(\d+)/);
      if (reportMatch) {
        const targetUserId = reportMatch[1];
        const sendRes = await tg("sendMessage", {
          chat_id: targetUserId,
          text: `💬 پاسخ ادمین تعطیلی مدارس شیراز و فارس:\n\n${textCmd}`,
        });
        await tg("sendMessage", {
          chat_id: chatId,
          text: sendRes.ok ? "✅ پاسخ شما مستقیم برای کاربر ارسال شد." : "⚠️ ارسال پاسخ به کاربر ناموفق بود.",
        });
        return { statusCode: 200, body: "OK" };
      }

      // ب) ویرایش سریع پیش‌نویس ربات با ریپلای
      if (msg.reply_to_message.from?.is_bot && repliedText.includes(SIGNATURE)) {
        const edited = formatWithSignature(cleanText(textCmd), 4090);
        await tg("editMessageText", {
          chat_id: chatId,
          message_id: msg.reply_to_message.message_id,
          text: edited,
          disable_web_page_preview: true,
          reply_markup: buildKeyboard({ withBtn: true }),
        });
        await tg("sendMessage", {
          chat_id: chatId,
          text: "✏️ متن پیش‌نویس با موفقیت ویرایش شد.",
        });
        return { statusCode: 200, body: "OK" };
      }
    }

    // افزودن دکمه شیشه‌ای سفارشی روی پیش‌نویس با ریپلای: /btn متن دکمه | https://...
    if (textCmd.startsWith("/btn")) {
      const rawBtn = textCmd.replace(/^\/btn\s*/i, "").trim();
      const parts = rawBtn.split("|").map((s) => s.trim());
      if (!msg.reply_to_message || parts.length < 2 || !/^https?:\/\//i.test(parts[1])) {
        await tg("sendMessage", {
          chat_id: chatId,
          text: "⚠️ روی پیش‌نویس خبر ریپلای کن و این‌طوری بفرست:\n`/btn مشاهده جزئیات | https://example.com`",
        });
        return { statusCode: 200, body: "OK" };
      }
      customButtonsMap.set(msg.reply_to_message.message_id, { text: parts[0], url: parts[1] });
      await tg("sendMessage", {
        chat_id: chatId,
        text: `🔗 دکمه سفارشی «${parts[0]}» روی این پیش‌نویس ثبت شد و هنگام انتشار زیر پست نمایش داده می‌شود.`,
      });
      return { statusCode: 200, body: "OK" };
    }

    if (textCmd === "/start") {
      await tg("sendMessage", {
        chat_id: chatId,
        text:
          "سلام! ربات پیشرفته مدیریت @TatiliFars آماده است.\n\n" +
          "دستورات اصلی:\n" +
          "• ⚡ خبر فوری تعطیلی: /fori متن کوتاه\n" +
          "• 📝 قالب‌های آماده متنی: /template\n" +
          "• 🌤 هواشناسی فارس: /hava\n" +
          "• 🌫 آلودگی هوای فارس: /aqi\n" +
          "• 🔮 تحلیل احتمال تعطیلی فردا: /tahlil\n" +
          "• 📅 تقویم و مناسبت‌های فردا: /taghvim\n" +
          "• 📊 نظرسنجی فوری: /poll\n" +
          "• 📈 آمار عملکرد ربات: /amar\n" +
          "• 🛠 سلامت کلیدهای API: /status\n" +
          "• 🚫 مسدود/آزاد کردن: /ban و /unban\n" +
          "• 🔗 دکمه لینک سفارشی: ریپلای `/btn متن | لینک`\n" +
          "• ✏️ ویرایش سریع: روی پیش‌نویس ریپلای کن و متن جدید بفرست",
      });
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
          text: "⚡ نمونه استفاده:\n`/fori فردا مدارس ابتدایی شیراز و مرودشت به علت برودت هوا غیرحضوری شد`",
        });
        return { statusCode: 200, body: "OK" };
      }
      const waitMsg = await tg("sendMessage", { chat_id: chatId, text: "⚡ در حال ساخت خبر فوری..." });
      try {
        const post = cleanText(await buildBreakingNews(note));
        await tg("editMessageText", {
          chat_id: chatId,
          message_id: waitMsg.result.message_id,
          text: formatWithSignature(post, 4090),
          disable_web_page_preview: true,
          reply_markup: buildKeyboard({ withBtn: true }),
        });
      } catch (err) {
        await tg("editMessageText", {
          chat_id: chatId,
          message_id: waitMsg.result.message_id,
          text: `⚠️ خطا:\n${err.message}`,
        });
      }
      return { statusCode: 200, body: "OK" };
    }

    if (textCmd === "/amar") {
      const uptimeMin = Math.max(1, Math.round((Date.now() - stats.startedAt.getTime()) / 60000));
      await tg("sendMessage", {
        chat_id: chatId,
        text:
          "📊 آمار عملکرد ربات (از آخرین شروع سرور):\n\n" +
          `⏱ مدت فعالیت: ${uptimeMin} دقیقه\n` +
          `✅ پست‌های منتشرشده: ${stats.published}\n` +
          `✨ بازنویسی با AI: ${stats.aiRewrites}\n` +
          `📸 خواندن متن عکس (OCR): ${stats.ocrCount}\n` +
          `🎙 تبدیل ویس به خبر: ${stats.voiceCount}\n` +
          `🖼️ پوسترهای ساخته‌شده: ${stats.postersCount}\n` +
          `📩 گزارش‌های مردمی دریافتی: ${stats.reportsCount}\n` +
          `🚫 کاربران مسدودشده: ${bannedUsers.size}`,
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
        await tg("sendMessage", { chat_id: chatId, text: "⚠️ روی هدر گزارش ریپلای کن و بزن `/ban` یا آیدی عددی بفرست." });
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
        await tg("sendMessage", { chat_id: chatId, text: "⚠️ روی پیام کاربر ریپلای کن و بزن `/unban`." });
        return { statusCode: 200, body: "OK" };
      }
      bannedUsers.delete(targetId);
      await tg("sendMessage", { chat_id: chatId, text: `✅ مسدودیت کاربر ${targetId} برداشته شد.` });
      return { statusCode: 200, body: "OK" };
    }

    if (textCmd === "/status") {
      const waitMsg = await tg("sendMessage", { chat_id: chatId, text: "🔍 در حال تست کلیدهای API..." });
      const statusText = await checkSystemStatus();
      await tg("editMessageText", {
        chat_id: chatId,
        message_id: waitMsg.result.message_id,
        text: statusText,
      });
      return { statusCode: 200, body: "OK" };
    }

    if (textCmd === "/taghvim") {
      const waitMsg = await tg("sendMessage", { chat_id: chatId, text: "📅 در حال دریافت تقویم فردا..." });
      try {
        const calText = await getTomorrowCalendarReport();
        await tg("editMessageText", {
          chat_id: chatId,
          message_id: waitMsg.result.message_id,
          text: formatWithSignature(calText, 4090),
          disable_web_page_preview: true,
          reply_markup: buildKeyboard({ withBtn: true }),
        });
      } catch (err) {
        await tg("editMessageText", {
          chat_id: chatId,
          message_id: waitMsg.result.message_id,
          text: `⚠️ خطا در دریافت تقویم:\n${err.message}`,
        });
      }
      return { statusCode: 200, body: "OK" };
    }

    if (textCmd === "/hava" || textCmd === "/weather") {
      try {
        const report = await getFarsWeatherReport();
        await tg("sendMessage", {
          chat_id: chatId,
          text: formatWithSignature(report, 4090),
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
        const report = await getFarsAqiReport();
        await tg("sendMessage", {
          chat_id: chatId,
          text: formatWithSignature(report, 4090),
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
      try {
        const analysis = cleanText(await generateTomorrowAnalysis());
        await tg("editMessageText", {
          chat_id: chatId,
          message_id: waitMsg.result.message_id,
          text: formatWithSignature(analysis, 4090),
          disable_web_page_preview: true,
          reply_markup: buildKeyboard({ withBtn: true }),
        });
      } catch (err) {
        await tg("editMessageText", {
          chat_id: chatId,
          message_id: waitMsg.result.message_id,
          text: `⚠️ خطا در تحلیل:\n${err.message}`,
        });
      }
      return { statusCode: 200, body: "OK" };
    }

    if (textCmd === "/poll" || textCmd.startsWith("/poll ")) {
      const preview = buildPollPreview(textCmd);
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

    if (msg.voice) {
      stats.voiceCount += 1;
      const waitMsg = await tg("sendMessage", {
        chat_id: chatId,
        text: "🎙 در حال گوش دادن به ویس و تبدیل به خبر...",
        reply_to_message_id: msg.message_id,
      });

      try {
        const newsText = cleanText(await voiceToNewsPost(msg.voice));
        await tg("editMessageText", {
          chat_id: chatId,
          message_id: waitMsg.result.message_id,
          text: formatWithSignature(newsText, 4090),
          disable_web_page_preview: true,
          reply_markup: buildKeyboard({ withBtn: true }),
        });
      } catch (err) {
        await tg("editMessageText", {
          chat_id: chatId,
          message_id: waitMsg.result.message_id,
          text: `⚠️ خطا در تبدیل ویس:\n${err.message}`,
        });
      }
      return { statusCode: 200, body: "OK" };
    }

    const rawText = msg.text || msg.caption || "";
    const entities = msg.entities || msg.caption_entities || [];
    const cleaned = cleanText(rawText, entities);

    if (cleaned && isDuplicateNews(cleaned)) {
      await tg("sendMessage", {
        chat_id: chatId,
        text: "⚠️ هشدار تکراری بودن: متنی بسیار شبیه این خبر اخیراً در کانال منتشر شده است!",
      });
    }

    if (msg.photo) {
      const fileId = msg.photo[msg.photo.length - 1].file_id;
      await tg("sendPhoto", {
        chat_id: chatId,
        photo: fileId,
        caption: formatWithSignature(cleaned, 1020),
        reply_markup: buildKeyboard({ withBtn: true, isRewritten: false, isPhoto: true }),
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
