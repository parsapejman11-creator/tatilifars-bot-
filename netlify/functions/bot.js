const BOT_TOKEN = process.env.BOT_TOKEN;
const ADMIN_ID = process.env.ADMIN_ID;
const CHANNEL_ID = process.env.CHANNEL_ID || "@TatiliFars";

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

function getGeminiKeys() {
  const keys = [];
  for (const [envName, envVal] of Object.entries(process.env)) {
    if (envVal && /^GEMINI_API_KEY(_\d+)?$/i.test(envName)) {
      envVal
        .split(",")
        .map((k) => k.trim())
        .filter(Boolean)
        .forEach((k) => {
          if (!keys.includes(k)) keys.push(k);
        });
    }
  }
  return keys;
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
      { text: "🔕 ارسال بی‌صدا", callback_data: `pub:1:${b}` },
    ],
  ];

  if (isPhoto) {
    rows.push([{ text: "📸 خواندن متن عکس", callback_data: `ocr:${b}:${r}` }]);
  }

  rows.push([
    {
      text: isRewritten ? "🔄 بازنویسی مجدد با AI" : "✨ بازنویسی با هوش مصنوعی",
      callback_data: `ai:${b}:${p}`,
    },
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

async function callGemini(parts, temperature = 0.3) {
  const keys = getGeminiKeys();
  if (keys.length === 0) {
    throw new Error("هیچ کلید GEMINI_API_KEY در نتلیفای پیدا نشد!");
  }

  let lastError = "پاسخ خالی از سرور جمینای دریافت شد.";

  // امتحان کردن همه کلیدها (و در صورت شلوغی سرور، یک دور تلاش مجدد)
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

async function rewriteWithGemini(text, isCaption = false) {
  const maxNote = isCaption
    ? "طول متن نهایی حداکثر ۷۵۰ کاراکتر باشد."
    : "متن کوتاه، روان، بدون تکرار و خوانا باشد.";

  const prompt = `تو سردبیر اختصاصی کانال تلگرامی «تعطیلی مدارس شیراز و فارس» هستی.
خبر زیر را برای انتشار اختصاصی در کانال ما بازنویسی کن و این قوانین را به شکل ۱۰۰٪ دقیق اجرا کن:
1. لحن رسمی، روان، دقیق و مناسب کانال خبری تلگرام باشد و از تکرار جملات مشابه جلوگیری کن.
2. تمام اطلاعات اصلی خبر شامل نام شهرها، شهرستان‌ها، تاریخ‌ها، مقاطع تحصیلی و جزئیات دقیقاً حفظ شود و هیچ اطلاعاتی از خودت اضافه نکن.
3. نام هر پیج اینستاگرام، کانال تلگرام، رسانه یا صفحه خبری دیگر (مثل آباده نیوز، شیراز نیوز، اخبار فلان شهر و غیره) را کاملاً حذف کن.
4. اگر در متن به اطلاع‌رسانی یا پیگیری خبر از طریق یک پیج یا کانال دیگر اشاره شده بود (مثلاً «از طریق آباده نیوز اطلاع‌رسانی می‌کنیم»)، حتماً آن را به «کانال تعطیلی مدارس شیراز و فارس» تغییر بده (یا بنویس «بلافاصله در کانال تعطیلی مدارس شیراز و فارس اطلاع‌رسانی می‌شود»).
5. فقط نام نهادهای رسمی دولتی (مثل استانداری فارس، اداره کل آموزش و پرورش، هواشناسی، ستاد مدیریت بحران) را در صورت وجود حفظ کن.
6. از علامت‌های مارک‌داون مثل ستاره (**) یا هشتگ تیتر (##) استفاده نکن.
7. هیچ آیدی، لینک، امضا، سلام یا جمله اضافه‌ای مثل «متن بازنویسی‌شده:» ننویس؛ فقط و فقط خودِ متن خبر را برگردان.
8. ${maxNote}

متن خبر:
${text}`;

  return callGemini([{ text: prompt }], 0.35);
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
این تصویر ممکن است اسکرین‌شات اینستاگرام، پوستر خبری یا عکس یک اطلاعیه رسمی باشد. محتوای اصلی خبر داخل تصویر را بخوان و آن را به یک پست خبری مرتب، یکدست و اختصاصی برای کانال ما تبدیل کن.

قوانین بسیار مهم:
1. اسم هر پیج اینستاگرام، کانال تلگرام، واترمارک روی عکس، نام صفحه در بالای اسکرین‌شات، یوزرنیم، تعداد لایک و کامنت و نام رسانه‌های دیگر (مثل آباده نیوز، شیراز نیوز و غیره) را کاملاً نادیده بگیر و اصلاً در متن نیاور.
2. اگر داخل متن تصویر نوشته شده بود که خبر بعدی از طریق پیج یا کانال دیگری اطلاع‌رسانی می‌شود (مثلاً «از طریق آباده نیوز اطلاع‌رسانی می‌کنیم» یا «در استوری ما ببینید»)، حتماً اسم آن پیج/کانال را حذف کن و جایش بنویس «از طریق کانال تعطیلی مدارس شیراز و فارس اطلاع‌رسانی می‌شود».
3. اگر تصویر هم روی عکس تیتر دارد و هم زیرش کپشن، جملات تکراری را ادغام کن و فقط یک متن واحد، کوتاه و بدون تکرار بنویس.
4. تمام جزئیات واقعی خبر (نام شهرها، شهرستان‌ها، تاریخ، روز هفته، مقاطع تحصیلی، ساعت شروع و نام نهادهای رسمی دولتی مثل استانداری یا آموزش و پرورش) را دقیق حفظ کن و هیچ چیزی از خودت نساز.
5. از علامت‌های مارک‌داون مثل ستاره (**) یا هشتگ تیتر (##) استفاده نکن.
6. هیچ آیدی، لینک، امضا یا جمله مقدماتی مثل «متن استخراج‌شده:» ننویس؛ فقط خودِ خبر را برگردان.
7. اگر هیچ متن خبری خوانایی در تصویر وجود نداشت، فقط بنویس: متنی در این تصویر پیدا نشد.`;

  return callGemini(
    [
      { text: prompt },
      { inlineData: { mimeType, data: base64Image } },
    ],
    0.2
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

async function getFarsWeatherReport() {
  const lats = FARS_CITIES.map((c) => c.lat).join(",");
  const lons = FARS_CITIES.map((c) => c.lon).join(",");
  const url = `https://api.open-meteo.com/v1/forecast?latitude=${lats}&longitude=${lons}&current=temperature_2m,weather_code&daily=temperature_2m_max,temperature_2m_min,precipitation_probability_max&timezone=Asia%2FTehran&forecast_days=2`;

  const res = await fetch(url);
  if (!res.ok) {
    throw new Error("سرور هواشناسی پاسخ نداد.");
  }

  const raw = await res.json();
  const list = Array.isArray(raw) ? raw : [raw];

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

exports.handler = async (event) => {
  if (event.httpMethod === "GET") {
    return { statusCode: 200, body: "TatiliFars Bot is active." };
  }

  if (event.httpMethod !== "POST" || !event.body) {
    return { statusCode: 200, body: "OK" };
  }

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
        await tg("deleteMessage", { chat_id: chatId, message_id: messageId });
        await tg("answerCallbackQuery", {
          callback_query_id: cb.id,
          text: "❌ لغو شد",
        });
        return { statusCode: 200, body: "OK" };
      }

      if (data.startsWith("tog:")) {
        const [, newB, r, p] = data.split(":");
        const withBtn = newB === "1";

        await tg("editMessageReplyMarkup", {
          chat_id: chatId,
          message_id: messageId,
          reply_markup: buildKeyboard({
            withBtn,
            isRewritten: r === "1",
            isPhoto: p === "1",
          }),
        });
        await tg("answerCallbackQuery", {
          callback_query_id: cb.id,
          text: withBtn ? "🔗 دکمه عضویت زیر پست روشن شد" : "دکمه عضویت زیر پست خاموش شد",
        });
        return { statusCode: 200, body: "OK" };
      }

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

        if (withBtn) {
          copyBody.reply_markup = CHANNEL_BUTTON;
        }

        const res = await tg("copyMessage", copyBody);

        if (res.ok) {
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
          await tg("answerCallbackQuery", {
            callback_query_id: cb.id,
            text: "✅ با موفقیت در کانال منتشر شد!",
          });
        } else {
          await tg("answerCallbackQuery", {
            callback_query_id: cb.id,
            text: `خطا در ارسال: ${res.description || "دسترسی ادمین را چک کن"}`,
            show_alert: true,
          });
        }
        return { statusCode: 200, body: "OK" };
      }

      if (data.startsWith("ocr:")) {
        if (getGeminiKeys().length === 0) {
          await tg("answerCallbackQuery", {
            callback_query_id: cb.id,
            text: "کلید GEMINI_API_KEY در نتلیفای پیدا نشد!",
            show_alert: true,
          });
          return { statusCode: 200, body: "OK" };
        }

        const [, bStr, rStr] = data.split(":");
        const withBtn = bStr === "1";
        const isRewritten = rStr === "1";

        if (!cb.message.photo || !cb.message.photo.length) {
          await tg("answerCallbackQuery", {
            callback_query_id: cb.id,
            text: "عکسی در این پیام پیدا نشد!",
            show_alert: true,
          });
          return { statusCode: 200, body: "OK" };
        }

        await tg("answerCallbackQuery", {
          callback_query_id: cb.id,
          text: "📸 در حال خواندن متن از روی عکس...",
        });

        await tg("editMessageReplyMarkup", {
          chat_id: chatId,
          message_id: messageId,
          reply_markup: {
            inline_keyboard: [
              [{ text: "⏳ در حال خواندن متن عکس با جمینای...", callback_data: "noop" }],
            ],
          },
        });

        try {
          const extracted = cleanText(await extractTextFromPhoto(cb.message.photo));
          const finalPost = formatWithSignature(extracted, 4090);

          await tg("sendMessage", {
            chat_id: chatId,
            text: finalPost,
            reply_to_message_id: messageId,
            disable_web_page_preview: true,
            reply_markup: buildKeyboard({
              withBtn,
              isRewritten: false,
              isPhoto: false,
            }),
          });
        } catch (err) {
          await tg("sendMessage", {
            chat_id: chatId,
            text: `⚠️ خطا در خواندن متن عکس:\n${err.message}`,
            disable_web_page_preview: true,
          });
        } finally {
          await tg("editMessageReplyMarkup", {
            chat_id: chatId,
            message_id: messageId,
            reply_markup: buildKeyboard({
              withBtn,
              isRewritten,
              isPhoto: true,
            }),
          });
        }
        return { statusCode: 200, body: "OK" };
      }

      if (data.startsWith("ai:")) {
        if (getGeminiKeys().length === 0) {
          await tg("answerCallbackQuery", {
            callback_query_id: cb.id,
            text: "کلید GEMINI_API_KEY در نتلیفای پیدا نشد!",
            show_alert: true,
          });
          return { statusCode: 200, body: "OK" };
        }

        const [, bStr, pStr] = data.split(":");
        const withBtn = bStr === "1";
        const isPhoto = pStr === "1";

        const isCaption = !cb.message.text && typeof cb.message.caption === "string";
        const currentText = isCaption ? cb.message.caption : cb.message.text || "";
        const bodyText = stripSignature(currentText);

        if (!bodyText) {
          await tg("answerCallbackQuery", {
            callback_query_id: cb.id,
            text: "متنی برای بازنویسی وجود ندارد! برای خواندن متن داخل عکس، دکمه «📸 خواندن متن عکس» را بزن.",
            show_alert: true,
          });
          return { statusCode: 200, body: "OK" };
        }

        await tg("answerCallbackQuery", {
          callback_query_id: cb.id,
          text: "✨ در حال بازنویسی با هوش مصنوعی...",
        });

        await tg("editMessageReplyMarkup", {
          chat_id: chatId,
          message_id: messageId,
          reply_markup: {
            inline_keyboard: [
              [{ text: "⏳ در حال بازنویسی با جمینای...", callback_data: "noop" }],
            ],
          },
        });

        try {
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
          await tg("editMessageReplyMarkup", {
            chat_id: chatId,
            message_id: messageId,
            reply_markup: buildKeyboard({ withBtn, isRewritten: false, isPhoto }),
          });
          await tg("sendMessage", {
            chat_id: chatId,
            text: `⚠️ خطا در بازنویسی هوش مصنوعی:\n${err.message}`,
            disable_web_page_preview: true,
          });
        }
        return { statusCode: 200, body: "OK" };
      }

      return { statusCode: 200, body: "OK" };
    }

    // 2. مدیریت پیام‌های ورودی
    const msg = update.message;
    if (!msg || String(msg.chat.id) !== String(ADMIN_ID)) {
      return { statusCode: 200, body: "OK" };
    }

    const chatId = msg.chat.id;
    const textCmd = (msg.text || "").trim();

    if (textCmd === "/start") {
      await tg("sendMessage", {
        chat_id: chatId,
        text:
          "سلام! هر خبر، عکس یا ویدیویی بفرستی یا فوروارد کنی، آیدی‌ها و لینک‌های اضافه رو پاک می‌کنم و با امضای @TatiliFars آماده انتشار تحویلت می‌دم.\n\n" +
          "امکانات فعال:\n" +
          "• ✨ بازنویسی با هوش مصنوعی\n" +
          "• 📸 خواندن متن از روی عکس اطلاعیه‌ها\n" +
          "• 🌤 گزارش آنلاین هواشناسی فارس: /hava\n" +
          "• 🔗 دکمه شیشه‌ای عضویت زیر پست کانال\n" +
          "• 🔕 ارسال بی‌صدا",
      });
      return { statusCode: 200, body: "OK" };
    }

    if (textCmd === "/hava" || textCmd === "/weather") {
      try {
        const report = await getFarsWeatherReport();
        await tg("sendMessage", {
          chat_id: chatId,
          text: formatWithSignature(report, 4090),
          disable_web_page_preview: true,
          reply_markup: buildKeyboard({
            withBtn: true,
            isRewritten: false,
            isPhoto: false,
          }),
        });
      } catch (err) {
        await tg("sendMessage", {
          chat_id: chatId,
          text: `⚠️ خطا در دریافت هواشناسی:\n${err.message}`,
        });
      }
      return { statusCode: 200, body: "OK" };
    }

    const rawText = msg.text || msg.caption || "";
    const entities = msg.entities || msg.caption_entities || [];
    const cleaned = cleanText(rawText, entities);

    if (msg.photo) {
      const fileId = msg.photo[msg.photo.length - 1].file_id;
      await tg("sendPhoto", {
        chat_id: chatId,
        photo: fileId,
        caption: formatWithSignature(cleaned, 1020),
        reply_markup: buildKeyboard({
          withBtn: true,
          isRewritten: false,
          isPhoto: true,
        }),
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
