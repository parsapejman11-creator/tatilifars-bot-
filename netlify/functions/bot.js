const BOT_TOKEN = process.env.BOT_TOKEN;
const ADMIN_ID = Number(process.env.ADMIN_ID);
const CHANNEL_ID = process.env.CHANNEL_ID || "@TatiliFars";

const SIGNATURE = "\n\n🌐 تعطیلی مدارس شیراز و فارس\n🆔 @TatiliFars";

// اگر کانالی بدون لینک و @ اسمش را آخر خبر می‌گذارد، اینجا اضافه کن
const BLOCKED_PHRASES = [
  "من و درسام",
  "آی مدرسه",
  "آباده نیوز",
  "اخبار فارس",
  "کانال رسمی اداره کل",
];

async function tg(method, payload) {
  const res = await fetch(`https://api.telegram.org/bot${BOT_TOKEN}/${method}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  return res.json();
}

function cleanText(text = "", entities = []) {
  if (!text.trim()) return SIGNATURE.trim();

  // پیدا کردن تمام @آیدی‌ها، لینک‌ها و لینک‌های مخفی روی متن (text_link)
  const badEntities = entities
    .filter((e) => ["mention", "url", "text_link"].includes(e.type))
    .map((e) => ({ start: e.offset, end: e.offset + e.length }));

  const lines = text.split("\n");
  let cursor = 0;
  const cleanedLines = [];

  for (const line of lines) {
    const lineStart = cursor;
    const lineEnd = cursor + line.length;
    cursor = lineEnd + 1; // +1 برای کاراکتر \n

    // بررسی اینکه این خط شامل لینک یا آیدی هست یا نه
    const lineBad = badEntities
      .filter((e) => e.start < lineEnd && e.end > lineStart)
      .sort((a, b) => b.start - a.start);

    let modified = line;
    let hadChannelJunk = lineBad.length > 0;

    // حذف بازه‌های لینک و آیدی از خط
    for (const e of lineBad) {
      const relStart = Math.max(0, e.start - lineStart);
      const relEnd = Math.min(line.length, e.end - lineStart);
      modified = modified.slice(0, relStart) + modified.slice(relEnd);
    }

    // بررسی وجود اسم کانال‌های مسدودشده (حتی بدون لینک)
    for (const phrase of BLOCKED_PHRASES) {
      if (modified.includes(phrase)) {
        modified = modified.replaceAll(phrase, "");
        hadChannelJunk = true;
      }
    }

    // اگر این خط آیدی/لینک/اسم کانال داشت، ببین چیز مفیدی از خبر توش مونده یا فقط ایموجی و حاشیه است
    if (hadChannelJunk) {
      const onlyMeaningful = modified
        .replace(/[\p{Extended_Pictographic}\uFE0F\u200D]/gu, "") // حذف ایموجی‌ها برای تست
        .replace(/[|\/\\\-—–_•▪▫●🔴🔹🔸🌐🆔📢📣⛈️*«»"':؛،.()\[\]{}?!؟\s]/g, "")
        .trim();

      // اگر کمتر از ۲۰ حرف واقعی باقی مانده، کل خط (با ایموجی‌های کنارش) حذف شود
      if (onlyMeaningful.length < 20) {
        continue;
      }

      // اگر وسط جمله خبری بوده، فقط علامت‌های اضافه ته خط را تمیز کن
      modified = modified.replace(/[\s|\/\-—–:]+$/g, "").trim();
    }

    cleanedLines.push(modified);
  }

  // مرتب‌سازی فاصله‌های خالی اضافی
  const finalBody = cleanedLines
    .join("\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();

  return finalBody ? `${finalBody}${SIGNATURE}` : SIGNATURE.trim();
}

const previewKeyboard = {
  inline_keyboard: [
    [
      { text: "✅ ارسال به کانال", callback_data: "publish" },
      { text: "❌ لغو", callback_data: "cancel" },
    ],
  ],
};

exports.handler = async (event) => {
  if (event.httpMethod !== "POST") {
    return { statusCode: 200, body: "TatiliFars Bot is active." };
  }

  try {
    const update = JSON.parse(event.body || "{}");

    // ۱) مدیریت کلیک روی دکمه‌های شیشه‌ای
    if (update.callback_query) {
      const q = update.callback_query;
      if (q.from.id !== ADMIN_ID) {
        await tg("answerCallbackQuery", { callback_query_id: q.id, text: "دسترسی ندارید." });
        return { statusCode: 200, body: "OK" };
      }

      const chatId = q.message.chat.id;
      const msgId = q.message.message_id;

      if (q.data === "publish") {
        const res = await tg("copyMessage", {
          chat_id: CHANNEL_ID,
          from_chat_id: chatId,
          message_id: msgId,
        });

        if (res.ok) {
          await tg("editMessageReplyMarkup", {
            chat_id: chatId,
            message_id: msgId,
            reply_markup: { inline_keyboard: [] },
          });
          await tg("answerCallbackQuery", {
            callback_query_id: q.id,
            text: "✅ با موفقیت در کانال منتشر شد!",
          });
        } else {
          await tg("answerCallbackQuery", {
            callback_query_id: q.id,
            text: "❌ خطا در ارسال! مطمئن شو ربات ادمین کانال است.",
            show_alert: true,
          });
        }
      } else if (q.data === "cancel") {
        await tg("deleteMessage", { chat_id: chatId, message_id: msgId });
        await tg("answerCallbackQuery", { callback_query_id: q.id, text: "لغو شد." });
      }

      return { statusCode: 200, body: "OK" };
    }

    // ۲) مدیریت پیام‌های ورودی از طرف ادمین
    const msg = update.message;
    if (!msg || msg.from.id !== ADMIN_ID) {
      return { statusCode: 200, body: "OK" };
    }

    if (msg.text === "/start") {
      await tg("sendMessage", {
        chat_id: msg.chat.id,
        text: "سلام! هر خبر، عکس یا ویدیویی بفرستی یا فوروارد کنی، آیدی‌ها و لینک‌های اضافه رو پاک می‌کنم و با امضای @TatiliFars آماده انتشار تحویلت می‌دم.",
      });
      return { statusCode: 200, body: "OK" };
    }

    // عکس
    if (msg.photo) {
      const fileId = msg.photo[msg.photo.length - 1].file_id;
      const caption = cleanText(msg.caption || "", msg.caption_entities || []);
      await tg("sendPhoto", {
        chat_id: msg.chat.id,
        photo: fileId,
        caption,
        reply_markup: previewKeyboard,
      });
    }
    // ویدیو
    else if (msg.video) {
      const caption = cleanText(msg.caption || "", msg.caption_entities || []);
      await tg("sendVideo", {
        chat_id: msg.chat.id,
        video: msg.video.file_id,
        caption,
        reply_markup: previewKeyboard,
      });
    }
    // فایل
    else if (msg.document) {
      const caption = cleanText(msg.caption || "", msg.caption_entities || []);
      await tg("sendDocument", {
        chat_id: msg.chat.id,
        document: msg.document.file_id,
        caption,
        reply_markup: previewKeyboard,
      });
    }
    // متن ساده
    else if (msg.text) {
      const text = cleanText(msg.text, msg.entities || []);
      await tg("sendMessage", {
        chat_id: msg.chat.id,
        text,
        reply_markup: previewKeyboard,
      });
    }

    return { statusCode: 200, body: "OK" };
  } catch (err) {
    console.error("Bot Error:", err);
    return { statusCode: 200, body: "OK" };
  }
};
