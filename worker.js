javascript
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

const RSS_FEEDS = [
  { name: "ایرنا", url: "https://www.irna.ir/rss" },
  { name: "ایسنا", url: "https://www.isna.ir/rss" },
  { name: "مهر", url: "https://www.mehrnews.com/rss" },
  { name: "تسنیم", url: "https://www.tasnimnews.com/fa/rss/feed/0/8/0/%D8%A2%D8%AE%D8%B1%DB%8C%D9%86-%D8%A7%D8%AE%D8%A8%D8%A7%D8%B1" },
];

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

let memModelKey = "lite";
let memAiChatMode = false;
let memSleepMode = false;
let memEmergencyMode = false;
let memMergeBuffer = [];
const recentNewsHashes = [];
const seenMonitorPosts = new Set();
const publishedChannelMsgMap = new Map();
const memIntruderRate = new Map();

const stats = {
  startedAt: Date.now(),
  published: 0,
  aiRewrites: 0,
  ocrCount: 0,
  postersCount: 0,
  autoFound: 0,
};

// --- ابزارهای عمومی، Timeout، تبدیل اعداد و پارس ساعت و تاریخ چندروزه ---
async function fetchWithTimeout(url, options = {}, timeoutMs = 10000) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...options, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

function toEnglishDigits(str) {
  return String(str || "")
    .replace(/[۰-۹]/g, (d) => "۰۱۲۳۴۵۶۷۸۹".indexOf(d))
    .replace(/[٠-٩]/g, (d) => "٠١٢٣٤٥٦٧٨٩".indexOf(d));
}

function parseUserTime(input) {
  const clean = toEnglishDigits(input).trim().toLowerCase();
  const m = clean.match(/^(\d{1,2}):(\d{2})\s*(am|pm|ق\.ظ|ب\.ظ|صبح|شب)?$/i);
  if (!m) return null;

  let hour = Number(m[1]);
  const minute = Number(m[2]);
  const period = (m[3] || "").toLowerCase();

  if (minute < 0 || minute > 59) return null;

  if (period) {
    if (hour < 1 || hour > 12) return null;
    const isPM = period === "pm" || period === "ب.ظ" || period === "شب";
    if (isPM && hour !== 12) hour += 12;
    if (!isPM && hour === 12) hour = 0;
  } else {
    if (hour < 0 || hour > 23) return null;
  }

  return { hour, minute };
}

function formatDualTime(hour, minute) {
  const h24 = String(hour).padStart(2, "0");
  const minStr = String(minute).padStart(2, "0");
  const ampm = hour >= 12 ? "PM" : "AM";
  const h12Num = hour % 12 === 0 ? 12 : hour % 12;
  const h12 = String(h12Num).padStart(2, "0");
  return `${h24}:${minStr} (${h12}:${minStr} ${ampm})`;
}

// محاسبه دقیق timestamp هدف با ثانیه صفر (:00) و پشتیبانی از تعداد روز دلخواه
function computeExactTargetTs(targetH, targetM, daysOffset = null) {
  const nowFloorMin = Math.floor(Date.now() / 60000) * 60000;
  const { hour: nowH, minute: nowM } = getTehranTimeParts(new Date(nowFloorMin));
  let diffMins = targetH * 60 + targetM - (nowH * 60 + nowM);
  if (daysOffset !== null) {
    diffMins += daysOffset * 24 * 60;
    if (daysOffset === 0 && diffMins <= 0) return null;
    if (diffMins <= 0) diffMins += 24 * 60;
  } else {
    if (diffMins <= 0) diffMins += 24 * 60;
  }
  return nowFloorMin + diffMins * 60 * 1000;
}

function getTehranWeekdayIndex(date = new Date()) {
  const wd = new Intl.DateTimeFormat("en-US", { timeZone: "Asia/Tehran", weekday: "short" }).format(date);
  return { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 }[wd] ?? 0;
}

function parseScheduleDateTime(input) {
  const clean = toEnglishDigits(input).trim().replace(/\u200c/g, " ");
  let daysOffset = null;
  let timePart = clean;

  const plusMatch = clean.match(/^\+(\d{1,2})\s+(.+)$/);
  if (plusMatch) {
    daysOffset = Number(plusMatch[1]);
    timePart = plusMatch[2].trim();
  } else if (/^امروز\s+/.test(clean)) {
    daysOffset = 0;
    timePart = clean.replace(/^امروز\s+/, "").trim();
  } else if (/^فردا\s+/.test(clean)) {
    daysOffset = 1;
    timePart = clean.replace(/^فردا\s+/, "").trim();
  } else if (/^پس\s*فردا\s+/.test(clean)) {
    daysOffset = 2;
    timePart = clean.replace(/^پس\s*فردا\s+/, "").trim();
  } else {
    const weekdayPatterns = [
      { re: /^یک\s*شنبه\s+/, idx: 0 },
      { re: /^دو\s*شنبه\s+/, idx: 1 },
      { re: /^سه\s*شنبه\s+/, idx: 2 },
      { re: /^چهار\s*شنبه\s+/, idx: 3 },
      { re: /^پنج\s*شنبه\s+/, idx: 4 },
      { re: /^جمعه\s+/, idx: 5 },
      { re: /^شنبه\s+/, idx: 6 },
    ];
    for (const wp of weekdayPatterns) {
      if (wp.re.test(clean)) {
        timePart = clean.replace(wp.re, "").trim();
        const parsedTime = parseUserTime(timePart);
        if (!parsedTime) return null;
        const curWd = getTehranWeekdayIndex();
        let diffDays = (wp.idx - curWd + 7) % 7;
        const { hour: nowH, minute: nowM } = getTehranTimeParts();
        if (diffDays === 0 && parsedTime.hour * 60 + parsedTime.minute <= nowH * 60 + nowM) {
          diffDays = 7;
        }
        return {
          hour: parsedTime.hour,
          minute: parsedTime.minute,
          targetTs: computeExactTargetTs(parsedTime.hour, parsedTime.minute, diffDays),
        };
      }
    }
  }

  const parsedTime = parseUserTime(timePart);
  if (!parsedTime) return null;
  const targetTs = computeExactTargetTs(parsedTime.hour, parsedTime.minute, daysOffset);
  if (targetTs === null) return { error: "past_today" };
  return {
    hour: parsedTime.hour,
    minute: parsedTime.minute,
    targetTs,
  };
}

function sleepMs(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

// --- ابزارهای امنیتی ---
function timingSafeEqual(a, b) {
  if (typeof a !== "string" || typeof b !== "string" || a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

async function signWatermarkUrl(secret, fp, exp) {
  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"]
  );
  const sigBuf = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(`${fp}:${exp}`));
  return arrayBufferToBase64(sigBuf).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

async function handleUnauthorizedAccess(env, cfg, fromUser, actionDesc = "") {
  if (!fromUser || !fromUser.id) return;
  const uid = String(fromUser.id);
  if (uid === cfg.ADMIN_ID) return;

  if (env.BOT_KV) {
    try {
      const blocked = await env.BOT_KV.get(`ban:${uid}`);
      if (blocked === "1") return;

      const rateKey = `rate:${uid}`;
      const count = Number((await env.BOT_KV.get(rateKey)) || "0") + 1;
      if (count > 2) {
        await env.BOT_KV.put(`ban:${uid}`, "1", { expirationTtl: 86400 * 7 });
        await tg(cfg, "sendMessage", {
          chat_id: cfg.ADMIN_ID,
          text: `🚫 [مسدودسازی خودکار اسپمر]\nکاربر زیر به دلیل ارسال پیام مکرر به مدت ۷ روز در لیست سیاه قرار گرفت:\n👤 نام: ${fromUser.first_name || ""} ${fromUser.last_name || ""}\n🆔 آیدی عددی: ${uid}\n🔗 یوزرنیم: ${fromUser.username ? "@" + fromUser.username : "ندارد"}`,
        });
        return;
      }
      await env.BOT_KV.put(rateKey, String(count), { expirationTtl: 60 });
    } catch (e) {
      console.error("KV rate error:", e);
    }
  } else {
    const now = Date.now();
    const rec = memIntruderRate.get(uid) || { count: 0, ts: now };
    if (now - rec.ts > 60000) {
      rec.count = 1;
      rec.ts = now;
    } else {
      rec.count += 1;
    }
    memIntruderRate.set(uid, rec);
    if (rec.count > 2) return;
  }

  const fullName = [fromUser.first_name, fromUser.last_name].filter(Boolean).join(" ") || "نامشخص";
  const username = fromUser.username ? `@${fromUser.username}` : "ندارد";
  await tg(cfg, "sendMessage", {
    chat_id: cfg.ADMIN_ID,
    text: `🛡 [هشدار امنیتی - تلاش برای دسترسی]\nیک کاربر ناشناس به ربات پیام داد (ربات در حالت سکوت کامل پاسخ نداد):\n\n👤 نام: ${fullName}\n🔗 یوزرنیم: ${username}\n🆔 آیدی عددی: ${uid}\n📝 محتوا: ${actionDesc.slice(0, 300) || "بدون متن"}`,
  });
}

// --- ابزارهای زمان تهران، تاریخ شمسی و Base64 ---
function getTehranTimeParts(date = new Date()) {
  const fmt = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Tehran",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  });
  const parts = Object.fromEntries(fmt.formatToParts(date).map((p) => [p.type, p.value]));
  const hour = Number(parts.hour) % 24;
  const minute = Number(parts.minute);
  const dateKey = `${parts.year}-${parts.month}-${parts.day}`;
  return { hour, minute, dateKey };
}

function getScheduleDayLabel(targetTs) {
  const todayKey = getTehranTimeParts(new Date()).dateKey;
  const targetKey = getTehranTimeParts(new Date(targetTs)).dateKey;
  if (targetKey === todayKey) return "امروز";
  const tomorrowKey = getTehranTimeParts(new Date(Date.now() + 86400 * 1000)).dateKey;
  if (targetKey === tomorrowKey) return "فردا";
  return new Intl.DateTimeFormat("fa-IR-u-ca-persian", {
    weekday: "long",
    day: "numeric",
    month: "long",
    timeZone: "Asia/Tehran",
  }).format(new Date(targetTs));
}

function getPersianDateContext() {
  const now = new Date();
  const fmt = new Intl.DateTimeFormat("fa-IR-u-ca-persian", {
    weekday: "long",
    year: "numeric",
    month: "long",
    day: "numeric",
    timeZone: "Asia/Tehran",
  });
  return `تاریخ دقیق امروز به وقت ایران: ${fmt.format(now)}`;
}

function isQuietHours() {
  const { hour, minute } = getTehranTimeParts();
  const mins = hour * 60 + minute;
  return mins >= 60 && mins < 330; // 01:00 تا 05:30 بامداد
}

function arrayBufferToBase64(buffer) {
  const bytes = new Uint8Array(buffer);
  let binary = "";
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(binary);
}

function utf8ToBase64Url(str) {
  const bytes = new TextEncoder().encode(str);
  return arrayBufferToBase64(bytes)
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/, "");
}

function base64UrlToUtf8(b64url) {
  const b64 = b64url.replace(/-/g, "+").replace(/_/g, "/") + "==".slice(0, (4 - (b64url.length % 4)) % 4);
  const bin = atob(b64);
  const bytes = Uint8Array.from(bin, (c) => c.charCodeAt(0));
  return new TextDecoder().decode(bytes);
}

function getConfig(env) {
  const CHANNEL_ID = env.CHANNEL_ID || "@TatiliFars";
  const CHANNEL_URL = CHANNEL_ID.startsWith("@")
    ? `https://t.me/${CHANNEL_ID.slice(1)}`
    : "https://t.me/TatiliFars";
  return {
    BOT_TOKEN: env.BOT_TOKEN,
    ADMIN_ID: String(env.ADMIN_ID || ""),
    WEBHOOK_SECRET: String(env.WEBHOOK_SECRET || ""),
    CHANNEL_ID,
    BACKUP_CHANNEL_ID: env.BACKUP_CHANNEL_ID || "",
    BALE_TOKEN: env.BALE_TOKEN || "",
    BALE_CHANNEL_ID: env.BALE_CHANNEL_ID || "",
    LOGO_URL:
      env.LOGO_URL ||
      "https://raw.githubusercontent.com/parsapejman11-creator/tatilifars-bot-/main/1796460018947.png",
    SOURCE_CHANNELS: (env.SOURCE_CHANNELS || "akhbarfars,HamClassiMan,knkr_ir")
      .split(",")
      .map((c) => c.trim().replace(/^@/, ""))
      .filter(Boolean),
    TELEGRAM_API: `https://api.telegram.org/bot${env.BOT_TOKEN}`,
    CHANNEL_BUTTON: {
      inline_keyboard: [[{ text: "📢 عضویت در تعطیلی فارس", url: CHANNEL_URL }]],
    },
  };
}

// --- مدیریت حافظه KV ---
async function getActiveModelKey(env) {
  if (env.BOT_KV) {
    try {
      const v = await env.BOT_KV.get("activeModelKey");
      if (v && AVAILABLE_MODELS[v]) return v;
    } catch {}
  }
  return memModelKey;
}

async function setActiveModelKey(env, key) {
  if (!AVAILABLE_MODELS[key]) return;
  memModelKey = key;
  if (env.BOT_KV) {
    try {
      await env.BOT_KV.put("activeModelKey", key);
    } catch (e) {
      console.error("KV activeModelKey error:", e);
    }
  }
}

async function getAiChatMode(env) {
  if (env.BOT_KV) {
    try {
      const v = await env.BOT_KV.get("aiChatMode");
      if (v !== null) return v === "1";
    } catch {}
  }
  return memAiChatMode;
}

async function setAiChatMode(env, val) {
  memAiChatMode = val;
  if (env.BOT_KV) {
    try {
      await env.BOT_KV.put("aiChatMode", val ? "1" : "0");
    } catch (e) {
      console.error("KV aiChatMode error:", e);
    }
  }
}

async function getSleepMode(env) {
  if (env.BOT_KV) {
    try {
      const v = await env.BOT_KV.get("sleepMode");
      if (v !== null) return v === "1";
    } catch {}
  }
  return memSleepMode;
}

async function setSleepMode(env, val) {
  memSleepMode = val;
  if (env.BOT_KV) {
    try {
      await env.BOT_KV.put("sleepMode", val ? "1" : "0");
    } catch (e) {
      console.error("KV sleepMode error:", e);
    }
  }
}

async function getEmergencyMode(env) {
  if (env.BOT_KV) {
    try {
      const v = await env.BOT_KV.get("emergencyMode");
      if (v !== null) return v === "1";
    } catch {}
  }
  return memEmergencyMode;
}

async function setEmergencyMode(env, val) {
  memEmergencyMode = val;
  if (env.BOT_KV) {
    try {
      await env.BOT_KV.put("emergencyMode", val ? "1" : "0");
    } catch (e) {
      console.error("KV emergencyMode error:", e);
    }
  }
}

async function getSourceChannels(env, cfg) {
  if (env.BOT_KV) {
    try {
      const raw = await env.BOT_KV.get("source_channels");
      if (raw !== null) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) return parsed;
      }
    } catch {}
  }
  return cfg.SOURCE_CHANNELS;
}

async function saveSourceChannels(env, list) {
  if (!env.BOT_KV) return;
  try {
    await env.BOT_KV.put("source_channels", JSON.stringify(list));
  } catch (e) {
    console.error("KV source_channels error:", e);
  }
}

async function getTrustedChannels(env) {
  if (!env.BOT_KV) return [];
  try {
    const raw = await env.BOT_KV.get("trusted_channels");
    return raw ? JSON.parse(raw) : [];
  } catch {
    return [];
  }
}

async function saveTrustedChannels(env, list) {
  if (!env.BOT_KV) return;
  try {
    await env.BOT_KV.put("trusted_channels", JSON.stringify(list));
  } catch (e) {
    console.error("KV trusted_channels error:", e);
  }
}

// --- آمارگیر تعداد اعضای کانال ---
async function getChannelMemberCount(cfg) {
  try {
    const res = await tg(cfg, "getChatMemberCount", { chat_id: cfg.CHANNEL_ID });
    if (res.ok && typeof res.result === "number") return res.result;
  } catch {}
  return null;
}

// --- بکاپ از تنظیمات (/backup) ---
async function sendBackupDocument(env, cfg, chatId) {
  const { dateKey } = getTehranTimeParts();
  const payload = {
    exportedAt: new Date().toISOString(),
    channel: cfg.CHANNEL_ID,
    model: await getActiveModelKey(env),
    sleepMode: await getSleepMode(env),
    emergencyMode: await getEmergencyMode(env),
    sourceChannels: await getSourceChannels(env, cfg),
    trustedChannels: await getTrustedChannels(env),
    watchKeywords: await getWatchKeywords(env),
    scheduledPosts: await getScheduledPosts(env),
    pinnedPosts: await getPinnedPosts(env),
    autoDeletes: await getAutoDeletes(env),
  };

  const jsonStr = JSON.stringify(payload, null, 2);
  const form = new FormData();
  form.append("chat_id", String(chatId));
  form.append(
    "caption",
    `💾 بکاپ کامل تنظیمات ربات تعطیلی فارس\n📅 تاریخ: ${dateKey}\n📡 کانال‌ها: ${payload.sourceChannels.length} | ⏰ صف زمان‌بندی: ${payload.scheduledPosts.length}`
  );
  form.append("document", new Blob([jsonStr], { type: "application/json" }), `tatilifars-backup-${dateKey}.json`);

  try {
    await fetchWithTimeout(`${cfg.TELEGRAM_API}/sendDocument`, { method: "POST", body: form }, 20000);
  } catch (e) {
    console.error("Backup error:", e);
    await tg(cfg, "sendMessage", { chat_id: chatId, text: "⚠️ خطا در ساخت فایل بکاپ." });
  }
}

// --- حذف خودکار سنجاق (Auto-Unpin با تلاش مجدد در صورت خطا) ---
async function getPinnedPosts(env) {
  if (!env.BOT_KV) return [];
  try {
    const raw = await env.BOT_KV.get("pinned_posts");
    return raw ? JSON.parse(raw) : [];
  } catch {
    return [];
  }
}

async function scheduleAutoUnpin(env, channelMsgId, hours = 12) {
  if (!env.BOT_KV || !channelMsgId) return;
  try {
    const list = await getPinnedPosts(env);
    list.push({ channelMsgId, unpinAt: Date.now() + hours * 60 * 60 * 1000, retries: 0 });
    await env.BOT_KV.put("pinned_posts", JSON.stringify(list.slice(-15)));
  } catch (e) {
    console.error("KV scheduleAutoUnpin error:", e);
  }
}

async function processAutoUnpins(env) {
  if (!env.BOT_KV) return;
  const list = await getPinnedPosts(env);
  if (list.length === 0) return;

  const cfg = getConfig(env);
  const now = Date.now();
  const remaining = [];
  let changed = false;

  for (const item of list) {
    if (item.unpinAt <= now) {
      changed = true;
      const res = await tg(cfg, "unpinChatMessage", { chat_id: cfg.CHANNEL_ID, message_id: item.channelMsgId });
      const gone = /not found|message to unpin/i.test(res?.description || "");
      if (!res?.ok && !gone && (item.retries || 0) < 3) {
        remaining.push({ ...item, retries: (item.retries || 0) + 1 });
      }
    } else {
      remaining.push(item);
    }
  }

  if (changed) {
    try {
      await env.BOT_KV.put("pinned_posts", JSON.stringify(remaining));
    } catch (e) {
      console.error("KV processAutoUnpins error:", e);
    }
  }
}

// --- تایمر خودکار حذف پست‌های موقت (Auto-Delete 24h با تلاش مجدد) ---
async function getAutoDeletes(env) {
  if (!env.BOT_KV) return [];
  try {
    const raw = await env.BOT_KV.get("auto_deletes");
    return raw ? JSON.parse(raw) : [];
  } catch {
    return [];
  }
}

async function scheduleAutoDelete(env, channelMsgId, hours = 24) {
  if (!env.BOT_KV || !channelMsgId) return;
  try {
    const list = await getAutoDeletes(env);
    list.push({ channelMsgId, deleteAt: Date.now() + hours * 60 * 60 * 1000, retries: 0 });
    await env.BOT_KV.put("auto_deletes", JSON.stringify(list.slice(-30)));
  } catch (e) {
    console.error("KV scheduleAutoDelete error:", e);
  }
}

