const BOT_TOKEN = process.env.BOT_TOKEN;
const ADMIN_ID = process.env.ADMIN_ID;
const CHANNEL_ID = process.env.CHANNEL_ID || "@TatiliFars";
const GEMINI_API_KEY = process.env.GEMINI_API_KEY;

const TELEGRAM_API = `https://api.telegram.org/bot${BOT_TOKEN}`;
const SIGNATURE = "🌐 تعطیلی مدارس شیراز و فارس\n🆔 @TatiliFars";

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

  // حذف لینک‌ها، آیدی‌ها و لینک‌های مخفی
  const toRemove = [...entities]
    .filter((e) => ["mention", "url", "text_link"].includes(e.type))
    .sort((a, b) => b.offset - a.offset);

  for (const e of toRemove) {
    text = text.slice(0, e.offset) + text.slice(e.offset + e.length);
  }

  // حذف باقی‌مانده آیدی‌ها و لینک‌ها
  text = text
    .replace(/@[a-zA-Z0-9_]{3,}/g, "")
    .replace(/https?:\/\/\S+/gi, "")
    .replace(/(?:t\.me|telegram\.me|eitaa\.com|rubika\.ir|ble\.ir)\/\S+/gi, "");

  // پاکسازی خطوط خالیِ ایموجی‌دار یا تبلیغاتی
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
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

function stripSignature(text) {
  if (!text) return "";
  return text.replace(SIGNATURE, "").trim();
}

function buildKeyboard(isRewritten = false) {
  return {
    inline_keyboard: [
      [
        { text: "✅ ارسال به کانال", callback_data: "publish" },
        { text: "🔕 ارسال بی‌صدا", callback_data: "publish_silent" },
      ],
      [
        {
          text: isRewritten ? "🔄 بازنویسی مجدد با AI" : "✨ بازنویسی با هوش مصنوعی",
          callback_data: "ai_rewrite",
        },
      ],
      [{ text: "❌ لغو", callback_data: "cancel" }],
    ],
  };
}

