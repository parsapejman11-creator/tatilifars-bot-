import { chromium } from "playwright";
import fs from "node:fs";

const URL =
  "https://www.irimo.ir/far/wd/701-%D9%BE%DB%8C%D8%B4-%D8%A8%DB%8C%D9%86%DB%8C-%D9%88%D8%B6%D8%B9-%D9%87%D9%88%D8%A7%DB%8C-%D8%B4%DB%8C%D8%B1%D8%A7%D8%B2.html?id=17559";

const SIGNATURE = "🌐 تعطیلی مدارس شیراز و فارس\n🆔 @TatiliFars";
const BOT_TOKEN = process.env.BOT_TOKEN;
const CHAT_ID = process.env.ADMIN_ID;

const REPLY_MARKUP = {
  inline_keyboard: [
    [
      { text: "✅ ارسال به کانال", callback_data: "ask:pub0:1:0:1" },
      { text: "📌 ارسال و سنجاق", callback_data: "ask:pubpin:1:0:1" },
    ],
    [
      { text: "🔕 ارسال بی‌صدا", callback_data: "ask:pub1:1:0:1" },
      { text: "⏳ موقت (حذف ۲۴ساعته)", callback_data: "ask:pubtemp:1:0:1" },
    ],
    [
      { text: "🔥 اوج بازدید (۲۰:۳۰)", callback_data: "ask:pubpeak:1:0:1" },
      { text: "⏱ تاخیر ۳دقیقه‌ای", callback_data: "ask:pubdelay:1:0:1" },
    ],
    [
      { text: "✨ ابزارهای AI", callback_data: "menu:ai:1:0:1" },
      { text: "🖼️ پوستر / واترمارک", callback_data: "menu:poster:1:0:1" },
    ],
    [
      { text: "🔗 دکمه عضویت: روشن", callback_data: "tog:0:0:1" },
      { text: "❌ لغو", callback_data: "cancel" },
    ],
  ],
};

async function sendText(text) {
  await fetch(`https://api.telegram.org/bot${BOT_TOKEN}/sendMessage`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ chat_id: CHAT_ID, text }),
  });
}

async function sendPhoto(filePath, caption) {
  const form = new FormData();
  const buffer = fs.readFileSync(filePath);
  form.append("chat_id", CHAT_ID);
  form.append("caption", caption);
  form.append("reply_markup", JSON.stringify(REPLY_MARKUP));
  form.append("photo", new Blob([buffer], { type: "image/png" }), "weather.png");

  const res = await fetch(`https://api.telegram.org/bot${BOT_TOKEN}/sendPhoto`, {
    method: "POST",
    body: form,
  });
  if (!res.ok) {
    throw new Error(`Telegram sendPhoto error: ${res.status} ${await res.text()}`);
  }
}

async function run() {
  const browser = await chromium.launch({ headless: true });
  try {
    const context = await browser.newContext({
      viewport: { width: 1280, height: 1400 },
      ignoreHTTPSErrors: true,
      locale: "fa-IR",
      userAgent:
        "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36",
    });

    const page = await context.newPage();
    await page.goto(URL, { waitUntil: "domcontentloaded", timeout: 60000 });
    await page.waitForTimeout(6000);

    const mainBox = page.locator("#content, .main-content, main, table").first();
    if ((await mainBox.count()) > 0 && (await mainBox.isVisible())) {
      await mainBox.screenshot({ path: "weather.png" });
    } else {
      await page.screenshot({ path: "weather.png", fullPage: false });
    }

    const nowIran = new Date().toLocaleString("fa-IR", {
      timeZone: "Asia/Tehran",
    });
    const caption = `🌤 پیش‌بینی وضعیت هوای شیراز (هواشناسی رسمی)\n🕒 ${nowIran}\n\n${SIGNATURE}`;
    await sendPhoto("weather.png", caption);
  } catch (err) {
    await sendText(`❌ خطا در گرفتن عکس هواشناسی (irimo.ir):\n${err.message}`);
    process.exitCode = 1;
  } finally {
    await browser.close();
  }
}

run();