async function processAutoDeletes(env) {
  if (!env.BOT_KV) return;
  const list = await getAutoDeletes(env);
  if (list.length === 0) return;

  const cfg = getConfig(env);
  const now = Date.now();
  const remaining = [];
  let changed = false;

  for (const item of list) {
    if (item.deleteAt <= now) {
      changed = true;
      const res = await tg(cfg, "deleteMessage", { chat_id: cfg.CHANNEL_ID, message_id: item.channelMsgId });
      const gone = /not found|message to delete/i.test(res?.description || "");
      if (!res?.ok && !gone && (item.retries || 0) < 3) {
        remaining.push({ ...item, retries: (item.retries || 0) + 1 });
      }
    } else {
      remaining.push(item);
    }
  }

  if (changed) {
    try {
      await env.BOT_KV.put("auto_deletes", JSON.stringify(remaining));
    } catch (e) {
      console.error("KV processAutoDeletes error:", e);
    }
  }
}

// --- بایگانی خودکار روزانه + آمار رشد ممبرها ---
async function getDailyArchive(env, dateKey = getTehranTimeParts().dateKey) {
  if (!env.BOT_KV) return [];
  try {
    const raw = await env.BOT_KV.get(`archive:${dateKey}`);
    return raw ? JSON.parse(raw) : [];
  } catch {
    return [];
  }
}

async function addDailyArchive(env, cfg, channelMsgId, text) {
  if (!env.BOT_KV || !channelMsgId) return;
  try {
    const { dateKey, hour, minute } = getTehranTimeParts();
    const timeStr = formatDualTime(hour, minute);
    const list = await getDailyArchive(env, dateKey);
    const ownUser = cfg.CHANNEL_ID.replace(/^@/, "").trim();
    const link = ownUser && !/^-?\d+$/.test(ownUser) ? `https://t.me/${ownUser}/${channelMsgId}` : `#${channelMsgId}`;
    const preview = stripSignature(text).replace(/\n+/g, " ").slice(0, 60);
    list.push({ id: channelMsgId, time: timeStr, link, preview });
    await env.BOT_KV.put(`archive:${dateKey}`, JSON.stringify(list.slice(-40)), { expirationTtl: 86400 * 3 });
  } catch (e) {
    console.error("KV addDailyArchive error:", e);
  }
}

async function sendDailyArchiveReport(env, cfg, chatId, { updateMemberSnapshot = false } = {}) {
  const { dateKey } = getTehranTimeParts();
  const list = await getDailyArchive(env, dateKey);
  const currentMembers = await getChannelMemberCount(cfg);
  let memberLine = "";

  if (typeof currentMembers === "number") {
    let diffText = "";
    if (env.BOT_KV) {
      try {
        const prevRaw = await env.BOT_KV.get("member_count_prev");
        if (prevRaw !== null) {
          const diff = currentMembers - Number(prevRaw);
          diffText = diff > 0 ? ` (🟢 +${diff} امروز)` : diff < 0 ? ` (🔴 ${diff} امروز)` : " (⚪ بدون تغییر)";
        }
        if (updateMemberSnapshot) {
          await env.BOT_KV.put("member_count_prev", String(currentMembers));
        }
      } catch (e) {
        console.error("KV member_count_prev error:", e);
      }
    }
    memberLine = `\n👥 اعضای کانال: <b>${currentMembers.toLocaleString("en-US")}</b>${diffText}`;
  }

  if (list.length === 0) {
    const res = await tg(cfg, "sendMessage", {
      chat_id: chatId,
      text: `📭 امروز هنوز هیچ پستی در کانال منتشر نشده است.${memberLine}`,
      parse_mode: "HTML",
    });
    return !!res?.ok;
  }

  const lines = list.map((it, i) => {
    const safePreview = escapeHtml(it.preview || "پست رسانه‌ای");
    if (typeof it.link === "string" && /^https?:\/\//i.test(it.link)) {
      return `${i + 1}. ⏰ ${escapeHtml(it.time)} | <a href="${escapeHtml(it.link)}">${safePreview}...</a>`;
    }
    return `${i + 1}. ⏰ ${escapeHtml(it.time)} | #${escapeHtml(String(it.id || ""))} ${safePreview}...`;
  });

  const reportText = `🗂 <b>بایگانی پست‌های منتشرشده امروز (${list.length} پست)</b>${memberLine}\n\n${lines.join("\n")}`.slice(0, 4090);
  const res = await tg(cfg, "sendMessage", {
    chat_id: chatId,
    text: reportText,
    parse_mode: "HTML",
    disable_web_page_preview: true,
  });
  return !!res?.ok;
}

// --- تشخیص هوشمند پایان موج خبر ---
async function trackNewsWave(env) {
  if (!env.BOT_KV) return;
  try {
    const raw = await env.BOT_KV.get("news_wave");
    const wave = raw ? JSON.parse(raw) : { count: 0, firstTs: Date.now(), lastTs: Date.now(), prompted: false };
    const now = Date.now();
    if (now - wave.firstTs > 3 * 60 * 60 * 1000) {
      wave.count = 1;
      wave.firstTs = now;
      wave.prompted = false;
    } else {
      wave.count += 1;
    }
    wave.lastTs = now;
    await env.BOT_KV.put("news_wave", JSON.stringify(wave), { expirationTtl: 86400 });
  } catch (e) {
    console.error("Wave track error:", e);
  }
}

async function checkNewsWaveEnd(env) {
  if (!env.BOT_KV) return;
  try {
    const raw = await env.BOT_KV.get("news_wave");
    if (!raw) return;
    const wave = JSON.parse(raw);
    const now = Date.now();
    if (wave.count >= 3 && !wave.prompted && now - wave.lastTs >= 30 * 60 * 1000) {
      const cfg = getConfig(env);
      const res = await tg(cfg, "sendMessage", {
        chat_id: cfg.ADMIN_ID,
        text: `🌊 <b>تشخیص پایان موج خبر</b>\nدر ساعات اخیر ${wave.count} اطلاعیه منتشر شد و الان ۳۰ دقیقه است خبر جدیدی نیامده.\nمی‌خواهی یک جمع‌بندی نهایی یا جدول شهرها بسازم؟`,
        parse_mode: "HTML",
        reply_markup: {
          inline_keyboard: [
            [
              { text: "🌙 ساخت جمع‌بندی شبانه", callback_data: "pan:night" },
              { text: "📅 ساخت جدول شهرها", callback_data: "pan:matrix" },
            ],
          ],
        },
      });
      if (res?.ok) {
        wave.prompted = true;
        await env.BOT_KV.put("news_wave", JSON.stringify(wave), { expirationTtl: 86400 });
      }
    }
  } catch (e) {
    console.error("Wave check error:", e);
  }
}

async function getWatchKeywords(env) {
  if (!env.BOT_KV) return [];
  try {
    const raw = await env.BOT_KV.get("watch_keywords");
    return raw ? JSON.parse(raw) : [];
  } catch {
    return [];
  }
}

async function saveWatchKeywords(env, list) {
  if (!env.BOT_KV) return;
  try {
    await env.BOT_KV.put("watch_keywords", JSON.stringify(list));
  } catch (e) {
    console.error("KV watch_keywords error:", e);
  }
}

async function getClosureHistory(env) {
  if (!env.BOT_KV) return [];
  try {
    const raw = await env.BOT_KV.get("closure_history");
    return raw ? JSON.parse(raw) : [];
  } catch {
    return [];
  }
}

async function addClosureHistory(env, text) {
  if (!env.BOT_KV) return;
  try {
    const cleaned = stripSignature(text).slice(0, 400);
    if (cleaned.length < 20) return;
    const hist = await getClosureHistory(env);
    hist.unshift({ ts: Date.now(), text: cleaned });
    await env.BOT_KV.put("closure_history", JSON.stringify(hist.slice(0, 8)));
  } catch (e) {
    console.error("KV closure_history error:", e);
  }
}

async function getMergeBuffer(env) {
  if (env.BOT_KV) {
    try {
      const raw = await env.BOT_KV.get("merge_buffer");
      if (raw) return JSON.parse(raw);
    } catch {}
  }
  return memMergeBuffer;
}

async function pushMergeBuffer(env, text) {
  const cleaned = stripSignature(text).trim();
  if (cleaned.length < 15) return;
  const buf = await getMergeBuffer(env);
  buf.push(cleaned.slice(0, 600));
  const trimmed = buf.slice(-6);
  memMergeBuffer = trimmed;
  if (env.BOT_KV) {
    try {
      await env.BOT_KV.put("merge_buffer", JSON.stringify(trimmed));
    } catch (e) {
      console.error("KV merge_buffer error:", e);
    }
  }
}

async function clearMergeBuffer(env) {
  memMergeBuffer = [];
  if (env.BOT_KV) {
    try {
      await env.BOT_KV.put("merge_buffer", "[]");
    } catch (e) {
      console.error("KV clear merge_buffer error:", e);
    }
  }
}

function getGeminiKeysWithNames(env) {
  const list = [];
  for (const [envName, envVal] of Object.entries(env)) {
    if (typeof envVal === "string" && envVal && /^GEMINI_API_KEY(_\d+)?$/i.test(envName)) {
      envVal
        .split(",")
        .map((k) => k.trim())
        .filter(Boolean)
        .forEach((k, idx) => {
          if (!list.some((item) => item.key === k)) {
            list.push({ name: idx === 0 ? envName : `${envName}[${idx + 1}]`, key: k });
          }
        });
    }
  }
  return list;
}

// --- ارتباط امن با API تلگرام ---
async function tg(cfg, method, body) {
  try {
    const res = await fetchWithTimeout(
      `${cfg.TELEGRAM_API}/${method}`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      },
      15000
    );
    const text = await res.text();
    try {
      return JSON.parse(text);
    } catch {
      return { ok: false, description: `HTTP ${res.status}: پاسخ نامعتبر از تلگرام` };
    }
  } catch (err) {
    return { ok: false, description: err?.message || "خطای شبکه در ارتباط با تلگرام" };
  }
}

// --- انتشار هم‌زمان در پیام‌رسان بله (Bale) ---
async function publishToBale(cfg, { text = "", photoFileId = null }) {
  if (!cfg.BALE_TOKEN || !cfg.BALE_CHANNEL_ID) return { skipped: true };
  const baleApi = `https://tapi.bale.ai/bot${cfg.BALE_TOKEN}`;
  const cleanPlainText = (text || "").replace(/<[^>]+>/g, "");

  try {
    if (photoFileId) {
      const fileInfo = await tg(cfg, "getFile", { file_id: photoFileId });
      if (fileInfo.ok && fileInfo.result?.file_path) {
        const imgRes = await fetchWithTimeout(
          `https://api.telegram.org/file/bot${cfg.BOT_TOKEN}/${fileInfo.result.file_path}`,
          {},
          10000
        );
        if (imgRes.ok) {
          const ab = await imgRes.arrayBuffer();
          const form = new FormData();
          form.append("chat_id", cfg.BALE_CHANNEL_ID);
          if (cleanPlainText) form.append("caption", cleanPlainText.slice(0, 1020));
          form.append("photo", new Blob([ab], { type: "image/jpeg" }), "photo.jpg");
          const res = await fetchWithTimeout(`${baleApi}/sendPhoto`, { method: "POST", body: form }, 10000);
          const raw = await res.text();
          try {
            const data = JSON.parse(raw);
            if (data.ok) return { ok: true };
          } catch {}
        }
      }
    }
    if (cleanPlainText) {
      const res = await fetchWithTimeout(
        `${baleApi}/sendMessage`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            chat_id: cfg.BALE_CHANNEL_ID,
            text: cleanPlainText.slice(0, 4090),
          }),
        },
        8000
      );
      const raw = await res.text();
      try {
        const data = JSON.parse(raw);
        return { ok: !!data.ok };
      } catch {
        return { ok: false };
      }
    }
  } catch (e) {
    console.error("Bale publish error:", e);
  }
  return { ok: false };
}