async function rewriteWithGemini(text, isCaption = false) {
  const maxNote = isCaption
    ? "طول متن نهایی حداکثر ۷۵۰ کاراکتر باشد."
    : "متن کوتاه، روان و خوانا باشد.";

  const prompt = `تو سردبیر حرفه‌ای کانال خبری «تعطیلی مدارس شیراز و فارس» در تلگرام هستی.
خبر زیر را با رعایت دقیق این قوانین بازنویسی کن:
1. لحن رسمی، روان، دقیق و مناسب کانال خبری تلگرام باشد.
2. تمام اطلاعات، نام شهرها، شهرستان‌ها، تاریخ‌ها، مقاطع تحصیلی و جزئیات خبر دقیقاً حفظ شود و هیچ اطلاعاتی از خودت اضافه یا حذف نکن.
3. غلط‌های املایی، نیم‌فاصله‌ها و علائم نگارشی را اصلاح کن و اگر خبر چند مورد دارد، آن را مرتب و خط‌بندی‌شده بنویس.
4. هیچ آیدی، لینک، امضا، سلام یا جمله اضافه‌ای مثل «متن بازنویسی‌شده:» ننویس؛ فقط و فقط خودِ متن خبر را برگردان.
5. ${maxNote}

متن خبر:
${text}`;

  const attempts = [
    {
      model: "gemini-2.5-flash",
      generationConfig: { temperature: 0.4, thinkingConfig: { thinkingBudget: 0 } },
    },
    {
      model: "gemini-2.5-flash-lite",
      generationConfig: { temperature: 0.4 },
    },
  ];

  let lastError = "خطای نامشخص از جمینای";

  for (const attempt of attempts) {
    try {
      const url = `https://generativelanguage.googleapis.com/v1beta/models/${attempt.model}:generateContent?key=${GEMINI_API_KEY}`;
      const res = await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          contents: [{ parts: [{ text: prompt }] }],
          generationConfig: attempt.generationConfig,
        }),
      });

      const data = await res.json();
      const output = data?.candidates?.[0]?.content?.parts?.[0]?.text?.trim();
      if (output) return output;

      lastError = data?.error?.message || `پاسخ خالی از ${attempt.model}`;
    } catch (err) {
      lastError = err.message;
    }
  }

  throw new Error(lastError);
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

      const data = cb.data;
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

      if (data === "publish" || data === "publish_silent") {
        const silent = data === "publish_silent";
        const res = await tg("copyMessage", {
          chat_id: CHANNEL_ID,
          from_chat_id: chatId,
          message_id: messageId,
          disable_notification: silent,
        });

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

      if (data === "ai_rewrite") {
        if (!GEMINI_API_KEY) {
          await tg("answerCallbackQuery", {
            callback_query_id: cb.id,
            text: "کلید GEMINI_API_KEY در نتلیفای پیدا نشد!",
            show_alert: true,
          });
          return { statusCode: 200, body: "OK" };
        }

        const isCaption = !cb.message.text && typeof cb.message.caption === "string";
        const currentText = isCaption ? cb.message.caption : cb.message.text || "";
        const bodyText = stripSignature(currentText);

        if (!bodyText) {
          await tg("answerCallbackQuery", {
            callback_query_id: cb.id,
            text: "متنی برای بازنویسی وجود ندارد!",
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
          let rewritten = await rewriteWithGemini(bodyText, isCaption);
          rewritten = cleanText(rewritten);
          let finalOutput = `${rewritten}\n\n${SIGNATURE}`;

          if (isCaption && finalOutput.length > 1020) {
            const maxLen = 1015 - SIGNATURE.length;
            finalOutput = `${rewritten.slice(0, maxLen)}...\n\n${SIGNATURE}`;
          }

          if (isCaption) {
            await tg("editMessageCaption", {
              chat_id: chatId,
              message_id: messageId,
              caption: finalOutput,
              reply_markup: buildKeyboard(true),
            });
          } else {
            await tg("editMessageText", {
              chat_id: chatId,
              message_id: messageId,
              text: finalOutput,
              disable_web_page_preview: true,
              reply_markup: buildKeyboard(true),
            });
          }
        } catch (err) {
          await tg("editMessageReplyMarkup", {
            chat_id: chatId,
            message_id: messageId,
            reply_markup: buildKeyboard(false),
          });
          await tg("sendMessage", {
            chat_id: chatId,
            text: `⚠️ خطا در بازنویسی هوش مصنوعی:\n${err.message}`,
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

    if (msg.text === "/start") {
      await tg("sendMessage", {
        chat_id: chatId,
        text: "سلام! هر خبر، عکس یا ویدیویی بفرستی یا فوروارد کنی، آیدی‌ها و لینک‌های اضافه رو پاک می‌کنم و با امضای @TatiliFars آماده انتشار تحویلت می‌دم.\n\n✨ دکمه «بازنویسی با هوش مصنوعی» و «ارسال بی‌صدا» هم فعاله!",
      });
      return { statusCode: 200, body: "OK" };
    }

    const rawText = msg.text || msg.caption || "";
    const entities = msg.entities || msg.caption_entities || [];
    const cleaned = cleanText(rawText, entities);
    const finalCaption = cleaned ? `${cleaned}\n\n${SIGNATURE}` : SIGNATURE;

    const replyMarkup = buildKeyboard(false);

    if (msg.photo) {
      const fileId = msg.photo[msg.photo.length - 1].file_id;
      await tg("sendPhoto", {
        chat_id: chatId,
        photo: fileId,
        caption: finalCaption.slice(0, 1024),
        reply_markup: replyMarkup,
      });
    } else if (msg.video) {
      await tg("sendVideo", {
        chat_id: chatId,
        video: msg.video.file_id,
        caption: finalCaption.slice(0, 1024),
        reply_markup: replyMarkup,
      });
    } else if (msg.animation) {
      await tg("sendAnimation", {
        chat_id: chatId,
        animation: msg.animation.file_id,
        caption: finalCaption.slice(0, 1024),
        reply_markup: replyMarkup,
      });
    } else if (msg.document) {
      await tg("sendDocument", {
        chat_id: chatId,
        document: msg.document.file_id,
        caption: finalCaption.slice(0, 1024),
        reply_markup: replyMarkup,
      });
    } else if (msg.text) {
      await tg("sendMessage", {
        chat_id: chatId,
        text: finalCaption,
        disable_web_page_preview: true,
        reply_markup: replyMarkup,
      });
    }
  } catch (err) {
    console.error("Bot Error:", err);
  }

  return { statusCode: 200, body: "OK" };
};
.