function escapeHtml(str) {
  return String(str || "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

function decodeHtmlEntities(str) {
  return (str || "")
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&#039;/g, "'")
    .replace(/&nbsp;/g, " ");
}

function normalizeForDuplicate(text) {
  return (text || "")
    .replace(SIGNATURE, "")
    .replace(/<[^>]+>/g, "")
    .replace(/[^\u0600-\u06FFa-zA-Z0-9]/g, "")
    .slice(0, 140);
}

// --- تشخیص خودکار اصلاحیه پست‌های منابع ---
async function checkPostCorrection(env, postId, rawText) {
  if (!env.BOT_KV || !postId || !rawText || rawText.length < 25) return false;
  try {
    const prevNorm = await env.BOT_KV.get(`post_norm:${postId}`);
    const newNorm = normalizeForDuplicate(rawText);
    if (prevNorm && newNorm.length >= 25 && prevNorm !== newNorm) {
      await env.BOT_KV.put(`post_norm:${postId}`, newNorm, { expirationTtl: 86400 });
      return true;
    }
  } catch {}
  return false;
}

async function loadRecentNewsHashes(env) {
  const merged = new Set(recentNewsHashes);
  if (env.BOT_KV) {
    try {
      const rawHashes = await env.BOT_KV.get("recent_news_hashes");
      if (rawHashes) {
        const list = JSON.parse(rawHashes);
        if (Array.isArray(list)) {
          for (const h of list) {
            if (typeof h === "string" && h.length >= 20) merged.add(h);
          }
        }
      }
    } catch {}
  }
  return { list: Array.from(merged), dirty: false };
}

async function flushRecentNewsHashes(env, hashCache) {
  if (!env.BOT_KV || !hashCache || !hashCache.dirty) return;
  try {
    await env.BOT_KV.put("recent_news_hashes", JSON.stringify(hashCache.list.slice(0, 35)), {
      expirationTtl: 86400,
    });
    hashCache.dirty = false;
  } catch (e) {
    console.error("KV flush recent_news_hashes error:", e);
  }
}

async function isPostAlreadyHandled(env, postId, rawText = "", hashCache = null) {
  if (postId && seenMonitorPosts.has(postId)) return true;

  const norm = normalizeForDuplicate(rawText);
  const checkDuplicateIn = (arr) =>
    norm.length >= 20 &&
    arr.some((h) => h === norm || h.includes(norm.slice(0, 45)) || norm.includes(h.slice(0, 45)));

  if (checkDuplicateIn(recentNewsHashes)) return true;
  if (hashCache && checkDuplicateIn(hashCache.list)) return true;

  if (env.BOT_KV) {
    try {
      if (postId) {
        const seenId = await env.BOT_KV.get(`seen_id:${postId}`);
        if (seenId === "1") {
          seenMonitorPosts.add(postId);
          return true;
        }
      }
      if (!hashCache && norm.length >= 20) {
        const rawHashes = await env.BOT_KV.get("recent_news_hashes");
        if (rawHashes) {
          const list = JSON.parse(rawHashes);
          if (Array.isArray(list) && checkDuplicateIn(list)) return true;
        }
      }
    } catch {}
  }
  return false;
}

async function markPostAsHandled(env, postId, rawText = "", hashCache = null) {
  if (postId) seenMonitorPosts.add(postId);

  const norm = normalizeForDuplicate(rawText);
  if (norm.length >= 20) {
    if (!recentNewsHashes.includes(norm)) {
      recentNewsHashes.push(norm);
      if (recentNewsHashes.length > 40) recentNewsHashes.shift();
    }
    if (hashCache && !hashCache.list.includes(norm)) {
      hashCache.list.unshift(norm);
      if (hashCache.list.length > 35) hashCache.list.length = 35;
      hashCache.dirty = true;
    }
  }

  if (env.BOT_KV) {
    try {
      if (postId) {
        await env.BOT_KV.put(`seen_id:${postId}`, "1", { expirationTtl: 86400 });
        if (norm.length >= 20) {
          await env.BOT_KV.put(`post_norm:${postId}`, norm, { expirationTtl: 86400 });
        }
      }
      if (!hashCache && norm.length >= 20) {
        const rawHashes = await env.BOT_KV.get("recent_news_hashes");
        const list = rawHashes ? JSON.parse(rawHashes) : [];
        if (!list.includes(norm)) {
          list.unshift(norm);
          await env.BOT_KV.put("recent_news_hashes", JSON.stringify(list.slice(0, 35)), { expirationTtl: 86400 });
        }
      }
    } catch (e) {
      console.error("KV markPostAsHandled error:", e);
    }
  }
}

// --- فیلتر هوشمند پاک‌سازی ---
function cleanText(rawText, entities = []) {
  if (!rawText) return "";
  let text = rawText;
  const toRemove = [...entities]
    .filter((e) => ["mention", "url", "text_link", "hashtag"].includes(e.type))
    .sort((a, b) => b.offset - a.offset);

  for (const e of toRemove) {
    text = text.slice(0, e.offset) + text.slice(e.offset + e.length);
  }

  text = text
    .replace(/@(?!TatiliFars\b)[a-zA-Z0-9_]{3,}/gi, "")
    .replace(/https?:\/\/\S+/gi, "")
    .replace(/(?:t\.me|telegram\.me|eitaa\.com|rubika\.ir|ble\.ir|splus\.ir|instagram\.com|aparat\.com|whatsapp\.com)\/\S+/gi, "");

  const standalonePlatformRegex =
    /^(?:eitaa|rubika|soroush|bale|aparat|portal|whatsapp|telegram|instagram|shad|site|website|ایتا|روبیکا|سروش|بله|آپارات|پورتال|پرتال|واتساپ|تلگرام|اینستاگرام|شاد|سایت|وبسایت)$/i;

  const underscoreHashtagRegex = /^(?:#?[\u0600-\u06FFa-zA-Z0-9]+_[\u0600-\u06FFa-zA-Z0-9_]+\s*)+$/;
  const officialAgencyRegex = /(استانداری|آموزش\s*و\s*پرورش|هواشناسی|مدیریت\s*بحران|فرمانداری)/i;

  const blockedLinePatterns = [
    /(کنکور\s*ایران|هم[\s‌]*کلاسی\s*من|اخبار\s*فارس|اخبار\s*شیراز|کانال\s*دانش[\s‌]*آموزی|کانال\s*خبری|کانال\s*اطلاعیه)/i,
    /(در\s*کانال[\s‌]*های|در\s*پیام[\s‌]*رسان|در\s*(?:واتساپ|تلگرام|ایتا|روبیکا|سروش|بله|شاد|اینستاگرام|آپارات))/i,
    /(عضویت\s*در\s*کانال|لینک\s*کانال|لینک\s*عضویت|به\s*ما\s*بپیوندید|همراه\s*ما\s*باشید|برای\s*دوستانتان\s*بفرستید|برای\s*دوستان\s*ارسال\s*کنید)/i,
    /(اینجا\s*کلیک\s*کنید|بیشتر\s*بخوانید|آیدی\s*کانال|کانال\s*ما\s*در|پیج\s*اینستاگرام)/i,
    /^(?:کانال|منبع|آیدی|لینک|عضویت)\s*[:：\-]?/i,
  ];

  const lines = text.split("\n").filter((line) => {
    const trimmed = line.trim();
    if (!trimmed) return true;
    const hasMeaningfulContent = /[\u0600-\u06FFa-zA-Z0-9۰-۹٠-٩]/.test(trimmed);
    if (!hasMeaningfulContent) return false;
    const lettersOnly = trimmed.replace(/[^\u0600-\u06FFa-zA-Z\s]/g, "").trim();
    if (lettersOnly && standalonePlatformRegex.test(lettersOnly)) return false;
    if (underscoreHashtagRegex.test(trimmed)) return false;
    if (!officialAgencyRegex.test(trimmed)) {
      for (const pattern of blockedLinePatterns) {
        if (pattern.test(trimmed) && trimmed.length < 150) return false;
      }
    }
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
  return (text || "").replace(SIGNATURE, "").trim();
}

function formatWithSignature(text, maxTotal = 4096) {
  const cleaned = (text || "").trim();
  if (!cleaned) return SIGNATURE;
  const full = `${cleaned}\n\n${SIGNATURE}`;
  if (full.length <= maxTotal) return full;
  const allowedLen = Math.max(0, maxTotal - SIGNATURE.length - 5);
  return `${cleaned.slice(0, allowedLen).trim()}...\n\n${SIGNATURE}`;
}

function formatStyledNewsHtml(text, maxTotal = 4096) {
  const cleaned = (text || "").trim();
  const sig = escapeHtml(SIGNATURE);
  if (!cleaned) return sig;

  const build = (raw) => {
    const lines = raw.split("\n");
    const firstLine = `<b>${escapeHtml(lines[0])}</b>`;
    const rest = lines.slice(1).map((l) => escapeHtml(l)).join("\n");
    const body = rest ? `${firstLine}\n${rest}` : firstLine;
    return `${body}\n\n${sig}`;
  };

  const full = build(cleaned);
  if (full.length <= maxTotal) return full;

  let lo = 0;
  let hi = cleaned.length;
  let best = sig;
  while (lo <= hi) {
    const mid = Math.floor((lo + hi) / 2);
    const candidateRaw = mid > 0 ? `${cleaned.slice(0, mid).trim()}...` : "";
    const candidate = candidateRaw ? build(candidateRaw) : sig;
    if (candidate.length <= maxTotal) {
      best = candidate;
      lo = mid + 1;
    } else {
      hi = mid - 1;
    }
  }
  return best;
}

function formatExpandableHtml(title, bodyLines, maxTotal = 4096) {
  const safeTitle = `<b>${escapeHtml(title)}</b>`;
  const sig = escapeHtml(SIGNATURE);
  const rawBody = (bodyLines || []).join("\n");

  const build = (body) =>
    `${safeTitle}\n\n<blockquote expandable>${escapeHtml(body)}</blockquote>\n\n${sig}`;

  const full = build(rawBody);
  if (full.length <= maxTotal) return full;

  let lo = 0;
  let hi = rawBody.length;
  let best = `${safeTitle}\n\n${sig}`;
  while (lo <= hi) {
    const mid = Math.floor((lo + hi) / 2);
    const candidateBody = mid > 0 ? `${rawBody.slice(0, mid).trim()}...` : "";
    const candidate = candidateBody ? build(candidateBody) : `${safeTitle}\n\n${sig}`;
    if (candidate.length <= maxTotal) {
      best = candidate;
      lo = mid + 1;
    } else {
      hi = mid - 1;
    }
  }
  return best;
}

// --- پنل مدیریت شیشه‌ای (/panel) ---
async function buildAdminPanel(env) {
  const isSleep = await getSleepMode(env);
  const isEmergency = await getEmergencyMode(env);
  const modelKey = await getActiveModelKey(env);
  const text = [
    "🎛 <b>پنل مدیریت یکپارچه تعطیلی فارس</b>",
    `📅 ${escapeHtml(getPersianDateContext())}`,
    "",
    "برای مدیریت ربات بدون نیاز به تایپ دستور، از دکمه‌های زیر استفاده کن:",
  ].join("\n");

  const reply_markup = {
    inline_keyboard: [
      [
        { text: isSleep ? "🌙 حالت خواب: روشن ✅" : "🌙 حالت خواب: خاموش", callback_data: "pan:toggle_sleep" },
        { text: isEmergency ? "🚨 اضطراری: روشن 🚨" : "🚨 اضطراری: خاموش", callback_data: "pan:toggle_emg" },
      ],
      [
        { text: "🔎 پایش فوری الان", callback_data: "pan:check" },
        { text: "🛠 وضعیت کامل", callback_data: "pan:status" },
      ],
      [
        { text: "📡 کانال‌ها و معتبرها", callback_data: "pan:sources" },
        { text: "🔔 کلمات کلیدی", callback_data: "pan:watch" },
      ],
      [
        { text: "🌤 هواشناسی فارس", callback_data: "pan:hava" },
        { text: "🌫 آلودگی هوا", callback_data: "pan:aqi" },
      ],
      [
        { text: "📅 جدول شهرها", callback_data: "pan:matrix" },
        { text: "🧩 ادغام خبرها", callback_data: "pan:merge" },
      ],
      [
        { text: "📝 قالب‌های آماده", callback_data: "pan:tpl" },
        { text: "⏰ صف زمان‌بندی", callback_data: "pan:sched" },
      ],
      [
        { text: "🗂 بایگانی امروز", callback_data: "pan:archive" },
        { text: "🌙 جمع‌بندی شبانه", callback_data: "pan:night" },
      ],
      [
        { text: "💾 بکاپ تنظیمات", callback_data: "pan:backup" },
        { text: `🤖 مدل: ${modelKey === "lite" ? "Lite" : "Flash"}`, callback_data: "pan:model" },
      ],
    ],
  };
  return { text, reply_markup };
}

function buildPublishedKeyboard(chId, isCap, statusLabel, withBtn = true) {
  const c = isCap ? 1 : 0;
  const b = withBtn ? 1 : 0;
  return {
    inline_keyboard: [
      [{ text: statusLabel, callback_data: `pubinfo:${chId}:${c}:${b}` }],
      [
        { text: "⚠️ برچسب اصلاحیه/تکذیب", callback_data: `askfix:${chId}:${c}:${b}` },
        { text: "🗑 حذف فوری از کانال", callback_data: `askdel:${chId}:${c}:${b}` },
      ],
    ],
  };
}

function buildKeyboard({ withBtn = true, isRewritten = false, isPhoto = false, menu = "main", theme = "glass", extraTopBtn = null } = {}) {
  const b = withBtn ? 1 : 0;
  const r = isRewritten ? 1 : 0;
  const p = isPhoto ? 1 : 0;

  if (menu === "ai") {
    const rows = [
      [
        { text: isRewritten ? "🔄 بازنویسی مجدد" : "✨ بازنویسی شیک AI", callback_data: `ai:${b}:${p}` },
        { text: "🧹 پاک‌سازی AI (بدون تغییر متن)", callback_data: `cleanai:${b}:${p}` },
      ],
      [
        { text: "✂️ خلاصه‌سازی ۳ خطی", callback_data: `sum:${b}:${p}` },
        { text: "🎯 تفکیک مقاطع تحصیلی", callback_data: `split:${b}:${p}` },
      ],
      [{ text: "🔍 راستی‌آزمایی و تشخیص شایعه", callback_data: `verify:${b}:${p}` }],
    ];
    if (isPhoto) rows.push([{ text: "📸 خواندن متن اصلی عکس (OCR)", callback_data: `ocr:${b}:${r}` }]);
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
    if (isPhoto) rows.push([{ text: "💧 افزودن واترمارک لوگوی TatiliFars", callback_data: "watermark" }]);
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

  const rows = [];
  if (extraTopBtn) rows.push([extraTopBtn]);
  rows.push(
    [
      { text: "✅ ارسال به کانال", callback_data: `ask:pub0:${b}:${r}:${p}` },
      { text: "📌 ارسال و سنجاق", callback_data: `ask:pubpin:${b}:${r}:${p}` },
    ],
    [
      { text: "🔕 ارسال بی‌صدا", callback_data: `ask:pub1:${b}:${r}:${p}` },
      { text: "⏳ موقت (حذف ۲۴ساعته)", callback_data: `ask:pubtemp:${b}:${r}:${p}` },
    ],
    [
      { text: "🔥 اوج بازدید (۲۰:۳۰)", callback_data: `ask:pubpeak:${b}:${r}:${p}` },
      { text: "⏱ تاخیر ۳دقیقه‌ای", callback_data: `ask:pubdelay:${b}:${r}:${p}` },
    ],
    [
      { text: "✨ ابزارهای AI", callback_data: `menu:ai:${b}:${r}:${p}` },
      { text: "🖼️ پوستر / واترمارک", callback_data: `menu:poster:${b}:${r}:${p}` },
    ],
    [
      { text: withBtn ? "🔗 دکمه عضویت: روشن" : "🔗 دکمه عضویت: خاموش", callback_data: `tog:${withBtn ? 0 : 1}:${r}:${p}` },
      { text: "❌ لغو", callback_data: "cancel" },
    ]
  );
  return { inline_keyboard: rows };
}

function buildConfirmKeyboard(action, b, r, p) {
  const labels = {
    pub0: "✅ بله، منتشر کن (تلگرام + بله)",
    pub1: "🔕 بله، بی‌صدا منتشر کن",
    pubpin: "📌 بله، منتشر و سنجاق کن (حذف خودکار ۱۲ساعته)",
    pubtemp: "⏳ بله، منتشر کن (حذف خودکار ۲۴ساعته)",
    pubpeak: "🔥 بله، برای ساعت اوج (20:30 / 08:30 PM) زمان‌بندی کن",
    pubdelay: "⏱ بله، با تاخیر ۳ دقیقه‌ای از الان بفرست",
    pubboth: "📢 بله، در همه کانال‌ها بفرست",
  };
  return {
    inline_keyboard: [
      [{ text: labels[action] || "✅ بله، منتشر کن", callback_data: `do:${action}:${b}` }],
      [{ text: "🔙 نه، دستم خورد (انصراف)", callback_data: `menu:main:${b}:${r}:${p}` }],
    ],
  };
}

async function callGemini(env, parts, temperature = 0.3) {
  const keys = getGeminiKeysWithNames(env).map((k) => k.key);
  if (keys.length === 0) throw new Error("هیچ کلید GEMINI_API_KEY در کلادفلر ثبت نشده!");
  const modelKey = await getActiveModelKey(env);
  const modelId = AVAILABLE_MODELS[modelKey]?.id || "gemini-3.5-flash-lite";
  let lastError = "پاسخ خالی از جمینای";

  for (const apiKey of keys) {
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${modelId}:generateContent?key=${apiKey}`;
    try {
      const res = await fetchWithTimeout(
        url,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ contents: [{ parts }], generationConfig: { temperature } }),
        },
        20000
      );
      const raw = await res.text();
      let data = null;
      try {
        data = JSON.parse(raw);
      } catch {
        lastError = `HTTP ${res.status}: پاسخ نامعتبر از جمینای`;
        continue;
      }
      const output = data?.candidates?.[0]?.content?.parts?.[0]?.text?.trim();
      if (output) return output;
      lastError = data?.error?.message || lastError;
    } catch (err) {
      lastError = err?.message || lastError;
    }
  }
  throw new Error(lastError);
}

// --- OCR خودکار تصاویر کانال‌های منبع ---
async function extractClosureTextFromImageUrl(env, imageUrl) {
  const imgRes = await fetchWithTimeout(imageUrl, { headers: { "User-Agent": "Mozilla/5.0" } }, 10000);
  if (!imgRes.ok) throw new Error("خطا در دریافت تصویر");
  const contentType = imgRes.headers.get("content-type") || "image/jpeg";
  if (!contentType.startsWith("image/")) return null;
  const contentLen = Number(imgRes.headers.get("content-length") || "0");
  if (contentLen > 4 * 1024 * 1024) return null;
  const ab = await imgRes.arrayBuffer();
  if (ab.byteLength < 3000 || ab.byteLength > 4 * 1024 * 1024) return null;

  const base64Image = arrayBufferToBase64(ab);
  const prompt = `${getPersianDateContext()}
این تصویر از یک کانال خبری دریافت شده است. بررسی کن:
1. آیا این تصویر یک نامه رسمی استانداری/آموزش و پرورش، پوستر اطلاعیه یا خبر درباره تعطیلی یا غیرحضوری شدن مدارس و دانشگاه‌های «استان فارس / شیراز» یا «سراسر کشور» است؟
2. اگر نیست فقط و فقط NO برگردان.
3. اگر هست، متن کامل و رسمی داخل تصویر را استخراج کن (بدون واترمارک، بدون آیدی کانال دیگر و بدون **).`;

  const out = await callGemini(
    env,
    [
      { text: prompt },
      { inlineData: { mimeType: contentType.split(";")[0], data: base64Image } },
    ],
    0.1
  );
  if (!out || /^NO\b/i.test(out.trim())) return null;
  stats.ocrCount += 1;
  return cleanText(out);
}

// --- پایش خودکار کانال‌های تلگرام + خبرگزاری‌های رسمی (RSS) ---
async function fetchOwnChannelRecentTexts(cfg, limit = 20, { onlyToday = false } = {}) {
  const ownUser = cfg.CHANNEL_ID.replace(/^@/, "").trim();
  if (!ownUser || /^-?\d+$/.test(ownUser)) return [];
  try {
    const res = await fetchWithTimeout(`https://t.me/s/${ownUser}`, { headers: { "User-Agent": "Mozilla/5.0" } }, 8000);
    if (!res.ok) return [];
    const html = await res.text();
    const blocks = html.split("tgme_widget_message_wrap").slice(1);
    const todayKey = onlyToday ? getTehranTimeParts(new Date()).dateKey : null;
    const texts = [];
    for (const block of blocks) {
      if (onlyToday) {
        const timeMatch = block.match(/datetime="([^"]+)"/);
        if (!timeMatch) continue;
        const postDate = new Date(timeMatch[1]);
        if (isNaN(postDate.getTime())) continue;
        if (getTehranTimeParts(postDate).dateKey !== todayKey) continue;
      }
      const textMatch = block.match(/<div class="tgme_widget_message_text[^"]*"[^>]*>([\s\S]*?)<\/div>/);
      if (!textMatch) continue;
      const rawText = decodeHtmlEntities(textMatch[1].replace(/<br\s*\/?>/gi, "\n").replace(/<[^>]+>/g, "")).trim();
      const cleaned = stripSignature(rawText);
      if (cleaned.length >= 15) texts.push(cleaned.slice(0, 350));
    }
    return texts.slice(-limit);
  } catch {
    return [];
  }
}

async function fetchRecentChannelPosts(channelUsername, windowMinutes = 18) {
  const res = await fetchWithTimeout(`https://t.me/s/${channelUsername}`, { headers: { "User-Agent": "Mozilla/5.0" } }, 8000);
  if (!res.ok) return [];
  const html = await res.text();
  const blocks = html.split("tgme_widget_message_wrap").slice(1);
  const now = Date.now();
  const maxAgeMs = windowMinutes * 60 * 1000;
  const posts = [];

  for (const block of blocks) {
    const postMatch = block.match(/data-post="([^"]+)"/);
    const timeMatch = block.match(/datetime="([^"]+)"/);
    if (!postMatch || !timeMatch) continue;

    const postTime = new Date(timeMatch[1]).getTime();
    if (isNaN(postTime) || now - postTime > maxAgeMs || now - postTime < -60000) continue;

    const textMatch = block.match(/<div class="tgme_widget_message_text[^"]*"[^>]*>([\s\S]*?)<\/div>/);
    const rawText = textMatch
      ? decodeHtmlEntities(textMatch[1].replace(/<br\s*\/?>/gi, "\n").replace(/<[^>]+>/g, "")).trim()
      : "";

    const photoMatch = block.match(/tgme_widget_message_photo_wrap[^>]*style="[^"]*background-image:url\('([^']+)'\)/);
    const photoUrl = photoMatch ? decodeHtmlEntities(photoMatch[1]) : null;

    if (rawText.length >= 20) {
      posts.push({
        postId: postMatch[1],
        text: rawText,
        photoUrl,
        isImageOnly: false,
        isRss: false,
        channelUsername,
        sourceLabel: `@${channelUsername}`,
      });
    } else if (photoUrl) {
      posts.push({
        postId: postMatch[1],
        text: rawText,
        photoUrl,
        isImageOnly: true,
        isRss: false,
        channelUsername,
        sourceLabel: `@${channelUsername} (تصویر/نامه)`,
      });
    }
  }
  return posts;
}

async function fetchRecentRssPosts(feed, windowMinutes = 25) {
  try {
    const res = await fetchWithTimeout(feed.url, { headers: { "User-Agent": "Mozilla/5.0" } }, 7000);
    if (!res.ok) return [];
    const xml = await res.text();
    const items = xml.match(/<item[\s\S]*?<\/item>/gi) || [];
    const now = Date.now();
    const maxAgeMs = windowMinutes * 60 * 1000;
    const posts = [];

    for (const item of items.slice(0, 20)) {
      const titleM = item.match(/<title>([\s\S]*?)<\/title>/i);
      const descM = item.match(/<description>([\s\S]*?)<\/description>/i);
      const linkM = item.match(/<link>([\s\S]*?)<\/link>/i);
      const dateM = item.match(/<pubDate>([\s\S]*?)<\/pubDate>/i);
      if (!titleM || !dateM) continue;
      const ts = new Date(dateM[1].trim()).getTime();
      if (isNaN(ts) || now - ts > maxAgeMs || now - ts < -300000) continue;

      const title = decodeHtmlEntities(titleM[1]).replace(/<[^>]+>/g, "").trim();
      const desc = descM ? decodeHtmlEntities(descM[1]).replace(/<[^>]+>/g, "").trim() : "";
      const link = linkM ? decodeHtmlEntities(linkM[1]).trim() : title.slice(0, 50);
      const combined = desc ? `${title}\n${desc}` : title;
      if (combined.length >= 20) {
        posts.push({
          postId: `rss:${feed.name}:${link}`,
          text: combined,
          photoUrl: null,
          isImageOnly: false,
          isRss: true,
          channelUsername: "",
          sourceLabel: `خبرگزاری ${feed.name}`,
        });
      }
    }
    return posts;
  } catch {
    return [];
  }
}

function matchesClosureKeywords(text) {
  const hasRegion = /(فارس|شیراز|سراسری|سراسر کشور|کل کشور|مرودشت|کازرون|جهرم|فسا|سپیدان|داراب|آباده|لار)/.test(text);
  const hasClosure = /(تعطیل|غیرحضوری|مجازی|آلودگی هوا|آنفلوآنزا|آنفلوانزا|برودت|بارش|آموزش و پرورش|استانداری)/.test(text);
  return hasRegion && hasClosure;
}

async function verifyAndRewriteAutoNews(env, rawText, existingChannelPosts = []) {
  const existingBlock =
    existingChannelPosts.length > 0
      ? existingChannelPosts.map((p, i) => `${i + 1}. ${p}`).join("\n---\n")
      : "پست اخیری ثبت نشده است.";

  const preCleaned = cleanText(rawText);
  const isEmergency = await getEmergencyMode(env);

  const prompt = `${getPersianDateContext()}
تو سردبیر هوشمند کانال «تعطیلی مدارس شیراز و فارس» هستی. متن زیر از یک منبع خبری دریافت شده است. آن را با دقت بررسی کن:
1. آیا این متن درباره تعطیلی، غیرحضوری شدن، احتمال تعطیلی یا وضعیت مدارس و دانشگاه‌های «استان فارس / شیراز» یا «سراسر کشور» است؟
2. لیست آخرین پست‌های منتشرشده در کانال خودمان را به دقت ببین. اگر موضوع اصلی این خبر قبلاً در کانال ما منتشر شده است، فقط و فقط NO برگردان. تنها زمانی «🔄 تکمیلی:» بزن که تصمیم قبلی نقض شده باشد یا شهر/مقطع جدیدی اضافه شده باشد.
3. اگر مربوط به استان دیگر یا بی‌ربط است فقط NO برگردان.
4. با توجه به تاریخ دقیق امروز، روز هفته و تاریخ (امروز/فردا) را دقیق و بدون اشتباه بنویس.
5. خط اول را دقیقاً با یکی از این دو برچسب شروع کن:
   - اگر از استانداری، آموزش و پرورش یا مراجع رسمی قطعی شده: ${isEmergency ? "🚨 فوری | رسمی و قطعی" : "✅ رسمی و قطعی"}
   - اگر صرفاً احتمال یا غیررسمی است: 🔴 غیررسمی / احتمال
6. هرگونه نام کانال دیگر، آیدی، لینک، هشتگ و جمله تبلیغاتی را حذف کن؛ نام نهادهای رسمی را حفظ کن. بدون ** و بدون امضا.

آخرین پست‌های کانال خودمان:
${existingBlock}

متن خبر جدید:
${preCleaned}`;

  const out = await callGemini(env, [{ text: prompt }], 0.15);
  if (!out || /^NO\b/i.test(out.trim())) return null;
  const cleaned = cleanText(out);
  const isOfficial = cleaned.startsWith("✅") || cleaned.startsWith("🚨");
  return { text: cleaned, isOfficial };
}

async function runAutoMonitor(env, { forceAutoPublish = false, windowMinutes = 18, manual = false } = {}) {
  const cfg = getConfig(env);
  const isEmergency = await getEmergencyMode(env);

  if (!manual && !isEmergency && isQuietHours()) {
    return { checkedCount: 0, foundCount: 0, channels: 0, rssCount: 0, skippedQuiet: true };
  }

  const [sourceChannels, trustedRaw, shouldAutoPublishRaw, ownRecentPosts, history, watchKeywords, hashCache] =
    await Promise.all([
      getSourceChannels(env, cfg),
      getTrustedChannels(env),
      forceAutoPublish ? Promise.resolve(true) : getSleepMode(env),
      fetchOwnChannelRecentTexts(cfg, 20),
      getClosureHistory(env),
      getWatchKeywords(env),
      loadRecentNewsHashes(env),
    ]);

  const trustedChannels = trustedRaw.map((c) => c.toLowerCase());
  const shouldAutoPublish = forceAutoPublish || shouldAutoPublishRaw;
  let checkedCount = 0;
  let foundCount = 0;
  let ocrUsedThisRun = 0;
  const MAX_OCR_PER_RUN = 3;

  for (const h of history) {
    if (h?.text && !ownRecentPosts.includes(h.text)) {
      ownRecentPosts.unshift(h.text);
    }
  }

  const fetchTasks = [
    ...sourceChannels.map((ch) => fetchRecentChannelPosts(ch, windowMinutes)),
    ...RSS_FEEDS.map((feed) => fetchRecentRssPosts(feed, windowMinutes + 10)),
  ];
  const fetchResults = await Promise.allSettled(fetchTasks);
  const allPosts = [];
  for (const r of fetchResults) {
    if (r.status === "fulfilled" && Array.isArray(r.value)) {
      allPosts.push(...r.value);
    }
  }

  try {
    for (const post of allPosts) {
      checkedCount += 1;

      if (!post.isRss && post.text && matchesClosureKeywords(post.text)) {
        const wasEdited = await checkPostCorrection(env, post.postId, post.text);
        if (wasEdited) {
          foundCount += 1;
          await tg(cfg, "sendMessage", {
            chat_id: cfg.ADMIN_ID,
            text: `⚠️ [تشخیص اصلاحیه منبع از ${post.sourceLabel}]\nمنبع اصلی متن پست قبلی خود را ویرایش کرد! نسخه جدید:\n\n${formatWithSignature(cleanText(post.text), 3700)}`,
            disable_web_page_preview: true,
            reply_markup: buildKeyboard({ withBtn: true }),
          });
          continue;
        }
      }

      if (await isPostAlreadyHandled(env, post.postId, post.text, hashCache)) continue;

      if (post.isImageOnly && post.photoUrl) {
        if (ocrUsedThisRun >= MAX_OCR_PER_RUN) continue;
        ocrUsedThisRun += 1;
        let ocrText = null;
        try {
          ocrText = await extractClosureTextFromImageUrl(env, post.photoUrl);
        } catch (e) {
          console.error("Auto OCR error:", e);
          continue;
        }
        if (!ocrText || ocrText.length < 20) {
          await markPostAsHandled(env, post.postId, "", hashCache);
          continue;
        }
        post.text = ocrText;
        if (await isPostAlreadyHandled(env, null, post.text, hashCache)) {
          await markPostAsHandled(env, post.postId, post.text, hashCache);
          continue;
        }
      }

      const matchedWatch = watchKeywords.find((kw) => kw && post.text.includes(kw));
      const isClosure = matchesClosureKeywords(post.text);

      if (!isClosure && !matchedWatch) continue;

      const isTrustedSource =
        post.isRss ||
        trustedChannels.includes((post.channelUsername || "").toLowerCase());
      const trustBadge = isTrustedSource ? "🟢 منبع رسمی و معتبر" : "🟡 نیازمند بررسی";

      if (matchedWatch && !isClosure) {
        await markPostAsHandled(env, post.postId, post.text, hashCache);
        foundCount += 1;
        await tg(cfg, "sendMessage", {
          chat_id: cfg.ADMIN_ID,
          text: `🔔 [هشدار کلمه «${matchedWatch}» | ${post.sourceLabel} | ${trustBadge}]\n\n${formatWithSignature(cleanText(post.text), 3700)}`,
          disable_web_page_preview: true,
          reply_markup: buildKeyboard({ withBtn: true }),
        });
        continue;
      }

      let result = null;
      try {
        result = await verifyAndRewriteAutoNews(env, post.text, ownRecentPosts);
      } catch (e) {
        console.error("Auto Gemini verify error:", e);
        continue;
      }

      await markPostAsHandled(env, post.postId, post.text, hashCache);
      if (!result) continue;

      foundCount += 1;
      stats.autoFound += 1;
      await markPostAsHandled(env, null, result.text, hashCache);
      ownRecentPosts.push(result.text.slice(0, 350));

      const finalPost = formatWithSignature(result.text, 4090);

      if (shouldAutoPublish && result.isOfficial && isTrustedSource) {
        const pubRes = await tg(cfg, "sendMessage", {
          chat_id: cfg.CHANNEL_ID,
          text: finalPost,
          disable_web_page_preview: true,
          reply_markup: cfg.CHANNEL_BUTTON,
        });
        if (pubRes.ok) {
          stats.published += 1;
          await addClosureHistory(env, result.text);
          await addDailyArchive(env, cfg, pubRes.result?.message_id, result.text);
          await trackNewsWave(env);
          const baleRes = await publishToBale(cfg, { text: finalPost });
          const targetLabel = baleRes.ok
            ? "در تلگرام و بله"
            : baleRes.skipped
              ? "در تلگرام"
              : "در تلگرام (⚠️ ارسال به بله ناموفق بود)";
          await tg(cfg, "sendMessage", {
            chat_id: cfg.ADMIN_ID,
            text: `🌙 [پایش خودکار حالت خواب | ${trustBadge}]\nخبر رسمی از ${post.sourceLabel} مستقیم ${targetLabel} منتشر شد:\n\n${result.text.slice(0, 300)}...`,
          });
        }
      } else {
        await tg(cfg, "sendMessage", {
          chat_id: cfg.ADMIN_ID,
          text: `🔎 [پایش خودکار | ${post.sourceLabel} | ${trustBadge}]\n\n${finalPost}`,
          disable_web_page_preview: true,
          reply_markup: buildKeyboard({ withBtn: true }),
        });
      }
    }
  } finally {
    await flushRecentNewsHashes(env, hashCache);
  }

  return { checkedCount, foundCount, channels: sourceChannels.length, rssCount: RSS_FEEDS.length };
}

// --- زمان‌بندی پست‌ها (بدون نوشتن اضافی در KV هنگام خالی بودن صف + مرتب‌سازی خودکار) ---
async function getScheduledPosts(env) {
  if (!env.BOT_KV) return [];
  try {
    const raw = await env.BOT_KV.get("scheduled_posts");
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.sort((a, b) => Number(a.targetTs) - Number(b.targetTs));
  } catch {
    return [];
  }
}

async function saveScheduledPosts(env, list) {
  if (!env.BOT_KV) return false;
  try {
    const sorted = [...list].sort((a, b) => Number(a.targetTs) - Number(b.targetTs));
    await env.BOT_KV.put("scheduled_posts", JSON.stringify(sorted));
    return true;
  } catch (e) {
    console.error("KV saveScheduledPosts error:", e);
    return false;
  }
}

function formatSchedulesListText(list) {
  const lines = list.map((it, i) => {
    const dayLabel = getScheduleDayLabel(it.targetTs);
    const tParts = getTehranTimeParts(new Date(it.targetTs));
    const displayTime = formatDualTime(tParts.hour, tParts.minute);
    const tag = it.tag ? ` ${it.tag}` : "";
    const retryNote = it.retries ? ` (تلاش مجدد ${it.retries})` : "";
    return `${i + 1}. 📅 ${dayLabel} ساعت ${displayTime}${tag}${retryNote}\n   📝 ${it.type} | ${stripSignature(it.text).slice(0, 45)}...`;
  });
  return `⏰ صف پست‌های زمان‌بندی‌شده (${list.length} مورد):\n\n${lines.join("\n")}\n\nتغییر ساعت/روز: /reschedule شماره +3 19:30 یا سه‌شنبه 20:00\nحذف یک مورد: /unschedule شماره\nپاک کردن کل صف: /clear_schedules`;
}

async function processScheduledPosts(env) {
  if (!env.BOT_KV) return { sent: 0, failed: 0 };

  const initialList = await getScheduledPosts(env);
  if (initialList.length === 0) return { sent: 0, failed: 0 };

  const checkNow = Date.now();
  if (!initialList.some((it) => Number(it.targetTs) <= checkNow)) {
    return { sent: 0, failed: 0 };
  }

  const lockKey = "sched_exec_lock";
  try {
    const existingLock = await env.BOT_KV.get(lockKey);
    if (existingLock) return { sent: 0, failed: 0, locked: true };
    await env.BOT_KV.put(lockKey, String(Date.now()), { expirationTtl: 60 });
  } catch (e) {
    console.error("KV sched_exec_lock error:", e);
  }

  let sent = 0;
  let failed = 0;

  try {
    const cfg = getConfig(env);
    const list = await getScheduledPosts(env);
    if (list.length === 0) return { sent: 0, failed: 0 };

    const now = Date.now();
    const due = list.filter((it) => Number(it.targetTs) <= now).sort((a, b) => a.targetTs - b.targetTs);
    if (due.length === 0) return { sent: 0, failed: 0 };

    const sendItemOnce = async (item) => {
      const rm = item.withBtn ? cfg.CHANNEL_BUTTON : undefined;
      const safeCaption = (item.text || "").slice(0, 1020);
      const safeText = (item.text || "").slice(0, 4090);
      if (item.type === "photo" && item.fileId) {
        return tg(cfg, "sendPhoto", { chat_id: cfg.CHANNEL_ID, photo: item.fileId, caption: safeCaption, reply_markup: rm });
      }
      if (item.type === "video" && item.fileId) {
        return tg(cfg, "sendVideo", { chat_id: cfg.CHANNEL_ID, video: item.fileId, caption: safeCaption, reply_markup: rm });
      }
      return tg(cfg, "sendMessage", { chat_id: cfg.CHANNEL_ID, text: safeText, disable_web_page_preview: true, reply_markup: rm });
    };

    for (let i = 0; i < due.length; i++) {
      const item = due[i];
      let res = { ok: false, description: "خطای ناشناخته" };

      try {
        res = await sendItemOnce(item);
        if (!res?.ok) {
          await sleepMs(3000);
          res = await sendItemOnce(item);
        }
      } catch (err) {
        res = { ok: false, description: err?.message || "خطای غیرمنتظره" };
      }

      if (res?.ok) {
        const latest = await getScheduledPosts(env);
        await saveScheduledPosts(env, latest.filter((x) => x.id !== item.id));

        sent += 1;
        stats.published += 1;
        await addClosureHistory(env, item.text);
        await addDailyArchive(env, cfg, res.result?.message_id, item.text);
        await markPostAsHandled(env, null, item.text);
        await publishToBale(cfg, { text: item.text, photoFileId: item.type === "photo" ? item.fileId : null });
        const retryBadge = item.retries ? ` (پس از ${item.retries} نوبت تلاش مجدد)` : "";
        await tg(cfg, "sendMessage", {
          chat_id: cfg.ADMIN_ID,
          text: `⏰ پست زمان‌بندی‌شده ساعت ${item.timeStr}${retryBadge} با موفقیت در کانال منتشر شد!`,
        });
      } else {
        failed += 1;
        const nextRetry = (item.retries || 0) + 1;
        const errMsg = res?.description || "خطای نامشخص از تلگرام";
        const latest = await getScheduledPosts(env);

        if (nextRetry < 5) {
          const updated = latest.map((x) =>
            x.id === item.id ? { ...x, retries: nextRetry, targetTs: Date.now() + 60000 } : x
          );
          await saveScheduledPosts(env, updated);
          await tg(cfg, "sendMessage", {
            chat_id: cfg.ADMIN_ID,
            text: `⏳ نتونستیم پست ساعت ${item.timeStr} رو تو این نوبت بفرستیم (نوبت ${nextRetry} از ۵).\n📌 علت: ${errMsg}\n🔄 تو نوبت بعدی دوباره چکش می‌کنیم و می‌فرستیمش!`,
          });
        } else {
          await saveScheduledPosts(env, latest.filter((x) => x.id !== item.id));
          await tg(cfg, "sendMessage", {
            chat_id: cfg.ADMIN_ID,
            text: `❌ پست زمان‌بندی‌شده ساعت ${item.timeStr} بعد از ۵ نوبت ارسال نشد و از صف حذف شد.\n📌 علت: ${errMsg}\n📝 پیش‌نمایش: ${stripSignature(item.text).slice(0, 80)}`,
          });
        }
      }

      if (i < due.length - 1) await sleepMs(1200);
    }

    return { sent, failed };
  } finally {
    await env.BOT_KV.delete(lockKey).catch(() => {});
  }
}

// --- جدول خودکار وضعیت شهرهای فارس (/matrix) ---
async function generateCityMatrix(env) {
  const cfg = getConfig(env);
  const ownPosts = await fetchOwnChannelRecentTexts(cfg, 12, { onlyToday: true });
  const postsBlock = ownPosts.length > 0 ? ownPosts.map((p, i) => `${i + 1}. ${p}`).join("\n---\n") : "اطلاعیه‌ای برای امروز ثبت نشده است.";

  const prompt = `${getPersianDateContext()}
بر اساس آخرین اطلاعیه‌های امروز کانال «تعطیلی مدارس شیراز و فارس»، یک «جدول و لیست جمع‌بندی وضعیت شهرهای استان فارس» بساز:
- خط اول تیتر: 📅 جدول وضعیت مدارس شهرهای استان فارس
- بعد از یک خط خالی، برای هر شهری که در اطلاعیه‌ها اسمش آمده (و شیراز در اولویت اول)، در یک خط مرتب با ▪️ بنویس:
  ▪️ نام شهر: وضعیت (🔴 غیرحضوری / 🟢 حضوری / 🟡 تغییر ساعت) | مقاطع تحصیلی
- اگر هیچ اطلاعیه تعطیلی برای امروز ثبت نشده، خیلی کوتاه بنویس تا این لحظه اطلاعیه رسمی مبنی بر تعطیلی مدارس استان فارس صادر نشده است.
- بدون ** و بدون امضا.

آخرین اطلاعیه‌های امروز:
${postsBlock}`;

  const out = cleanText(await callGemini(env, [{ text: prompt }], 0.15));
  return formatStyledNewsHtml(out, 4090);
}

// --- جمع‌بندی شبانه وضعیت مدارس (ساعت ۲۲ - فقط پست‌های امروز) ---
async function runNightlySummary(env, { manual = false } = {}) {
  const cfg = getConfig(env);
  const ownPosts = await fetchOwnChannelRecentTexts(cfg, 10, { onlyToday: true });
  const postsBlock = ownPosts.length > 0 ? ownPosts.map((p, i) => `${i + 1}. ${p}`).join("\n---\n") : "امروز پستی ثبت نشده است.";

  const prompt = `${getPersianDateContext()}
بر اساس آخرین پست‌های امروز کانال «تعطیلی مدارس شیراز و فارس»، یک پیام کوتاه و رسمی «جمع‌بندی شبانه وضعیت مدارس برای فردا» بنویس:
- با توجه به تاریخ دقیق امروز، نام روز فردا را درست بنویس.
- اگر در پست‌های امروز تعطیلی یا غیرحضوری شدن برای فردا اعلام شده، خلاصه دقیق شهرها و مقاطع را بنویس.
- اگر هیچ تصمیم قطعی برای تعطیلی فردا در پست‌های امروز اعلام نشده، هرگز ادعای قطعی دایر بودن مدارس نکن؛ فقط بنویس که تا این لحظه اطلاعیه رسمی مبنی بر تعطیلی یا غیرحضوری شدن مدارس استان فارس برای فردا صادر نشده است و در صورت اعلام هرگونه تصمیم جدید، بلافاصله اطلاع‌رسانی خواهد شد.
- با تیتر «🌙 جمع‌بندی شبانه وضعیت مدارس فارس» شروع کن. بدون ** و بدون امضا.

پست‌های امروز کانال:
${postsBlock}`;

  const summary = cleanText(await callGemini(env, [{ text: prompt }], 0.2));
  const finalPost = formatWithSignature(summary, 4090);
  const isSleep = await getSleepMode(env);

  if (!manual && isSleep) {
    const res = await tg(cfg, "sendMessage", {
      chat_id: cfg.CHANNEL_ID,
      text: finalPost,
      disable_web_page_preview: true,
      reply_markup: cfg.CHANNEL_BUTTON,
    });
    if (res.ok) {
      await addDailyArchive(env, cfg, res.result?.message_id, summary);
      const baleRes = await publishToBale(cfg, { text: finalPost });
      const targetLabel = baleRes.ok
        ? "در تلگرام و بله"
        : baleRes.skipped
          ? "در تلگرام"
          : "در تلگرام (⚠️ ارسال به بله ناموفق بود)";
      await tg(cfg, "sendMessage", { chat_id: cfg.ADMIN_ID, text: `🌙 جمع‌بندی شبانه ساعت ۲۲ خودکار ${targetLabel} منتشر شد.` });
      return true;
    }
    return false;
  } else {
    const res = await tg(cfg, "sendMessage", {
      chat_id: cfg.ADMIN_ID,
      text: finalPost,
      disable_web_page_preview: true,
      reply_markup: buildKeyboard({ withBtn: true }),
    });
    return !!res?.ok;
  }
}

// --- رصد خودکار هواشناسی (۷ صبح)، جمع‌بندی (۲۲)، بایگانی (۲۳) و آلودگی هوا ---
async function runAutoWeatherAndAqi(env) {
  if (!env.BOT_KV) return;
  const cfg = getConfig(env);
  const { hour, dateKey } = getTehranTimeParts();

  if (hour === 7) {
    const doneKey = `daily_hava_${dateKey}`;
    if (!(await env.BOT_KV.get(doneKey))) {
      try {
        const w = await getFarsWeatherReport();
        const res = await tg(cfg, "sendMessage", {
          chat_id: cfg.ADMIN_ID,
          text: formatExpandableHtml(w.title, w.lines),
          parse_mode: "HTML",
          reply_markup: buildKeyboard({
            withBtn: true,
            extraTopBtn: { text: "🖼️ تبدیل هواشناسی به پوستر گرافیکی", callback_data: "hgen" },
          }),
        });
        if (res?.ok) await env.BOT_KV.put(doneKey, "1", { expirationTtl: 86400 });
      } catch (e) {
        console.error("Daily weather error:", e);
      }
    }
  }

  if (hour === 22) {
    const nightKey = `nightly_${dateKey}`;
    if (!(await env.BOT_KV.get(nightKey))) {
      try {
        const ok = await runNightlySummary(env, { manual: false });
        if (ok) await env.BOT_KV.put(nightKey, "1", { expirationTtl: 86400 });
      } catch (e) {
        console.error("Nightly summary error:", e);
      }
    }
  }

  if (hour === 23) {
    const archKey = `daily_arch_sent_${dateKey}`;
    if (!(await env.BOT_KV.get(archKey))) {
      try {
        const ok = await sendDailyArchiveReport(env, cfg, cfg.ADMIN_ID, { updateMemberSnapshot: true });
        if (ok) await env.BOT_KV.put(archKey, "1", { expirationTtl: 86400 });
      } catch (e) {
        console.error("Daily archive error:", e);
      }
    }
  }

  try {
    const lastAlert = Number((await env.BOT_KV.get("last_aqi_alert_ts")) || "0");
    if (Date.now() - lastAlert > 3 * 60 * 60 * 1000) {
      const shiraz = FARS_CITIES[0];
      const res = await fetchWithTimeout(
        `https://air-quality-api.open-meteo.com/v1/air-quality?latitude=${shiraz.lat}&longitude=${shiraz.lon}&current=us_aqi&timezone=Asia%2FTehran`,
        {},
        8000
      );
      if (!res.ok) return;
      const data = await res.json();
      const aqi = data?.current?.us_aqi;
      if (typeof aqi === "number" && aqi >= 150) {
        const report = await getFarsAqiReport();
        await tg(cfg, "sendMessage", {
          chat_id: cfg.ADMIN_ID,
          text: `🚨 هشدار فوری آلودگی هوای شیراز!\nشاخص AQI شیراز به ${Math.round(aqi)} (${aqiToFa(aqi)}) رسید.`,
        });
        const sentRep = await tg(cfg, "sendMessage", {
          chat_id: cfg.ADMIN_ID,
          text: formatExpandableHtml(report.title, report.lines),
          parse_mode: "HTML",
          reply_markup: buildKeyboard({ withBtn: true }),
        });
        if (sentRep?.ok) await env.BOT_KV.put("last_aqi_alert_ts", String(Date.now()));
      }
    }
  } catch (e) {
    console.error("AQI alert error:", e);
  }
}

async function downloadTelegramPhotoBase64(cfg, photos) {
  const bestPhoto = photos[photos.length - 1];
  const fileInfo = await tg(cfg, "getFile", { file_id: bestPhoto.file_id });
  if (!fileInfo.ok || !fileInfo.result?.file_path) throw new Error("دریافت فایل عکس ناموفق بود.");
  const filePath = fileInfo.result.file_path;
  const imgRes = await fetchWithTimeout(`https://api.telegram.org/file/bot${cfg.BOT_TOKEN}/${filePath}`, {}, 12000);
  if (!imgRes.ok) throw new Error("دانلود عکس ناموفق بود.");
  const base64Image = arrayBufferToBase64(await imgRes.arrayBuffer());
  const mimeType = filePath.toLowerCase().endsWith(".png") ? "image/png" : "image/jpeg";
  return { base64Image, mimeType, filePath };
}

// --- موتور رندر پوستر با سرور پشتیبان (Multi-Fallback) ---
async function sendPosterAsDirectPhoto(cfg, chatId, posterPageUrl, caption, replyMarkup) {
  const urls = [
    `https://image.thum.io/get/width/1080/crop/1080/wait/2/noanimate/${posterPageUrl}`,
    `https://image.thum.io/get/width/1080/crop/1080/noanimate/${posterPageUrl}`,
    `https://s0.wp.com/mshots/v1/${encodeURIComponent(posterPageUrl)}?w=1080&h=1080`,
  ];
  for (const shotUrl of urls) {
    try {
      const imgRes = await fetchWithTimeout(shotUrl, { headers: { "User-Agent": "Mozilla/5.0" } }, 15000);
      const contentType = imgRes.headers.get("content-type") || "";
      if (imgRes.ok && contentType.startsWith("image/")) {
        const ab = await imgRes.arrayBuffer();
        if (ab.byteLength > 8000) {
          const form = new FormData();
          form.append("chat_id", String(chatId));
          if (caption) form.append("caption", caption.slice(0, 1020));
          if (replyMarkup) form.append("reply_markup", JSON.stringify(replyMarkup));
          form.append("photo", new Blob([ab], { type: contentType }), "poster.png");
          const tgRes = await fetchWithTimeout(`${cfg.TELEGRAM_API}/sendPhoto`, { method: "POST", body: form }, 20000);
          const tgData = await tgRes.json();
          if (tgData.ok) return tgData;
        }
      }
    } catch {}
  }
  return { ok: false };
}

function renderWatermarkHtml(logoUrl, photoDataUri) {
  const safeLogo = escapeHtml(logoUrl);
  return `<!DOCTYPE html><html lang="fa"><head><meta charset="UTF-8"/><link href="https://fonts.googleapis.com/css2?family=Vazirmatn:wght@700;900&display=swap" rel="stylesheet"><style>*{box-sizing:border-box;margin:0;padding:0}body{width:1080px;height:1080px;background:#0b1120;display:flex;align-items:center;justify-content:center;position:relative;overflow:hidden;font-family:'Vazirmatn',sans-serif}.bg{position:absolute;inset:0;width:100%;height:100%;object-fit:cover;filter:blur(28px) brightness(0.45);transform:scale(1.1)}.main-img{position:relative;z-index:2;max-width:100%;max-height:100%;object-fit:contain;box-shadow:0 20px 60px rgba(0,0,0,0.6)}.wm{position:absolute;bottom:34px;right:34px;z-index:5;display:flex;align-items:center;gap:14px;background:rgba(15,23,42,0.78);backdrop-filter:blur(12px);border:1.5px solid rgba(255,255,255,0.28);padding:12px 24px;border-radius:999px;color:#fff;font-size:28px;font-weight:900;box-shadow:0 10px 30px rgba(0,0,0,0.45)}.wm img{width:46px;height:46px;border-radius:12px;object-fit:cover}</style></head><body><img class="bg" src="${photoDataUri}"/><img class="main-img" src="${photoDataUri}"/><div class="wm"><img src="${safeLogo}" onerror="this.style.display='none'"/><span>@TatiliFars</span></div></body></html>`;
}

function renderGridPosterHtml(logoUrl, badgeText, rawText, accent = "#38bdf8") {
  const safeLogo = escapeHtml(logoUrl);
  const lines = (rawText || "").split("\n").map((l) => l.trim()).filter(Boolean);
  const title = lines[0] || badgeText;
  const rows = lines.slice(1).filter((l) => !l.includes("@TatiliFars") && !l.includes("تعطیلی مدارس شیراز"));
  const itemsHtml = rows
    .slice(0, 10)
    .map((row) => `<div class="row">${escapeHtml(row.replace(/^▪️\s*/, ""))}</div>`)
    .join("");

  return `<!DOCTYPE html><html lang="fa" dir="rtl"><head><meta charset="UTF-8"/><link href="https://fonts.googleapis.com/css2?family=Vazirmatn:wght@500;700;900&display=swap" rel="stylesheet"><style>*{box-sizing:border-box;margin:0;padding:0}body{width:1080px;height:1080px;font-family:'Vazirmatn',sans-serif;background:linear-gradient(145deg,#09111f,#0f2942 55%,#0b192c);display:flex;align-items:center;justify-content:center;padding:48px;color:#f8fafc}.card{width:100%;height:100%;background:rgba(255,255,255,0.09);backdrop-filter:blur(24px);border:1.5px solid rgba(255,255,255,0.22);border-radius:40px;padding:44px 50px;display:flex;flex-direction:column;justify-content:space-between;box-shadow:0 28px 70px rgba(0,0,0,0.45)}.head{display:flex;justify-content:space-between;align-items:center;margin-bottom:24px}.title{font-size:34px;font-weight:900;color:#fff}.pill{background:${accent};color:#08101e;font-size:22px;font-weight:900;padding:8px 22px;border-radius:999px}.list{display:flex;flex-direction:column;gap:14px;flex:1;justify-content:center}.row{background:rgba(255,255,255,0.1);border:1px solid rgba(255,255,255,0.16);border-radius:18px;padding:15px 22px;font-size:25px;font-weight:700;color:#f1f5f9}.footer{margin-top:22px;padding-top:20px;border-top:1px solid rgba(255,255,255,0.18);display:flex;justify-content:space-between;align-items:center;font-size:25px;font-weight:700;color:rgba(255,255,255,0.88)}.brand{display:flex;align-items:center;gap:14px}.logo{width:52px;height:52px;border-radius:14px;object-fit:cover}</style></head><body><div class="card"><div class="head"><div class="title">${escapeHtml(title)}</div><div class="pill">${escapeHtml(badgeText)}</div></div><div class="list">${itemsHtml || `<div class="row">${escapeHtml(rawText)}</div>`}</div><div class="footer"><span class="brand"><img class="logo" src="${safeLogo}" onerror="this.style.display='none'"/><span>تعطیلی مدارس شیراز و فارس</span></span><span dir="ltr">@TatiliFars</span></div></div></body></html>`;
}

function renderPosterHtml(logoUrl, theme, rawText, catKey = "etela") {
  const safeLogo = escapeHtml(logoUrl);
  const text = (rawText || "").trim();
  const len = text.length;
  let fontSize = 42, lineHeight = 1.85;
  if (len > 750) { fontSize = 23; lineHeight = 1.6; }
  else if (len > 550) { fontSize = 26; lineHeight = 1.65; }
  else if (len > 380) { fontSize = 30; lineHeight = 1.7; }
  else if (len > 220) { fontSize = 35; lineHeight = 1.78; }

  const safeText = escapeHtml(text).replace(/\n/g, "<br>");
  const badgeLabel = POSTER_CATEGORIES[catKey] ?? "";
  const themes = {
    dark: { bg: "linear-gradient(135deg,#0f172a,#090d16)", card: "#131c31", border: "1.5px solid rgba(148,163,184,0.25)", badgeBg: "#38bdf8", badgeColor: "#0f172a", textColor: "#f8fafc", footerColor: "#94a3b8" },
    glass: { bg: "linear-gradient(135deg,#0f172a,#1d4ed8 50%,#0284c7)", card: "rgba(255,255,255,0.16)", border: "2px solid rgba(255,255,255,0.35)", badgeBg: "rgba(255,255,255,0.24)", badgeColor: "#fff", textColor: "#fff", footerColor: "rgba(255,255,255,0.9)" },
    urgent: { bg: "linear-gradient(135deg,#450a0a,#991b1b 50%,#0f172a)", card: "rgba(15,23,42,0.86)", border: "2px solid rgba(248,113,113,0.65)", badgeBg: "#ef4444", badgeColor: "#fff", textColor: "#fff", footerColor: "#fca5a5" },
  };
  const t = themes[theme] || themes.dark;

  return `<!DOCTYPE html><html lang="fa" dir="rtl"><head><meta charset="UTF-8"/><link href="https://fonts.googleapis.com/css2?family=Vazirmatn:wght@400;700;900&display=swap" rel="stylesheet"><style>*{box-sizing:border-box;margin:0;padding:0}body{width:1080px;height:1080px;font-family:'Vazirmatn',sans-serif;background:${t.bg};display:flex;align-items:center;justify-content:center;padding:56px;overflow:hidden}.card{width:100%;height:100%;background:${t.card};border:${t.border};border-radius:42px;padding:52px 58px;display:flex;flex-direction:column;justify-content:space-between;box-shadow:0 24px 64px rgba(0,0,0,0.4)}.badge{align-self:flex-start;background:${t.badgeBg};color:${t.badgeColor};font-weight:900;font-size:28px;padding:12px 30px;border-radius:999px;margin-bottom:24px;flex-shrink:0}.content{color:${t.textColor};font-size:${fontSize}px;line-height:${lineHeight};font-weight:700;flex:1;display:flex;align-items:center;overflow:hidden;word-break:break-word}.footer{margin-top:30px;padding-top:24px;flex-shrink:0;border-top:1px solid rgba(255,255,255,0.2);display:flex;justify-content:space-between;align-items:center;color:${t.footerColor};font-size:27px;font-weight:700}.brand{display:flex;align-items:center;gap:16px}.logo{width:58px;height:58px;border-radius:16px;object-fit:cover}</style></head><body><div class="card">${badgeLabel ? `<div class="badge">${escapeHtml(badgeLabel)}</div>` : ""}<div class="content"><div>${safeText}</div></div><div class="footer"><span class="brand"><img class="logo" src="${safeLogo}" onerror="this.style.display='none'"/><span>تعطیلی مدارس شیراز و فارس</span></span><span dir="ltr">@TatiliFars</span></div></div></body></html>`;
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

function aqiToFa(aqi) {
  if (aqi <= 50) return "🟢 پاک";
  if (aqi <= 100) return "🟡 قابل قبول";
  if (aqi <= 150) return "🟠 ناسالم برای گروه‌های حساس";
  if (aqi <= 200) return "🔴 ناسالم برای همه";
  return "🟣 بسیار ناسالم";
}

async function getFarsWeatherReport() {
  const lats = FARS_CITIES.map((c) => c.lat).join(",");
  const lons = FARS_CITIES.map((c) => c.lon).join(",");
  const res = await fetchWithTimeout(
    `https://api.open-meteo.com/v1/forecast?latitude=${lats}&longitude=${lons}&current=temperature_2m,weather_code&daily=temperature_2m_max,temperature_2m_min,precipitation_probability_max&timezone=Asia%2FTehran&forecast_days=3`,
    {},
    10000
  );
  if (!res.ok) throw new Error(`خطای سرویس هواشناسی (HTTP ${res.status})`);
  const raw = await res.json();
  const list = Array.isArray(raw) ? raw : [raw];
  const todayFa = new Intl.DateTimeFormat("fa-IR-u-ca-persian", { weekday: "long", day: "numeric", month: "long", timeZone: "Asia/Tehran" }).format(new Date());
  const lines = [`📅 ${todayFa}`, ""];
  FARS_CITIES.forEach((city, i) => {
    const item = list[i];
    if (!item?.current || !item?.daily) return;
    const now = Math.round(item.current.temperature_2m);
    const min = Math.round(item.daily.temperature_2m_min[0]);
    const max = Math.round(item.daily.temperature_2m_max[0]);
    const rain = Math.max(
      item.daily.precipitation_probability_max?.[0] ?? 0,
      item.daily.precipitation_probability_max?.[1] ?? 0,
      item.daily.precipitation_probability_max?.[2] ?? 0
    );
    let line = `▪️ ${city.name}: ${weatherCodeToFa(item.current.weather_code)} | فعلی ${now}° (${min}° تا ${max}°)`;
    if (rain >= 15) line += ` | 💧 بارش ۳روزه ${rain}٪`;
    lines.push(line);
  });
  return { title: "🌤 وضعیت آب‌وهوای استان فارس", lines };
}

async function getFarsAqiReport() {
  const lats = FARS_CITIES.map((c) => c.lat).join(",");
  const lons = FARS_CITIES.map((c) => c.lon).join(",");
  const res = await fetchWithTimeout(
    `https://air-quality-api.open-meteo.com/v1/air-quality?latitude=${lats}&longitude=${lons}&current=us_aqi&timezone=Asia%2FTehran`,
    {},
    10000
  );
  if (!res.ok) throw new Error(`خطای سرویس آلودگی هوا (HTTP ${res.status})`);
  const raw = await res.json();
  const list = Array.isArray(raw) ? raw : [raw];
  const todayFa = new Intl.DateTimeFormat("fa-IR-u-ca-persian", { weekday: "long", day: "numeric", month: "long", timeZone: "Asia/Tehran" }).format(new Date());
  const lines = [`📅 ${todayFa}`, ""];
  FARS_CITIES.forEach((city, i) => {
    const aqi = list[i]?.current?.us_aqi;
    if (typeof aqi === "number") lines.push(`▪️ ${city.name}: شاخص ${Math.round(aqi)} (${aqiToFa(aqi)})`);
  });
  return { title: "🌫 وضعیت کیفیت و آلودگی هوای استان فارس", lines };
}

async function sendStatusReport(env, cfg, chatId) {
  const [
    isSleep,
    isEmergency,
    modelKey,
    schedList,
    watchList,
    sourceChannels,
    trustedList,
    pinnedList,
    autoDelList,
    memberCount,
  ] = await Promise.all([
    getSleepMode(env),
    getEmergencyMode(env),
    getActiveModelKey(env),
    getScheduledPosts(env),
    getWatchKeywords(env),
    getSourceChannels(env, cfg),
    getTrustedChannels(env),
    getPinnedPosts(env),
    getAutoDeletes(env),
    getChannelMemberCount(cfg),
  ]);
  const baleReady = !!(cfg.BALE_TOKEN && cfg.BALE_CHANNEL_ID);
  const nowParts = getTehranTimeParts();

  await tg(cfg, "sendMessage", {
    chat_id: chatId,
    text: [
      "🛠 وضعیت ربات روی Cloudflare Workers",
      `📅 ${getPersianDateContext()}`,
      `🕒 ساعت فعلی تهران: ${formatDualTime(nowParts.hour, nowParts.minute)}`,
      `👥 اعضای فعلی کانال: ${typeof memberCount === "number" ? memberCount.toLocaleString("en-US") : "نامشخص"}`,
      `🤖 مدل فعال: ${AVAILABLE_MODELS[modelKey].id}`,
      `🛡 کلید امنیتی Webhook: ${cfg.WEBHOOK_SECRET ? "فعال ✅" : "تنظیم نشده ⚠️"}`,
      `🌙 حالت خواب: ${isSleep ? "روشن ✅" : "خاموش"}`,
      `🚨 حالت اضطراری: ${isEmergency ? "روشن 🚨" : "خاموش"}`,
      `🤫 ساعات بی‌خبری (۱ تا ۵:۳۰): ${isQuietHours() ? "در حال استراحت" : "فعال"}`,
      `💾 حافظه دائمی KV: ${env.BOT_KV ? "متصل ✅" : "تنظیم نشده ⚠️"}`,
      `🔄 انتشار هم‌زمان بله: ${baleReady ? `متصل (${cfg.BALE_CHANNEL_ID}) ✅` : "تنظیم نشده"}`,
      `📡 پایش هوشمند: ${sourceChannels.length} کانال | 🌐 RSS: ${RSS_FEEDS.length}`,
      `🛡 منابع معتبر (/trusted): ${trustedList.length ? trustedList.map((c) => "@" + c).join(" ، ") : "فقط RSS (کانالی ثبت نشده)"}`,
      `📌 سنجاق ۱۲ساعته: ${pinnedList.length} | ⏳ حذف موقت ۲۴ساعته: ${autoDelList.length}`,
      `🔔 کلمات کلیدی: ${watchList.length ? watchList.join(" ، ") : "ندارد"}`,
      `⏰ پست‌های زمان‌بندی‌شده: ${schedList.length}`,
      `📊 آمار نشست فعلی: انتشار ${stats.published} | AI ${stats.aiRewrites} | OCR ${stats.ocrCount} | پوستر ${stats.postersCount} | خودکار ${stats.autoFound}`,
    ].join("\n"),
  });
}

async function handleUpdate(env, update, baseUrl) {
  const cfg = getConfig(env);

  if (update.my_chat_member) {
    const mcm = update.my_chat_member;
    const targetChat = mcm.chat;
    const status = mcm.new_chat_member?.status;
    if (targetChat && ["member", "administrator"].includes(status)) {
      const targetId = String(targetChat.id);
      const targetUser = targetChat.username ? `@${targetChat.username}` : "";
      const allowed = [cfg.CHANNEL_ID, cfg.BACKUP_CHANNEL_ID].filter(Boolean).map((x) => x.toLowerCase());
      const isAllowed = allowed.includes(targetId.toLowerCase()) || (targetUser && allowed.includes(targetUser.toLowerCase()));
      if (!isAllowed) {
        await tg(cfg, "leaveChat", { chat_id: targetChat.id });
        await tg(cfg, "sendMessage", {
          chat_id: cfg.ADMIN_ID,
          text: `🚨 [حفاظت گروه/کانال]\nربات به یک چت ناشناس اضافه شد و بلافاصله خارج شد:\n📌 نام: ${targetChat.title || "نامشخص"}\n🆔 شناسه: ${targetId} ${targetUser}`,
        });
      }
    }
    return;
  }

  if (update.callback_query) {
    const cb = update.callback_query;
    if (String(cb.from.id) !== cfg.ADMIN_ID) {
      await handleUnauthorizedAccess(env, cfg, cb.from, `کلیک روی دکمه: ${cb.data || ""}`);
      return;
    }
    if (!cb.message) return;
    const data = cb.data || "";
    const chatId = cb.message.chat.id;
    const messageId = cb.message.message_id;

    if (data.startsWith("pan:")) {
      const act = data.slice(4);
      if (act === "toggle_sleep") {
        const next = !(await getSleepMode(env));
        await setSleepMode(env, next);
        const panel = await buildAdminPanel(env);
        await tg(cfg, "editMessageText", { chat_id: chatId, message_id: messageId, text: panel.text, parse_mode: "HTML", reply_markup: panel.reply_markup });
        await tg(cfg, "answerCallbackQuery", { callback_query_id: cb.id, text: next ? "🌙 حالت خواب روشن شد" : "☀️ حالت خواب خاموش شد" });
        return;
      }
      if (act === "toggle_emg") {
        const next = !(await getEmergencyMode(env));
        await setEmergencyMode(env, next);
        const panel = await buildAdminPanel(env);
        await tg(cfg, "editMessageText", { chat_id: chatId, message_id: messageId, text: panel.text, parse_mode: "HTML", reply_markup: panel.reply_markup });
        await tg(cfg, "answerCallbackQuery", { callback_query_id: cb.id, text: next ? "🚨 حالت اضطراری روشن شد" : "✅ حالت اضطراری خاموش شد" });
        return;
      }
      if (act === "backup") {
        await tg(cfg, "answerCallbackQuery", { callback_query_id: cb.id, text: "💾 در حال ساخت فایل بکاپ..." });
        await sendBackupDocument(env, cfg, chatId);
        return;
      }
      if (act === "check") {
        await tg(cfg, "answerCallbackQuery", { callback_query_id: cb.id, text: "🔎 پایش شروع شد..." });
        const sourceChannels = await getSourceChannels(env, cfg);
        const waitMsg = await tg(cfg, "sendMessage", { chat_id: chatId, text: `🔎 در حال پایش ${sourceChannels.length} کانال (متن + عکس) و ${RSS_FEEDS.length} خبرگزاری...` });
        const res = await runAutoMonitor(env, { forceAutoPublish: false, windowMinutes: 30, manual: true });
        if (waitMsg?.result?.message_id) {
          await tg(cfg, "editMessageText", {
            chat_id: chatId,
            message_id: waitMsg.result.message_id,
            text: `✅ پایش هوشمند انجام شد.\n📡 کانال‌ها: ${res.channels} | 🌐 RSS: ${res.rssCount}\n📄 مطالب بررسی‌شده: ${res.checkedCount}\n🚨 خبرهای مرتبط: ${res.foundCount}`,
          });
        }
        return;
      }
      if (act === "status") {
        await tg(cfg, "answerCallbackQuery", { callback_query_id: cb.id });
        await sendStatusReport(env, cfg, chatId);
        return;
      }
      if (act === "archive") {
        await tg(cfg, "answerCallbackQuery", { callback_query_id: cb.id });
        await sendDailyArchiveReport(env, cfg, chatId);
        return;
      }
      if (act === "sources") {
        await tg(cfg, "answerCallbackQuery", { callback_query_id: cb.id });
        const sources = await getSourceChannels(env, cfg);
        const trusted = await getTrustedChannels(env);
        await tg(cfg, "sendMessage", {
          chat_id: chatId,
          text: `📡 کانال‌های تحت پایش:\n${sources.length ? sources.map((c, i) => `${i + 1}. @${c}`).join("\n") : "خالی"}\n\n🛡 منابع معتبر:\n${trusted.length ? trusted.map((c, i) => `${i + 1}. @${c}`).join("\n") : "فقط RSS"}\n\nمدیریت: /addch ، /delch ، /trust ، /untrust`,
        });
        return;
      }
      if (act === "watch") {
        await tg(cfg, "answerCallbackQuery", { callback_query_id: cb.id });
        const list = await getWatchKeywords(env);
        await tg(cfg, "sendMessage", {
          chat_id: chatId,
          text: list.length ? `🔔 کلمات کلیدی فعال:\n${list.map((k, i) => `${i + 1}. ${k}`).join("\n")}\n\nحذف: /unwatch کلمه` : "📭 کلمه کلیدی ثبت نشده.\nافزودن: /watch کلمه",
        });
        return;
      }
      if (act === "hava") {
        await tg(cfg, "answerCallbackQuery", { callback_query_id: cb.id, text: "🌤 در حال دریافت هواشناسی..." });
        try {
          const w = await getFarsWeatherReport();
          await tg(cfg, "sendMessage", {
            chat_id: chatId,
            text: formatExpandableHtml(w.title, w.lines),
            parse_mode: "HTML",
            reply_markup: buildKeyboard({ withBtn: true, extraTopBtn: { text: "🖼️ تبدیل هواشناسی به پوستر گرافیکی", callback_data: "hgen" } }),
          });
        } catch (err) {
          await tg(cfg, "sendMessage", { chat_id: chatId, text: `⚠️ خطا در دریافت هواشناسی: ${err.message}` });
        }
        return;
      }
      if (act === "aqi") {
        await tg(cfg, "answerCallbackQuery", { callback_query_id: cb.id, text: "🌫 در حال دریافت آلودگی هوا..." });
        try {
          const a = await getFarsAqiReport();
          await tg(cfg, "sendMessage", { chat_id: chatId, text: formatExpandableHtml(a.title, a.lines), parse_mode: "HTML", reply_markup: buildKeyboard({ withBtn: true }) });
        } catch (err) {
          await tg(cfg, "sendMessage", { chat_id: chatId, text: `⚠️ خطا در دریافت آلودگی هوا: ${err.message}` });
        }
        return;
      }
      if (act === "matrix") {
        await tg(cfg, "answerCallbackQuery", { callback_query_id: cb.id, text: "📅 در حال ساخت جدول..." });
        const wait = await tg(cfg, "sendMessage", { chat_id: chatId, text: "📅 در حال ساخت جدول وضعیت شهرهای استان فارس..." });
        try {
          const html = await generateCityMatrix(env);
          if (wait?.result?.message_id) {
            await tg(cfg, "editMessageText", {
              chat_id: chatId,
              message_id: wait.result.message_id,
              text: html,
              parse_mode: "HTML",
              reply_markup: buildKeyboard({ withBtn: true, extraTopBtn: { text: "🖼️ تبدیل جدول به پوستر گرافیکی", callback_data: "mgen" } }),
            });
          }
        } catch (err) {
          if (wait?.result?.message_id) {
            await tg(cfg, "editMessageText", { chat_id: chatId, message_id: wait.result.message_id, text: `⚠️ خطا: ${err.message}` });
          }
        }
        return;
      }
      if (act === "merge") {
        await tg(cfg, "answerCallbackQuery", { callback_query_id: cb.id });
        const buf = await getMergeBuffer(env);
        if (buf.length < 2) {
          await tg(cfg, "sendMessage", { chat_id: chatId, text: "⚠️ حداقل ۲ خبر متنی پشت‌سرهم به ربات بفرست، بعد دکمه «🧩 ادغام خبرها» رو بزن." });
          return;
        }
        const wait = await tg(cfg, "sendMessage", { chat_id: chatId, text: `🧩 در حال ادغام ${buf.length} خبر اخیر...` });
        try {
          const mergePrompt = `${getPersianDateContext()}\nتو سردبیر کانال «تعطیلی مدارس شیراز و فارس» هستی. این ${buf.length} خبر جداگانه را با هم ادغام کن و یک اطلاعیه جامع، منظم و بدون تکرار بنویس:\n- خط اول یک تیتر کوتاه و جامع (شروع با 🔴 یا 📢).\n- بعد از یک خط خالی، جزئیات شهرها و مقاطع را با ▪️ مرتب جدا کن.\n- هیچ نام کانال دیگر، لینک، آیدی، ** یا امضا نگذار.\n\nخبرها:\n${buf.map((t, i) => `--- خبر ${i + 1} ---\n${t}`).join("\n\n")}`;
          const merged = cleanText(await callGemini(env, [{ text: mergePrompt }], 0.2));
          await clearMergeBuffer(env);
          if (wait?.result?.message_id) {
            await tg(cfg, "editMessageText", { chat_id: chatId, message_id: wait.result.message_id, text: formatStyledNewsHtml(merged, 4090), parse_mode: "HTML", reply_markup: buildKeyboard({ withBtn: true, isRewritten: true }) });
          }
        } catch (err) {
          if (wait?.result?.message_id) {
            await tg(cfg, "editMessageText", { chat_id: chatId, message_id: wait.result.message_id, text: `⚠️ خطا در ادغام: ${err.message}` });
          }
        }
        return;
      }
      if (act === "tpl") {
        await tg(cfg, "answerCallbackQuery", { callback_query_id: cb.id });
        await tg(cfg, "sendMessage", {
          chat_id: chatId,
          text: "📝 قالب آماده را انتخاب کن:",
          reply_markup: {
            inline_keyboard: [
              [{ text: "📌 هنوز اطلاعیه‌ای صادر نشده", callback_data: "tpl:1" }],
              [{ text: "🛡 تکذیب شایعه تعطیلی", callback_data: "tpl:2" }],
              [{ text: "✅ فردا همه مدارس حضوری است", callback_data: "tpl:3" }],
              [{ text: "⏳ جلسه در حال برگزاری است", callback_data: "tpl:4" }],
            ],
          },
        });
        return;
      }
      if (act === "sched") {
        await tg(cfg, "answerCallbackQuery", { callback_query_id: cb.id });
        const list = await getScheduledPosts(env);
        if (list.length === 0) {
          await tg(cfg, "sendMessage", { chat_id: chatId, text: "📭 هیچ پست زمان‌بندی‌شده‌ای در صف نیست.\n(روی پست ریپلای کن و بنویس: /schedule 19:30 یا /schedule +3 19:30 یا /schedule سه‌شنبه 20:00)" });
          return;
        }
        await tg(cfg, "sendMessage", { chat_id: chatId, text: formatSchedulesListText(list) });
        return;
      }
      if (act === "model") {
        const cur = await getActiveModelKey(env);
        const next = cur === "lite" ? "flash" : "lite";
        await setActiveModelKey(env, next);
        const panel = await buildAdminPanel(env);
        await tg(cfg, "editMessageText", { chat_id: chatId, message_id: messageId, text: panel.text, parse_mode: "HTML", reply_markup: panel.reply_markup });
        await tg(cfg, "answerCallbackQuery", { callback_query_id: cb.id, text: `🤖 مدل تغییر کرد به ${AVAILABLE_MODELS[next].id}` });
        return;
      }
      if (act === "night") {
        await tg(cfg, "answerCallbackQuery", { callback_query_id: cb.id, text: "🌙 در حال ساخت جمع‌بندی شبانه..." });
        try {
          await runNightlySummary(env, { manual: true });
        } catch (err) {
          await tg(cfg, "sendMessage", { chat_id: chatId, text: `⚠️ خطا در ساخت جمع‌بندی شبانه: ${err.message}` });
        }
        return;
      }
      return;
    }

    if (data.startsWith("askdel:")) {
      const [, chId, c, b = "1"] = data.split(":");
      await tg(cfg, "editMessageReplyMarkup", {
        chat_id: chatId,
        message_id: messageId,
        reply_markup: {
          inline_keyboard: [
            [{ text: "🗑 بله، همین الان از کانال پاک کن", callback_data: `dodel:${chId}:${c}:${b}` }],
            [{ text: "🔙 انصراف", callback_data: `backpub:${chId}:${c}:${b}` }],
          ],
        },
      });
      await tg(cfg, "answerCallbackQuery", { callback_query_id: cb.id, text: "مطمئنی از کانال پاک بشه؟" });
      return;
    }
    if (data.startsWith("dodel:")) {
      const [, chId] = data.split(":");
      const res = await tg(cfg, "deleteMessage", { chat_id: cfg.CHANNEL_ID, message_id: Number(chId) });
      if (res.ok) {
        await tg(cfg, "editMessageReplyMarkup", {
          chat_id: chatId,
          message_id: messageId,
          reply_markup: { inline_keyboard: [[{ text: "🗑 این پست از کانال حذف شد", callback_data: "noop" }]] },
        });
        await tg(cfg, "answerCallbackQuery", { callback_query_id: cb.id, text: "✅ از کانال حذف شد!" });
      } else {
        await tg(cfg, "answerCallbackQuery", { callback_query_id: cb.id, text: "⚠️ حذف ناموفق بود." });
      }
      return;
    }
    if (data.startsWith("askfix:")) {
      const [, chId, c, b = "1"] = data.split(":");
      await tg(cfg, "editMessageReplyMarkup", {
        chat_id: chatId,
        message_id: messageId,
        reply_markup: {
          inline_keyboard: [
            [{ text: "⚠️ بله، برچسب «اصلاحیه / تکذیب» بزن", callback_data: `dofix:${chId}:${c}:${b}` }],
            [{ text: "🔙 انصراف", callback_data: `backpub:${chId}:${c}:${b}` }],
          ],
        },
      });
      await tg(cfg, "answerCallbackQuery", { callback_query_id: cb.id, text: "برچسب اصلاحیه اضافه می‌شه" });
      return;
    }
    if (data.startsWith("dofix:")) {
      const [, chId, c, b = "1"] = data.split(":");
      const isCap = c === "1";
      const withBtn = b === "1";
      const orig = isCap ? cb.message.caption || "" : cb.message.text || "";
      const prefix = "⚠️ [اصلاحیه / تکذیب شد]\n\n";
      if (orig.startsWith("⚠️ [اصلاحیه / تکذیب شد]")) {
        await tg(cfg, "editMessageReplyMarkup", {
          chat_id: chatId,
          message_id: messageId,
          reply_markup: buildPublishedKeyboard(chId, isCap, "⚠️ برچسب اصلاحیه زده شد (ریپلای = ویرایش)", withBtn),
        });
        await tg(cfg, "answerCallbackQuery", { callback_query_id: cb.id, text: "⚠️ این برچسب قبلاً ثبت شده است." });
        return;
      }
      const maxLen = isCap ? 1020 : 4090;
      const updated = `${prefix}${orig}`.slice(0, maxLen);
      const editBody = {
        chat_id: cfg.CHANNEL_ID,
        message_id: Number(chId),
        [isCap ? "caption" : "text"]: updated,
      };
      if (withBtn) editBody.reply_markup = cfg.CHANNEL_BUTTON;
      const res = await tg(cfg, isCap ? "editMessageCaption" : "editMessageText", editBody);
      if (res.ok) {
        const pubKb = buildPublishedKeyboard(chId, isCap, "⚠️ برچسب اصلاحیه زده شد (ریپلای = ویرایش)", withBtn);
        await tg(cfg, isCap ? "editMessageCaption" : "editMessageText", {
          chat_id: chatId,
          message_id: messageId,
          [isCap ? "caption" : "text"]: updated,
          reply_markup: pubKb,
        });
        await tg(cfg, "answerCallbackQuery", { callback_query_id: cb.id, text: "✅ برچسب اصلاحیه ثبت شد!" });
      } else {
        await tg(cfg, "answerCallbackQuery", { callback_query_id: cb.id, text: `⚠️ خطا: ${res?.description || "ویرایش ناموفق بود"}` });
      }
      return;
    }
    if (data.startsWith("backpub:")) {
      const [, chId, c, b = "1"] = data.split(":");
      await tg(cfg, "editMessageReplyMarkup", {
        chat_id: chatId,
        message_id: messageId,
        reply_markup: buildPublishedKeyboard(chId, c === "1", "✅ منتشر شد (ریپلای = ویرایش)", b === "1"),
      });
      await tg(cfg, "answerCallbackQuery", { callback_query_id: cb.id });
      return;
    }

    if (data === "noop" || data.startsWith("pubinfo:")) {
      await tg(cfg, "answerCallbackQuery", {
        callback_query_id: cb.id,
        text: data.startsWith("pubinfo:") ? "برای ویرایش متن در کانال، روی همین پیام ریپلای کن." : undefined,
      });
      return;
    }
    if (data === "cancel") {
      await tg(cfg, "deleteMessage", { chat_id: chatId, message_id: messageId });
      await tg(cfg, "answerCallbackQuery", { callback_query_id: cb.id, text: "❌ لغو شد" });
      return;
    }
    if (data === "confirm_clear_sched") {
      await saveScheduledPosts(env, []);
      await tg(cfg, "editMessageText", { chat_id: chatId, message_id: messageId, text: "🗑 صف پست‌های زمان‌بندی‌شده پاک شد." });
      await tg(cfg, "answerCallbackQuery", { callback_query_id: cb.id, text: "✅ پاک شد" });
      return;
    }
    if (data.startsWith("menu:")) {
      const [, targetMenu, b, r, p] = data.split(":");
      await tg(cfg, "editMessageReplyMarkup", {
        chat_id: chatId,
        message_id: messageId,
        reply_markup: buildKeyboard({ withBtn: b === "1", isRewritten: r === "1", isPhoto: p === "1", menu: targetMenu }),
      });
      await tg(cfg, "answerCallbackQuery", { callback_query_id: cb.id });
      return;
    }
    if (data.startsWith("ptheme:")) {
      const [, theme, b, r, p] = data.split(":");
      await tg(cfg, "editMessageReplyMarkup", {
        chat_id: chatId,
        message_id: messageId,
        reply_markup: buildKeyboard({ withBtn: b === "1", isRewritten: r === "1", isPhoto: p === "1", menu: "pcat", theme }),
      });
      await tg(cfg, "answerCallbackQuery", { callback_query_id: cb.id, text: "تیتر بالای پوستر رو انتخاب کن" });
      return;
    }
    if (data.startsWith("ask:")) {
      const [, action, b, r, p] = data.split(":");
      await tg(cfg, "editMessageReplyMarkup", {
        chat_id: chatId,
        message_id: messageId,
        reply_markup: buildConfirmKeyboard(action, b, r, p),
      });
      await tg(cfg, "answerCallbackQuery", { callback_query_id: cb.id, text: "مطمئنی؟ تایید رو بزن" });
      return;
    }
    if (data.startsWith("do:")) {
      const [, action, bStr] = data.split(":");
      const withBtn = bStr === "1";
      const postText = cb.message.text || cb.message.caption || "";
      const photoFileId = cb.message.photo?.length ? cb.message.photo[cb.message.photo.length - 1].file_id : null;
      const videoFileId = cb.message.video ? cb.message.video.file_id : null;

      if (action === "pubpeak" || action === "pubdelay") {
        if (!env.BOT_KV) {
          await tg(cfg, "answerCallbackQuery", { callback_query_id: cb.id, text: "⚠️ BOT_KV متصل نیست!" });
          return;
        }
        const list = await getScheduledPosts(env);
        let targetTs;
        let timeStr;
        let tag = "";
        if (action === "pubpeak") {
          targetTs = computeExactTargetTs(20, 30);
          timeStr = formatDualTime(20, 30);
          tag = "(اوج بازدید)";
        } else {
          const now = Date.now();
          const nearWindow = now + 30 * 60 * 1000;
          const lastNearTs = list
            .filter((it) => Number(it.targetTs) > now && Number(it.targetTs) <= nearWindow)
            .reduce((max, it) => Math.max(max, Number(it.targetTs) || 0), now);
          targetTs = Math.ceil((lastNearTs + 3 * 60 * 1000) / 60000) * 60000;
          const tParts = getTehranTimeParts(new Date(targetTs));
          timeStr = formatDualTime(tParts.hour, tParts.minute);
          tag = "(ضداسپم)";
        }
        list.push({
          id: Date.now(),
          targetTs,
          timeStr,
          tag,
          type: photoFileId ? "photo" : videoFileId ? "video" : "text",
          fileId: photoFileId || videoFileId || null,
          text: postText,
          withBtn,
          retries: 0,
        });
        const saved = await saveScheduledPosts(env, list);
        if (!saved) {
          await tg(cfg, "answerCallbackQuery", { callback_query_id: cb.id, text: "⚠️ خطا در ذخیره در BOT_KV!" });
          return;
        }
        const dayLabel = getScheduleDayLabel(targetTs);
        await tg(cfg, "editMessageReplyMarkup", {
          chat_id: chatId,
          message_id: messageId,
          reply_markup: { inline_keyboard: [[{ text: `⏰ ${dayLabel} ${timeStr} ${tag}`, callback_data: "noop" }]] },
        });
        await tg(cfg, "answerCallbackQuery", { callback_query_id: cb.id, text: `✅ در صف ${dayLabel} ${timeStr} قرار گرفت!` });
        return;
      }

      const rm = withBtn ? cfg.CHANNEL_BUTTON : undefined;
      const isCap = !cb.message.text && typeof cb.message.caption === "string";
      const silent = action === "pub1";
      const shouldPin = action === "pubpin";
      const isTemp = action === "pubtemp";
      const copyBody = { chat_id: cfg.CHANNEL_ID, from_chat_id: chatId, message_id: messageId, disable_notification: silent };
      if (rm) copyBody.reply_markup = rm;
      const res = await tg(cfg, "copyMessage", copyBody);
      if (res.ok && res.result?.message_id) {
        stats.published += 1;
        const chId = res.result.message_id;
        publishedChannelMsgMap.set(messageId, { channelMsgId: chId, isCaption: isCap, withBtn });
        if (shouldPin) {
          await tg(cfg, "pinChatMessage", { chat_id: cfg.CHANNEL_ID, message_id: chId });
          await scheduleAutoUnpin(env, chId, 12);
        }
        if (isTemp) {
          await scheduleAutoDelete(env, chId, 24);
        }
        if (action === "pubboth" && cfg.BACKUP_CHANNEL_ID) {
          await tg(cfg, "copyMessage", { ...copyBody, chat_id: cfg.BACKUP_CHANNEL_ID });
        }

        await addClosureHistory(env, postText);
        await addDailyArchive(env, cfg, chId, postText);
        await trackNewsWave(env);
        await markPostAsHandled(env, null, postText);
        const baleRes = await publishToBale(cfg, { text: postText, photoFileId });
        const extraNote = shouldPin ? " + سنجاق ۱۲ساعته" : isTemp ? " + حذف ۲۴ساعته" : "";
        const statusLabel = baleRes.ok ? `✅ تلگرام + بله${extraNote}` : `✅ تلگرام${extraNote}`;

        await tg(cfg, "editMessageReplyMarkup", {
          chat_id: chatId,
          message_id: messageId,
          reply_markup: buildPublishedKeyboard(chId, isCap, statusLabel, withBtn),
        });
        await tg(cfg, "answerCallbackQuery", { callback_query_id: cb.id, text: "✅ منتشر شد!" });
      } else {
        await tg(cfg, "answerCallbackQuery", { callback_query_id: cb.id, text: `⚠️ خطا در ارسال: ${res?.description || "نامشخص"}` });
      }
      return;
    }

    if (data === "mgen" || data === "hgen") {
      const bodyText = stripSignature(cb.message.text || cb.message.caption || "");
      await tg(cfg, "answerCallbackQuery", { callback_query_id: cb.id, text: "🖼️ در حال ساخت پوستر گرافیکی..." });
      const kind = data === "mgen" ? "matrix" : "hava";
      const posterPageUrl = `${baseUrl}?grid=1&kind=${kind}&t=${utf8ToBase64Url(bodyText.slice(0, 1100))}`;
      stats.postersCount += 1;
      const photoRes = await sendPosterAsDirectPhoto(cfg, chatId, posterPageUrl, formatWithSignature(bodyText.slice(0, 900), 1020), buildKeyboard({ withBtn: true, isPhoto: true }));
      if (!photoRes.ok) await tg(cfg, "sendMessage", { chat_id: chatId, text: "⚠️ سرور رندر پوستر شلوغ است، دوباره بزن." });
      return;
    }
    if (data === "watermark") {
      if (!cb.message.photo?.length) return;
      await tg(cfg, "answerCallbackQuery", { callback_query_id: cb.id, text: "💧 در حال افزودن واترمارک..." });
      try {
        const bestPhoto = cb.message.photo[cb.message.photo.length - 1];
        const fileInfo = await tg(cfg, "getFile", { file_id: bestPhoto.file_id });
        if (!fileInfo.ok || !fileInfo.result?.file_path) throw new Error("خطا در دریافت عکس");
        const fp = fileInfo.result.file_path;
        const exp = Date.now() + 5 * 60 * 1000;
        const sig = await signWatermarkUrl(cfg.WEBHOOK_SECRET, fp, exp);
        const wmUrl = `${baseUrl}?wm=1&fp=${encodeURIComponent(fp)}&exp=${exp}&sig=${encodeURIComponent(sig)}`;
        const caption = cb.message.caption || SIGNATURE;
        const photoRes = await sendPosterAsDirectPhoto(cfg, chatId, wmUrl, caption, buildKeyboard({ withBtn: true, isPhoto: true }));
        if (!photoRes.ok) await tg(cfg, "sendMessage", { chat_id: chatId, text: "⚠️ سرور رندر واترمارک شلوغ است، دوباره بزن." });
      } catch (err) {
        await tg(cfg, "sendMessage", { chat_id: chatId, text: `⚠️ خطا در واترمارک: ${err.message}` });
      }
      return;
    }
    if (data.startsWith("pgen:")) {
      const [, theme = "glass", cat = "etela"] = data.split(":");
      const bodyText = stripSignature(cb.message.text || cb.message.caption || "");
      await tg(cfg, "answerCallbackQuery", { callback_query_id: cb.id, text: "🖼️ در حال ساخت پوستر..." });
      const posterPageUrl = `${baseUrl}?poster=1&theme=${theme}&cat=${cat}&t=${utf8ToBase64Url(bodyText.slice(0, 950))}`;
      stats.postersCount += 1;
      const photoRes = await sendPosterAsDirectPhoto(cfg, chatId, posterPageUrl, formatWithSignature(bodyText.slice(0, 900), 1020), buildKeyboard({ withBtn: true, isPhoto: true }));
      if (!photoRes.ok) await tg(cfg, "sendMessage", { chat_id: chatId, text: "⚠️ سرور رندر پوستر شلوغ است، دوباره بزن." });
      return;
    }
    if (data.startsWith("ocr:")) {
      const [, bStr] = data.split(":");
      if (!cb.message.photo?.length) return;
      await tg(cfg, "answerCallbackQuery", { callback_query_id: cb.id, text: "📸 در حال خواندن متن عکس..." });
      try {
        stats.ocrCount += 1;
        const { base64Image, mimeType } = await downloadTelegramPhotoBase64(cfg, cb.message.photo);
        const extracted = cleanText(
          await callGemini(
            env,
            [
              { text: `${getPersianDateContext()}\nفقط تیتر اصلی و پیام کلیدی این تصویر را برای کانال «تعطیلی مدارس شیراز و فارس» کوتاه و رسمی بنویس. هرگونه آیدی، لینک، واترمارک یا نام کانال‌های دیگر را کاملاً حذف کن. بدون ** و بدون امضا.` },
              { inlineData: { mimeType, data: base64Image } },
            ],
            0.2
          )
        );
        await tg(cfg, "editMessageCaption", {
          chat_id: chatId,
          message_id: messageId,
          caption: formatWithSignature(extracted, 1020),
          reply_markup: buildKeyboard({ withBtn: bStr === "1", isRewritten: true, isPhoto: true }),
        });
      } catch (err) {
        await tg(cfg, "sendMessage", { chat_id: chatId, text: `⚠️ خطا در OCR: ${err.message}` });
      }
      return;
    }
    if (data.startsWith("verify:")) {
      const isCaption = !cb.message.text && typeof cb.message.caption === "string";
      const bodyText = stripSignature(isCaption ? cb.message.caption : cb.message.text || "");
      await tg(cfg, "answerCallbackQuery", { callback_query_id: cb.id, text: "🔍 در حال راستی‌آزمایی خبر..." });
      try {
        const verifyPrompt = `${getPersianDateContext()}\nتو کارشناس راستی‌آزمایی اخبار تعطیلی مدارس هستی. متن زیر را بررسی کن و در حداکثر ۴ خط خیلی کوتاه و شفاف به ادمین گزارش بده:\n1. وضعیت اعتبار: (🟢 رسمی / 🟡 نیازمند بررسی / 🔴 مشکوک به شایعه)\n2. دلیل کوتاه\n3. پیشنهاد به ادمین. بدون ** بنویس.\n\nمتن خبر:\n${bodyText}`;
        const report = await callGemini(env, [{ text: verifyPrompt }], 0.15);
        await tg(cfg, "sendMessage", { chat_id: chatId, reply_to_message_id: messageId, text: `🔍 نتیجه راستی‌آزمایی:\n\n${report.replace(/\*\*/g, "")}` });
      } catch (err) {
        await tg(cfg, "sendMessage", { chat_id: chatId, text: `⚠️ خطا در راستی‌آزمایی: ${err.message}` });
      }
      return;
    }
    if (data.startsWith("cleanai:") || data.startsWith("ai:") || data.startsWith("sum:") || data.startsWith("split:")) {
      const [mode, bStr, pStr] = data.split(":");
      const isCaption = !cb.message.text && typeof cb.message.caption === "string";
      const rawBody = stripSignature(isCaption ? cb.message.caption : cb.message.text || "");
      const bodyText = cleanText(rawBody);
      await tg(cfg, "answerCallbackQuery", {
        callback_query_id: cb.id,
        text: mode === "cleanai" ? "🧹 در حال پاک‌سازی هوشمند..." : "✨ در حال پردازش AI...",
      });

      const isEmergency = await getEmergencyMode(env);
      const history = await getClosureHistory(env);
      const historyBlock =
        history.length > 0
          ? `\nآخرین تصمیم‌های منتشرشده قبلی در کانال:\n${history.slice(0, 3).map((h, i) => `${i + 1}. ${h.text}`).join("\n")}\n`
          : "";

      const antiSpamRules = `قوانین مهم:\n- هرگونه نام کانال، پیج یا رسانه غیررسمی دیگر، آیدی (@...)، لینک، اسم پیام‌رسان‌ها، هشتگ و جملات تبلیغاتی را کاملاً حذف کن.\n- نام نهادهای رسمی را حفظ کن.\n- بدون ** و بدون امضا.`;

      const prompts = {
        cleanai: `فقط لینک‌ها، آیدی‌ها، هشتگ‌ها، اسم کانال‌های دیگر و جملات تبلیغاتی را از متن زیر حذف کن. متن اصلی خبر را تغییر نده. بدون ** و بدون امضا.\n\nمتن ورودی:\n${rawBody}`,
        ai: `${getPersianDateContext()}\nتو سردبیر کانال «تعطیلی مدارس شیراز و فارس» هستی. ${isEmergency ? "حالت اضطراری فعال است." : ""} متن زیر را رسمی و خوانا بازنویسی کن (خط اول تیتر، سپس یک خط خالی و جزئیات با ▪️).\n${historyBlock}\n${antiSpamRules}\n\nمتن ورودی:\n${bodyText}`,
        sum: `${getPersianDateContext()}\nمتن زیر را با یک تیتر کوتاه در خط اول و حداکثر ۳ خط کلیدی با ▪️ خلاصه کن.\n${antiSpamRules}\n\nمتن ورودی:\n${bodyText}`,
        split: `${getPersianDateContext()}\nمتن زیر را با یک تیتر کوتاه در خط اول و تفکیک دقیق مقاطع تحصیلی و شهرها با ▪️ مرتب کن.\n${antiSpamRules}\n\nمتن ورودی:\n${bodyText}`,
      };
      try {
        stats.aiRewrites += 1;
        const out = cleanText(await callGemini(env, [{ text: prompts[mode] }], mode === "cleanai" ? 0.05 : 0.25));
        const useStyledHtml = mode !== "cleanai";
        const finalOut = useStyledHtml
          ? formatStyledNewsHtml(out, isCaption ? 1020 : 4090)
          : formatWithSignature(out, isCaption ? 1020 : 4090);
        const kb = buildKeyboard({ withBtn: bStr === "1", isRewritten: true, isPhoto: pStr === "1" });
        const extra = useStyledHtml ? { parse_mode: "HTML" } : {};
        if (isCaption) {
          await tg(cfg, "editMessageCaption", { chat_id: chatId, message_id: messageId, caption: finalOut, reply_markup: kb, ...extra });
        } else {
          await tg(cfg, "editMessageText", { chat_id: chatId, message_id: messageId, text: finalOut, disable_web_page_preview: true, reply_markup: kb, ...extra });
        }
      } catch (err) {
        await tg(cfg, "sendMessage", { chat_id: chatId, text: `⚠️ خطا: ${err.message}` });
      }
      return;
    }
    if (data.startsWith("tog:")) {
      const [, newB, r, p] = data.split(":");
      await tg(cfg, "editMessageReplyMarkup", {
        chat_id: chatId,
        message_id: messageId,
        reply_markup: buildKeyboard({ withBtn: newB === "1", isRewritten: r === "1", isPhoto: p === "1" }),
      });
      await tg(cfg, "answerCallbackQuery", { callback_query_id: cb.id });
      return;
    }
    if (data.startsWith("tpl:")) {
      const tplText = TEMPLATES[data.split(":")[1]];
      if (tplText) {
        await tg(cfg, "sendMessage", { chat_id: chatId, text: formatWithSignature(tplText, 4090), reply_markup: buildKeyboard({ withBtn: true }) });
        await tg(cfg, "answerCallbackQuery", { callback_query_id: cb.id, text: "✅ قالب آماده شد" });
      }
      return;
    }
    if (data.startsWith("setmodel:")) {
      const key = data.split(":")[1];
      if (AVAILABLE_MODELS[key]) {
        await setActiveModelKey(env, key);
        await tg(cfg, "editMessageText", { chat_id: chatId, message_id: messageId, text: `✅ مدل تغییر کرد به: ${AVAILABLE_MODELS[key].label}` });
      }
      return;
    }
    return;
  }

  const msg = update.message;
  if (!msg) return;

  const senderId = String(msg.from?.id || msg.chat.id || "");
  if (senderId !== cfg.ADMIN_ID || String(msg.chat.id) !== cfg.ADMIN_ID) {
    const contentPreview = msg.text || msg.caption || (msg.photo ? "[ارسال عکس]" : msg.video ? "[ارسال ویدیو]" : "[رسانه/فایل]");
    await handleUnauthorizedAccess(env, cfg, msg.from || msg.chat, contentPreview);
    return;
  }

  const chatId = msg.chat.id;
  const textCmd = (msg.text || "").trim();
  const normalizedCmd = toEnglishDigits(textCmd);

  if (textCmd === "/panel" || textCmd === "/start") {
    const panel = await buildAdminPanel(env);
    await tg(cfg, "sendMessage", { chat_id: chatId, text: panel.text, parse_mode: "HTML", reply_markup: panel.reply_markup });
    return;
  }

  if (textCmd === "/backup") {
    await sendBackupDocument(env, cfg, chatId);
    return;
  }

  if (textCmd === "/archive") {
    await sendDailyArchiveReport(env, cfg, chatId);
    return;
  }

  if (textCmd.startsWith("/trust ")) {
    const ch = textCmd.slice(7).trim().replace(/^@/, "").replace(/^https?:\/\/t\.me\//i, "");
    if (!ch) return;
    const list = await getTrustedChannels(env);
    if (!list.some((c) => c.toLowerCase() === ch.toLowerCase())) {
      list.push(ch);
      await saveTrustedChannels(env, list);
    }
    await tg(cfg, "sendMessage", { chat_id: chatId, text: `🛡 کانال @${ch} به لیست «منابع معتبر» اضافه شد.` });
    return;
  }

  if (textCmd.startsWith("/untrust ")) {
    const ch = textCmd.slice(9).trim().replace(/^@/, "").replace(/^https?:\/\/t\.me\//i, "");
    const list = (await getTrustedChannels(env)).filter((c) => c.toLowerCase() !== ch.toLowerCase());
    await saveTrustedChannels(env, list);
    await tg(cfg, "sendMessage", { chat_id: chatId, text: `🗑 کانال @${ch} از لیست منابع معتبر حذف شد.` });
    return;
  }

  if (textCmd === "/trusted") {
    const list = await getTrustedChannels(env);
    await tg(cfg, "sendMessage", {
      chat_id: chatId,
      text: list.length ? `🛡 کانال‌های معتبر:\n${list.map((c, i) => `${i + 1}. @${c}`).join("\n")}` : "🛡 لیست کانال‌های معتبر خالی است (فقط خبرگزاری‌های RSS معتبرند).",
    });
    return;
  }

  if (textCmd.startsWith("/addch ")) {
    const ch = textCmd.slice(7).trim().replace(/^@/, "").replace(/^https?:\/\/t\.me\//i, "");
    if (!ch) return;
    const list = await getSourceChannels(env, cfg);
    if (!list.some((c) => c.toLowerCase() === ch.toLowerCase())) {
      list.push(ch);
      await saveSourceChannels(env, list);
    }
    await tg(cfg, "sendMessage", { chat_id: chatId, text: `📡 کانال @${ch} به لیست پایش اضافه شد.` });
    return;
  }

  if (textCmd.startsWith("/delch ")) {
    const ch = textCmd.slice(7).trim().replace(/^@/, "").replace(/^https?:\/\/t\.me\//i, "");
    const list = (await getSourceChannels(env, cfg)).filter((c) => c.toLowerCase() !== ch.toLowerCase());
    await saveSourceChannels(env, list);
    await tg(cfg, "sendMessage", { chat_id: chatId, text: `🗑 کانال @${ch} حذف شد.` });
    return;
  }

  if (textCmd === "/channels") {
    const list = await getSourceChannels(env, cfg);
    await tg(cfg, "sendMessage", {
      chat_id: chatId,
      text: `📡 کانال‌های تحت پایش:\n${list.length ? list.map((c, i) => `${i + 1}. @${c}`).join("\n") : "خالی"}\n\n🌐 خبرگزاری‌های RSS:\n${RSS_FEEDS.map((f) => `▪️ ${f.name}`).join("\n")}`,
    });
    return;
  }

  if (normalizedCmd === "/merge" || normalizedCmd.startsWith("/merge ")) {
    const parsedCount = Number(normalizedCmd.split(/\s+/)[1]);
    const countArg = Number.isFinite(parsedCount) && parsedCount >= 2 ? Math.min(Math.floor(parsedCount), 6) : 5;
    const buf = await getMergeBuffer(env);
    if (buf.length < 2) {
      await tg(cfg, "sendMessage", { chat_id: chatId, text: "⚠️ حداقل ۲ خبر متنی پشت‌سرهم به ربات بفرست، بعد /merge رو بزن." });
      return;
    }
    const items = buf.slice(-countArg);
    const wait = await tg(cfg, "sendMessage", { chat_id: chatId, text: `🧩 در حال ادغام ${items.length} خبر اخیر...` });
    try {
      const mergePrompt = `${getPersianDateContext()}\nتو سردبیر کانال «تعطیلی مدارس شیراز و فارس» هستی. این ${items.length} خبر را ادغام کن و یک اطلاعیه جامع و مرتب با ▪️ بنویس. بدون ** و بدون امضا.\n\n${items.map((t, i) => `--- خبر ${i + 1} ---\n${t}`).join("\n\n")}`;
      const merged = cleanText(await callGemini(env, [{ text: mergePrompt }], 0.2));
      await clearMergeBuffer(env);
      if (wait?.result?.message_id) {
        await tg(cfg, "editMessageText", {
          chat_id: chatId,
          message_id: wait.result.message_id,
          text: formatStyledNewsHtml(merged, 4090),
          parse_mode: "HTML",
          reply_markup: buildKeyboard({ withBtn: true, isRewritten: true }),
        });
      }
    } catch (err) {
      if (wait?.result?.message_id) {
        await tg(cfg, "editMessageText", { chat_id: chatId, message_id: wait.result.message_id, text: `⚠️ خطا در ادغام: ${err.message}` });
      }
    }
    return;
  }

  if (textCmd === "/emergency") {
    const nextState = !(await getEmergencyMode(env));
    await setEmergencyMode(env, nextState);
    await tg(cfg, "sendMessage", { chat_id: chatId, text: nextState ? "🚨 حالت اضطراری روشن شد!" : "✅ حالت اضطراری خاموش شد." });
    return;
  }

  if (textCmd === "/matrix") {
    const wait = await tg(cfg, "sendMessage", { chat_id: chatId, text: "📅 در حال ساخت جدول وضعیت شهرهای استان فارس..." });
    try {
      const html = await generateCityMatrix(env);
      if (wait?.result?.message_id) {
        await tg(cfg, "editMessageText", {
          chat_id: chatId,
          message_id: wait.result.message_id,
          text: html,
          parse_mode: "HTML",
          reply_markup: buildKeyboard({ withBtn: true, extraTopBtn: { text: "🖼️ تبدیل جدول به پوستر گرافیکی", callback_data: "mgen" } }),
        });
      }
    } catch (err) {
      if (wait?.result?.message_id) {
        await tg(cfg, "editMessageText", { chat_id: chatId, message_id: wait.result.message_id, text: `⚠️ خطا: ${err.message}` });
      }
    }
    return;
  }

  if (textCmd.startsWith("/watch ")) {
    const kw = textCmd.slice(7).trim();
    if (!kw) return;
    const list = await getWatchKeywords(env);
    if (!list.includes(kw)) {
      list.push(kw);
      await saveWatchKeywords(env, list);
    }
    await tg(cfg, "sendMessage", { chat_id: chatId, text: `🔔 کلمه کلیدی «${kw}» اضافه شد.` });
    return;
  }

  if (textCmd.startsWith("/unwatch ")) {
    const kw = textCmd.slice(9).trim();
    const list = (await getWatchKeywords(env)).filter((item) => item !== kw);
    await saveWatchKeywords(env, list);
    await tg(cfg, "sendMessage", { chat_id: chatId, text: `🗑 کلمه «${kw}» حذف شد.` });
    return;
  }

  if (textCmd === "/watchlist") {
    const list = await getWatchKeywords(env);
    await tg(cfg, "sendMessage", { chat_id: chatId, text: list.length ? `🔔 کلمات کلیدی:\n${list.map((k, i) => `${i + 1}. ${k}`).join("\n")}` : "📭 کلمه کلیدی ثبت نشده." });
    return;
  }

  if (textCmd === "/sleep") {
    const nextState = !(await getSleepMode(env));
    await setSleepMode(env, nextState);
    await tg(cfg, "sendMessage", { chat_id: chatId, text: nextState ? "🌙 حالت خواب روشن شد!" : "☀️ حالت خواب خاموش شد." });
    return;
  }

  if (textCmd === "/check") {
    const sourceChannels = await getSourceChannels(env, cfg);
    const waitMsg = await tg(cfg, "sendMessage", { chat_id: chatId, text: `🔎 در حال پایش ${sourceChannels.length} کانال و ${RSS_FEEDS.length} خبرگزاری...` });
    const res = await runAutoMonitor(env, { forceAutoPublish: false, windowMinutes: 30, manual: true });
    if (waitMsg?.result?.message_id) {
      await tg(cfg, "editMessageText", {
        chat_id: chatId,
        message_id: waitMsg.result.message_id,
        text: `✅ پایش انجام شد.\n📡 کانال‌ها: ${res.channels} | 🌐 RSS: ${res.rssCount}\n📄 بررسی‌شده: ${res.checkedCount}\n🚨 مرتبط: ${res.foundCount}`,
      });
    }
    return;
  }

  if (textCmd === "/night") {
    await tg(cfg, "sendMessage", { chat_id: chatId, text: "🌙 در حال آماده‌سازی جمع‌بندی شبانه..." });
    try {
      await runNightlySummary(env, { manual: true });
    } catch (err) {
      await tg(cfg, "sendMessage", { chat_id: chatId, text: `⚠️ خطا در جمع‌بندی شبانه: ${err.message}` });
    }
    return;
  }

  // --- تغییر ساعت/روز پست زمان‌بندی‌شده (پشتیبانی از چندروزه + ساعت ۲۴ و ۱۲ ساعته) ---
  if (normalizedCmd.startsWith("/reschedule")) {
    const m = normalizedCmd.match(/^\/reschedule\s+(\d+)\s+(.+)$/i);
    const list = await getScheduledPosts(env);
    if (!m) {
      await tg(cfg, "sendMessage", {
        chat_id: chatId,
        text: "⏰ راهنمای تغییر زمان:\n/reschedule شماره [روز] ساعت\nمثال: /reschedule 1 19:30\nمثال چندروزه: /reschedule 1 +3 19:30 یا /reschedule 1 سه‌شنبه 20:00",
      });
      return;
    }
    const idx = Number(m[1]);
    const parsed = parseScheduleDateTime(m[2]);
    if (parsed?.error === "past_today") {
      await tg(cfg, "sendMessage", { chat_id: chatId, text: "⚠️ این ساعت برای «امروز» گذشته است. ساعت آینده وارد کن یا از «فردا» استفاده کن." });
      return;
    }
    if (idx < 1 || idx > list.length || !parsed) {
      await tg(cfg, "sendMessage", { chat_id: chatId, text: "⚠️ شماره پست یا زمان واردشده معتبر نیست." });
      return;
    }
    const { hour: targetH, minute: targetM, targetTs: newTargetTs } = parsed;
    const timeStr = formatDualTime(targetH, targetM);

    list[idx - 1].targetTs = newTargetTs;
    list[idx - 1].timeStr = timeStr;
    list[idx - 1].tag = "";
    list[idx - 1].retries = 0;
    const saved = await saveScheduledPosts(env, list);
    await tg(cfg, "sendMessage", {
      chat_id: chatId,
      text: saved
        ? `✅ زمان پست شماره ${idx} با موفقیت به ${getScheduleDayLabel(newTargetTs)} ساعت ${timeStr} تغییر کرد!`
        : "⚠️ خطا در ذخیره تغییرات در BOT_KV.",
    });
    return;
  }

  if (normalizedCmd.startsWith("/unschedule")) {
    const idx = Number(normalizedCmd.split(/\s+/)[1]);
    const list = await getScheduledPosts(env);
    if (!idx || idx < 1 || idx > list.length) {
      await tg(cfg, "sendMessage", {
        chat_id: chatId,
        text: list.length ? `⚠️ شماره معتبر وارد کن (بین ۱ تا ${list.length}).\nمثال: /unschedule 1` : "📭 صف زمان‌بندی خالی است.",
      });
      return;
    }
    const removed = list.splice(idx - 1, 1)[0];
    await saveScheduledPosts(env, list);
    await tg(cfg, "sendMessage", {
      chat_id: chatId,
      text: `🗑 پست شماره ${idx} (ساعت ${removed.timeStr}) از صف زمان‌بندی حذف شد.\nباقیمانده در صف: ${list.length}`,
    });
    return;
  }

  // --- زمان‌بندی جدید (پشتیبانی از +N روز، فردا/پس‌فردا، روز هفته و ساعت ۲۴/۱۲ ساعته) ---
  if (normalizedCmd.startsWith("/schedule")) {
    if (!env.BOT_KV) {
      await tg(cfg, "sendMessage", { chat_id: chatId, text: "⚠️ برای زمان‌بندی باید BOT_KV متصل باشد." });
      return;
    }
    const match = normalizedCmd.match(/^\/schedule\s+(.+)$/i);
    if (!match || !msg.reply_to_message) {
      await tg(cfg, "sendMessage", {
        chat_id: chatId,
        text: "⏰ راهنمای زمان‌بندی:\nروی متن، عکس یا ویدیو ریپلای کن و بنویس:\n• /schedule 19:30 یا /schedule 7:30 PM\n• /schedule +3 19:30 (۳ روز بعد)\n• /schedule فردا 08:00 یا /schedule پس‌فردا 10:00\n• /schedule سه‌شنبه 20:30",
      });
      return;
    }
    const parsed = parseScheduleDateTime(match[1]);
    if (parsed?.error === "past_today") {
      await tg(cfg, "sendMessage", { chat_id: chatId, text: "⚠️ این ساعت برای «امروز» گذشته است. ساعت آینده وارد کن یا از «فردا» استفاده کن." });
      return;
    }
    if (!parsed) {
      await tg(cfg, "sendMessage", { chat_id: chatId, text: "⚠️ زمان واردشده معتبر نیست." });
      return;
    }
    const { hour: targetH, minute: targetM, targetTs } = parsed;
    const timeStr = formatDualTime(targetH, targetM);

    const rep = msg.reply_to_message;
    const repRaw = rep.text || rep.caption || "";
    const repText = repRaw.includes(SIGNATURE) ? repRaw : formatWithSignature(cleanText(repRaw), rep.photo || rep.video ? 1020 : 4090);

    const list = await getScheduledPosts(env);
    list.push({
      id: Date.now(),
      targetTs,
      timeStr,
      tag: "",
      type: rep.photo ? "photo" : rep.video ? "video" : "text",
      fileId: rep.photo ? rep.photo[rep.photo.length - 1].file_id : rep.video ? rep.video.file_id : null,
      text: repText,
      withBtn: true,
      retries: 0,
    });
    const saved = await saveScheduledPosts(env, list);
    await tg(cfg, "sendMessage", {
      chat_id: chatId,
      text: saved
        ? `✅ پست برای ${getScheduleDayLabel(targetTs)} ساعت ${timeStr} زمان‌بندی شد!\nتعداد در صف: ${list.length}`
        : "⚠️ خطا در ذخیره پست زمان‌بندی‌شده در BOT_KV.",
    });
    return;
  }

  if (textCmd === "/schedules") {
    const list = await getScheduledPosts(env);
    if (list.length === 0) {
      await tg(cfg, "sendMessage", { chat_id: chatId, text: "📭 هیچ پست زمان‌بندی‌شده‌ای در صف نیست." });
      return;
    }
    await tg(cfg, "sendMessage", { chat_id: chatId, text: formatSchedulesListText(list) });
    return;
  }

  if (textCmd === "/clear_schedules") {
    await tg(cfg, "sendMessage", {
      chat_id: chatId,
      text: "⚠️ مطمئنی می‌خواهی کل صف پست‌های زمان‌بندی‌شده را پاک کنی؟",
      reply_markup: {
        inline_keyboard: [
          [
            { text: "🗑 بله، همه را پاک کن", callback_data: "confirm_clear_sched" },
            { text: "❌ انصراف", callback_data: "cancel" },
          ],
        ],
      },
    });
    return;
  }

  if (textCmd === "/status") {
    await sendStatusReport(env, cfg, chatId);
    return;
  }

  if (textCmd === "/hava") {
    try {
      const w = await getFarsWeatherReport();
      await tg(cfg, "sendMessage", {
        chat_id: chatId,
        text: formatExpandableHtml(w.title, w.lines),
        parse_mode: "HTML",
        reply_markup: buildKeyboard({ withBtn: true, extraTopBtn: { text: "🖼️ تبدیل هواشناسی به پوستر گرافیکی", callback_data: "hgen" } }),
      });
    } catch (err) {
      await tg(cfg, "sendMessage", { chat_id: chatId, text: `⚠️ خطا در دریافت هواشناسی: ${err.message}` });
    }
    return;
  }

  if (textCmd === "/aqi") {
    try {
      const a = await getFarsAqiReport();
      await tg(cfg, "sendMessage", { chat_id: chatId, text: formatExpandableHtml(a.title, a.lines), parse_mode: "HTML", reply_markup: buildKeyboard({ withBtn: true }) });
    } catch (err) {
      await tg(cfg, "sendMessage", { chat_id: chatId, text: `⚠️ خطا در دریافت آلودگی هوا: ${err.message}` });
    }
    return;
  }

  if (textCmd === "/template") {
    await tg(cfg, "sendMessage", {
      chat_id: chatId,
      text: "📝 قالب آماده را انتخاب کن:",
      reply_markup: {
        inline_keyboard: [
          [{ text: "📌 هنوز اطلاعیه‌ای صادر نشده", callback_data: "tpl:1" }],
          [{ text: "🛡 تکذیب شایعه تعطیلی", callback_data: "tpl:2" }],
          [{ text: "✅ فردا همه مدارس حضوری است", callback_data: "tpl:3" }],
          [{ text: "⏳ جلسه در حال برگزاری است", callback_data: "tpl:4" }],
        ],
      },
    });
    return;
  }

  if (textCmd === "/model") {
    const cur = await getActiveModelKey(env);
    await tg(cfg, "sendMessage", {
      chat_id: chatId,
      text: `🤖 مدل فعلی: ${AVAILABLE_MODELS[cur].label}`,
      reply_markup: {
        inline_keyboard: [
          [{ text: AVAILABLE_MODELS.lite.label, callback_data: "setmodel:lite" }],
          [{ text: AVAILABLE_MODELS.flash.label, callback_data: "setmodel:flash" }],
        ],
      },
    });
    return;
  }

  if (textCmd === "/chat") {
    const nextChat = !(await getAiChatMode(env));
    await setAiChatMode(env, nextChat);
    await tg(cfg, "sendMessage", { chat_id: chatId, text: nextChat ? "💬 چت آزاد AI روشن شد." : "📢 برگشت به حالت مدیریت کانال." });
    return;
  }

  const aiChatMode = await getAiChatMode(env);

  if (msg.reply_to_message && textCmd && !textCmd.startsWith("/") && !aiChatMode) {
    const repliedText = msg.reply_to_message.text || msg.reply_to_message.caption || "";
    const repliedId = msg.reply_to_message.message_id;
    if (msg.reply_to_message.from?.is_bot && repliedText.includes(SIGNATURE)) {
      const isCapReply = !msg.reply_to_message.text && typeof msg.reply_to_message.caption === "string";
      const edited = formatWithSignature(cleanText(textCmd), isCapReply ? 1020 : 4090);
      let pubInfo = publishedChannelMsgMap.get(repliedId);
      if (!pubInfo) {
        const btnData = msg.reply_to_message.reply_markup?.inline_keyboard?.[0]?.[0]?.callback_data || "";
        const m = btnData.match(/^pubinfo:(\d+):([01])(?::([01]))?$/);
        if (m) pubInfo = { channelMsgId: Number(m[1]), isCaption: m[2] === "1", withBtn: m[3] !== "0" };
      }
      if (pubInfo) {
        const editBody = {
          chat_id: cfg.CHANNEL_ID,
          message_id: pubInfo.channelMsgId,
          [pubInfo.isCaption ? "caption" : "text"]: edited,
        };
        if (pubInfo.withBtn !== false) editBody.reply_markup = cfg.CHANNEL_BUTTON;
        const res = await tg(cfg, pubInfo.isCaption ? "editMessageCaption" : "editMessageText", editBody);
        await tg(cfg, "sendMessage", { chat_id: chatId, text: res.ok ? "🔄 پست کانال ویرایش شد!" : `⚠️ خطا در ویرایش پست کانال: ${res?.description || ""}` });
      }
      return;
    }
  }

  if (aiChatMode && textCmd && !textCmd.startsWith("/")) {
    try {
      const reply = await callGemini(env, [{ text: `${getPersianDateContext()}\n${textCmd}` }], 0.6);
      await tg(cfg, "sendMessage", { chat_id: chatId, text: reply.slice(0, 4090) });
    } catch (err) {
      await tg(cfg, "sendMessage", { chat_id: chatId, text: `⚠️ خطای AI: ${err.message}` });
    }
    return;
  }

  const rawText = msg.text || msg.caption || "";
  const cleaned = cleanText(rawText, msg.entities || msg.caption_entities || []);
  if (cleaned) await pushMergeBuffer(env, cleaned);

  if (msg.photo) {
    await tg(cfg, "sendPhoto", { chat_id: chatId, photo: msg.photo[msg.photo.length - 1].file_id, caption: formatWithSignature(cleaned, 1020), reply_markup: buildKeyboard({ withBtn: true, isPhoto: true }) });
  } else if (msg.video) {
    await tg(cfg, "sendVideo", { chat_id: chatId, video: msg.video.file_id, caption: formatWithSignature(cleaned, 1020), reply_markup: buildKeyboard({ withBtn: true }) });
  } else if (msg.text && !textCmd.startsWith("/")) {
    await tg(cfg, "sendMessage", { chat_id: chatId, text: formatWithSignature(cleaned, 4090), disable_web_page_preview: true, reply_markup: buildKeyboard({ withBtn: true }) });
  }
}

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    const cfg = getConfig(env);

    if (request.method === "GET") {
      if (url.searchParams.get("cron") === "1") {
        const reqSecret = url.searchParams.get("secret") || "";
        if (!cfg.WEBHOOK_SECRET || !timingSafeEqual(reqSecret, cfg.WEBHOOK_SECRET)) {
          return new Response("Forbidden", { status: 403 });
        }
        const schedRes = await processScheduledPosts(env).catch((e) => {
          console.error("Cron sched error:", e);
          return { sent: 0, failed: 0 };
        });
        const monitorRes = await runAutoMonitor(env, {
          forceAutoPublish: url.searchParams.get("auto") === "1",
          windowMinutes: 18,
          manual: false,
        }).catch((e) => {
          console.error("Cron monitor error:", e);
          return { checkedCount: 0, foundCount: 0 };
        });
        await Promise.allSettled([
          processAutoUnpins(env),
          processAutoDeletes(env),
          checkNewsWaveEnd(env),
          runAutoWeatherAndAqi(env),
        ]);
        return new Response(JSON.stringify({ ok: true, scheduled: schedRes, monitor: monitorRes }), {
          headers: { "Content-Type": "application/json; charset=utf-8" },
        });
      }
      if (url.searchParams.get("wm") === "1" && url.searchParams.get("fp")) {
        const fp = url.searchParams.get("fp") || "";
        const exp = Number(url.searchParams.get("exp") || "0");
        const sig = url.searchParams.get("sig") || "";
        if (!cfg.WEBHOOK_SECRET || !exp || Date.now() > exp) {
          return new Response("Forbidden", { status: 403 });
        }
        const expectedSig = await signWatermarkUrl(cfg.WEBHOOK_SECRET, fp, exp);
        if (!timingSafeEqual(sig, expectedSig)) {
          return new Response("Forbidden", { status: 403 });
        }
        if (!/^[a-zA-Z0-9_.\-\/]+$/.test(fp) || fp.includes("..")) {
          return new Response("Bad Request", { status: 400 });
        }
        try {
          const imgRes = await fetchWithTimeout(`https://api.telegram.org/file/bot${cfg.BOT_TOKEN}/${fp}`, {}, 12000);
          if (!imgRes.ok) return new Response("Not Found", { status: 404 });
          const mime = imgRes.headers.get("content-type") || "";
          if (!mime.startsWith("image/")) return new Response("Unsupported Media Type", { status: 415 });
          const contentLen = Number(imgRes.headers.get("content-length") || "0");
          if (contentLen > 5 * 1024 * 1024) return new Response("Payload Too Large", { status: 413 });
          const ab = await imgRes.arrayBuffer();
          if (ab.byteLength > 5 * 1024 * 1024) return new Response("Payload Too Large", { status: 413 });
          const b64 = arrayBufferToBase64(ab);
          const photoDataUri = `data:${mime.split(";")[0]};base64,${b64}`;
          return new Response(renderWatermarkHtml(cfg.LOGO_URL, photoDataUri), {
            headers: { "Content-Type": "text/html; charset=utf-8" },
          });
        } catch (e) {
          console.error("Watermark render error:", e);
          return new Response("Error", { status: 500 });
        }
      }
      if (url.searchParams.get("grid") === "1" && url.searchParams.get("t")) {
        let decoded = "تعطیلی مدارس شیراز و فارس";
        try { decoded = base64UrlToUtf8(url.searchParams.get("t")); } catch {}
        const isHava = url.searchParams.get("kind") === "hava";
        return new Response(
          renderGridPosterHtml(
            cfg.LOGO_URL,
            isHava ? "🌤 هواشناسی فارس" : "📅 وضعیت شهرها",
            decoded,
            isHava ? "#38bdf8" : "#f43f5e"
          ),
          { headers: { "Content-Type": "text/html; charset=utf-8" } }
        );
      }
      if (url.searchParams.get("poster") === "1" && url.searchParams.get("t")) {
        let decoded = "تعطیلی مدارس شیراز و فارس";
        try { decoded = base64UrlToUtf8(url.searchParams.get("t")); } catch {}
        return new Response(renderPosterHtml(cfg.LOGO_URL, url.searchParams.get("theme") || "dark", decoded, url.searchParams.get("cat") || "etela"), {
          headers: { "Content-Type": "text/html; charset=utf-8" },
        });
      }
      return new Response("OK");
    }

    if (request.method === "POST") {
      const headerToken = request.headers.get("X-Telegram-Bot-Api-Secret-Token") || "";
      if (!cfg.WEBHOOK_SECRET || !timingSafeEqual(headerToken, cfg.WEBHOOK_SECRET)) {
        return new Response("Unauthorized", { status: 403 });
      }

      let update;
      try {
        update = await request.json();
      } catch {
        return new Response("Bad Request", { status: 400 });
      }

      ctx.waitUntil(
        handleUpdate(env, update, `${url.origin}${url.pathname}`).catch((err) => {
          console.error("handleUpdate error:", err);
        })
      );
      return new Response("OK");
    }

    return new Response("OK");
  },

  async scheduled(event, env, ctx) {
    ctx.waitUntil(
      Promise.allSettled([
        processScheduledPosts(env),
        runAutoMonitor(env, { forceAutoPublish: false, windowMinutes: 18, manual: false }),
        processAutoUnpins(env),
        processAutoDeletes(env),
        checkNewsWaveEnd(env),
        runAutoWeatherAndAqi(env),
      ])
    );
  },
};
```
