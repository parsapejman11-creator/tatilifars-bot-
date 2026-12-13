import { chromium } from 'playwright';

const BOT_TOKEN = process.env.BOT_TOKEN;
const ADMIN_ID = process.env.ADMIN_ID;

if (!BOT_TOKEN || !ADMIN_ID) {
  console.error('Missing BOT_TOKEN or ADMIN_ID');
  process.exit(1);
}

const toFaDigits = (val) =>
  String(val).replace(/\d/g, (d) => '۰۱۲۳۴۵۶۷۸۹'[d]);

function getWeatherInfo(code) {
  if (code === 0) return { label: 'آفتابی و صاف', icon: 'sun' };
  if (code === 1 || code === 2) return { label: 'کمی تا قسمتی ابری', icon: 'partly' };
  if (code === 3) return { label: 'ابری', icon: 'cloud' };
  if (code === 45 || code === 48) return { label: 'مه‌آلود و غبارآلود', icon: 'fog' };
  if ([51, 53, 55, 56, 57].includes(code)) return { label: 'نم‌نم باران', icon: 'drizzle' };
  if ([61, 63, 80, 81].includes(code)) return { label: 'بارانی', icon: 'rain' };
  if ([65, 66, 67, 82].includes(code)) return { label: 'بارش شدید باران', icon: 'heavy-rain' };
  if ([71, 73, 75, 77, 85, 86].includes(code)) return { label: 'برفی', icon: 'snow' };
  if ([95, 96, 99].includes(code)) return { label: 'رگبار و رعدوبرق', icon: 'storm' };
  return { label: 'نیمه‌ابری', icon: 'partly' };
}

function getWeatherSVG(type) {
  const icons = {
    sun: `
      <svg viewBox="0 0 100 100" class="w-icon">
        <defs>
          <radialGradient id="sunG" cx="40%" cy="40%" r="60%">
            <stop offset="0%" stop-color="#FFF3B0"/>
            <stop offset="55%" stop-color="#FFB703"/>
            <stop offset="100%" stop-color="#FB8500"/>
          </radialGradient>
        </defs>
        <circle cx="50" cy="50" r="24" fill="url(#sunG)" filter="drop-shadow(0 0 12px rgba(255,183,3,0.7))"/>
        <g stroke="#FFD166" stroke-width="4" stroke-linecap="round">
          <line x1="50" y1="10" x2="50" y2="18"/><line x1="50" y1="82" x2="50" y2="90"/>
          <line x1="10" y1="50" x2="18" y2="50"/><line x1="82" y1="50" x2="90" y2="50"/>
          <line x1="22" y1="22" x2="28" y2="28"/><line x1="72" y1="72" x2="78" y2="78"/>
          <line x1="78" y1="22" x2="72" y2="28"/><line x1="28" y1="72" x2="22" y2="78"/>
        </g>
      </svg>`,
    partly: `
      <svg viewBox="0 0 100 100" class="w-icon">
        <defs>
          <radialGradient id="sunP" cx="40%" cy="40%" r="60%">
            <stop offset="0%" stop-color="#FFF3B0"/>
            <stop offset="100%" stop-color="#FB8500"/>
          </radialGradient>
          <linearGradient id="cloudP" x1="0%" y1="0%" x2="0%" y2="100%">
            <stop offset="0%" stop-color="#FFFFFF"/>
            <stop offset="100%" stop-color="#CBD5E1"/>
          </linearGradient>
        </defs>
        <circle cx="38" cy="36" r="18" fill="url(#sunP)" filter="drop-shadow(0 0 10px rgba(255,183,3,0.6))"/>
        <path d="M32 72h38a16 16 0 0 0 2-31.8A22 22 0 0 0 30 46a14 14 0 0 0 2 26z" fill="url(#cloudP)" filter="drop-shadow(0 6px 10px rgba(0,0,0,0.35))"/>
      </svg>`,
    cloud: `
      <svg viewBox="0 0 100 100" class="w-icon">
        <defs>
          <linearGradient id="cloudG" x1="0%" y1="0%" x2="0%" y2="100%">
            <stop offset="0%" stop-color="#F1F5F9"/>
            <stop offset="100%" stop-color="#94A3B8"/>
          </linearGradient>
        </defs>
        <path d="M26 70h48a17 17 0 0 0 2-33.8A23 23 0 0 0 32 42a15 15 0 0 0-6 28z" fill="url(#cloudG)" filter="drop-shadow(0 6px 12px rgba(0,0,0,0.4))"/>
      </svg>`,
    drizzle: `
      <svg viewBox="0 0 100 100" class="w-icon">
        <defs>
          <linearGradient id="cDr" x1="0%" y1="0%" x2="0%" y2="100%">
            <stop offset="0%" stop-color="#E2E8F0"/>
            <stop offset="100%" stop-color="#94A3B8"/>
          </linearGradient>
        </defs>
        <path d="M25 60h50a15 15 0 0 0 2-29.8A21 21 0 0 0 35 35a14 14 0 0 0-10 25z" fill="url(#cDr)"/>
        <g stroke="#38BDF8" stroke-width="4" stroke-linecap="round">
          <line x1="36" y1="68" x2="32" y2="78"/>
          <line x1="52" y1="68" x2="48" y2="78"/>
          <line x1="68" y1="68" x2="64" y2="78"/>
        </g>
      </svg>`,
    rain: `
      <svg viewBox="0 0 100 100" class="w-icon">
        <defs>
          <linearGradient id="cRn" x1="0%" y1="0%" x2="0%" y2="100%">
            <stop offset="0%" stop-color="#CBD5E1"/>
            <stop offset="100%" stop-color="#64748B"/>
          </linearGradient>
        </defs>
        <path d="M24 58h52a15 15 0 0 0 2-29.8A21 21 0 0 0 34 33a14 14 0 0 0-10 25z" fill="url(#cRn)" filter="drop-shadow(0 4px 10px rgba(0,0,0,0.4))"/>
        <g stroke="#38BDF8" stroke-width="4.5" stroke-linecap="round">
          <line x1="34" y1="66" x2="28" y2="82"/>
          <line x1="50" y1="66" x2="44" y2="84"/>
          <line x1="66" y1="66" x2="60" y2="82"/>
        </g>
      </svg>`,
    'heavy-rain': `
      <svg viewBox="0 0 100 100" class="w-icon">
        <defs>
          <linearGradient id="cHr" x1="0%" y1="0%" x2="0%" y2="100%">
            <stop offset="0%" stop-color="#94A3B8"/>
            <stop offset="100%" stop-color="#475569"/>
          </linearGradient>
        </defs>
        <path d="M24 56h52a15 15 0 0 0 2-29.8A21 21 0 0 0 34 31a14 14 0 0 0-10 25z" fill="url(#cHr)"/>
        <g stroke="#0EA5E9" stroke-width="4.5" stroke-linecap="round">
          <line x1="30" y1="64" x2="23" y2="84"/>
          <line x1="44" y1="64" x2="37" y2="86"/>
          <line x1="58" y1="64" x2="51" y2="84"/>
          <line x1="72" y1="64" x2="65" y2="86"/>
        </g>
      </svg>`,
    storm: `
      <svg viewBox="0 0 100 100" class="w-icon">
        <defs>
          <linearGradient id="cSt" x1="0%" y1="0%" x2="0%" y2="100%">
            <stop offset="0%" stop-color="#94A3B8"/>
            <stop offset="100%" stop-color="#334155"/>
          </linearGradient>
        </defs>
        <path d="M24 56h52a15 15 0 0 0 2-29.8A21 21 0 0 0 34 31a14 14 0 0 0-10 25z" fill="url(#cSt)"/>
        <polygon points="52,58 40,76 49,76 44,92 62,70 52,70" fill="#FACC15" filter="drop-shadow(0 0 8px rgba(250,204,21,0.8))"/>
        <g stroke="#38BDF8" stroke-width="4" stroke-linecap="round">
          <line x1="32" y1="66" x2="26" y2="80"/>
          <line x1="70" y1="66" x2="64" y2="80"/>
        </g>
      </svg>`,
    snow: `
      <svg viewBox="0 0 100 100" class="w-icon">
        <path d="M24 58h52a15 15 0 0 0 2-29.8A21 21 0 0 0 34 33a14 14 0 0 0-10 25z" fill="#CBD5E1"/>
        <g fill="#E0F2FE">
          <circle cx="34" cy="74" r="4.5"/><circle cx="50" cy="78" r="4.5"/><circle cx="66" cy="74" r="4.5"/>
          <circle cx="42" cy="86" r="3.5"/><circle cx="58" cy="86" r="3.5"/>
        </g>
      </svg>`,
    fog: `
      <svg viewBox="0 0 100 100" class="w-icon">
        <path d="M25 56h50a14 14 0 0 0 2-27.8A20 20 0 0 0 35 33a13 13 0 0 0-10 23z" fill="#94A3B8"/>
        <g stroke="#CBD5E1" stroke-width="4.5" stroke-linecap="round" opacity="0.85">
          <line x1="22" y1="68" x2="78" y2="68"/>
          <line x1="28" y1="78" x2="72" y2="78"/>
        </g>
      </svg>`
  };
  return icons[type] || icons.partly;
}

async function sendTelegramMessage(text) {
  await fetch(`https://api.telegram.org/bot${BOT_TOKEN}/sendMessage`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ chat_id: ADMIN_ID, text }),
  });
}

async function sendTelegramPhoto(buffer, caption) {
  const form = new FormData();
  form.append('chat_id', ADMIN_ID);
  form.append('caption', caption);
  form.append('parse_mode', 'HTML');
  form.append('photo', new Blob([buffer], { type: 'image/png' }), 'shiraz-weather.png');

  const res = await fetch(`https://api.telegram.org/bot${BOT_TOKEN}/sendPhoto`, {
    method: 'POST',
    body: form,
  });
  const data = await res.json();
  if (!data.ok) throw new Error(`Telegram sendPhoto error: ${JSON.stringify(data)}`);
}

async function main() {
  const url =
    'https://api.open-meteo.com/v1/forecast?latitude=29.5918&longitude=52.5837&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max,wind_speed_10m_max&timezone=Asia%2FTehran&forecast_days=4';

  const res = await fetch(url);
  if (!res.ok) throw new Error(`Open-Meteo HTTP ${res.status}`);
  const data = await res.json();

  const now = new Date();
  const tehranHour = Number(
    new Intl.DateTimeFormat('en-US', {
      timeZone: 'Asia/Tehran',
      hour: '2-digit',
      hour12: false,
    }).format(now)
  );
  // اگر بعد از ساعت ۱۸ اجرا شد، ۳ روز آینده (از فردا) رو نشون بده؛ وگرنه از امروز
  const startIdx = tehranHour >= 18 ? 1 : 0;

  const days = [0, 1, 2].map((offset) => {
    const i = startIdx + offset;
    const dateObj = new Date(`${data.daily.time[i]}T12:00:00+03:30`);
    const weekday = new Intl.DateTimeFormat('fa-IR', {
      timeZone: 'Asia/Tehran',
      weekday: 'long',
    }).format(dateObj);
    const dayMonth = new Intl.DateTimeFormat('fa-IR', {
      timeZone: 'Asia/Tehran',
      day: 'numeric',
      month: 'long',
    }).format(dateObj);

    const w = getWeatherInfo(data.daily.weather_code[i]);
    return {
      weekday,
      dayMonth,
      label: w.label,
      svg: getWeatherSVG(w.icon),
      max: Math.round(data.daily.temperature_2m_max[i]),
      min: Math.round(data.daily.temperature_2m_min[i]),
      rain: Math.round(data.daily.precipitation_probability_max[i] ?? 0),
      wind: Math.round(data.daily.wind_speed_10m_max[i] ?? 0),
    };
  });

  const updateTime = new Intl.DateTimeFormat('fa-IR', {
    timeZone: 'Asia/Tehran',
    hour: '2-digit',
    minute: '2-digit',
  }).format(now);

  const html = `<!DOCTYPE html>
<html lang="fa" dir="rtl">
<head>
<meta charset="UTF-8" />
<link href="https://fonts.googleapis.com/css2?family=Vazirmatn:wght@400;600;700;800&display=swap" rel="stylesheet">
<style>
  * { box-sizing: border-box; margin: 0; padding: 0; }
  body {
    width: 900px;
    font-family: 'Vazirmatn', Tahoma, sans-serif;
    background: radial-gradient(circle at 15% 10%, #1e3a5f 0%, #0b132b 45%, #070b18 100%);
    color: #f8fafc;
    padding: 46px 42px 38px;
    position: relative;
    overflow: hidden;
  }
  .glow-1 {
    position: absolute; top: -120px; right: -100px; width: 420px; height: 420px;
    background: radial-gradient(circle, rgba(56,189,248,0.22), transparent 70%);
    pointer-events: none;
  }
  .glow-2 {
    position: absolute; bottom: -140px; left: -100px; width: 460px; height: 460px;
    background: radial-gradient(circle, rgba(99,102,241,0.22), transparent 70%);
    pointer-events: none;
  }
  .header { text-align: center; margin-bottom: 34px; position: relative; z-index: 2; }
  .title { font-size: 46px; font-weight: 800; letter-spacing: -0.5px; margin-bottom: 8px; }
  .subtitle { font-size: 22px; color: #94a3b8; font-weight: 400; margin-bottom: 18px; }
  .badge {
    display: inline-flex; align-items: center; gap: 8px;
    background: rgba(56, 189, 248, 0.14);
    border: 1px solid rgba(56, 189, 248, 0.35);
    color: #7dd3fc; padding: 7px 20px; border-radius: 999px;
    font-size: 20px; font-weight: 700; direction: ltr;
  }
  .cards { display: flex; flex-direction: column; gap: 22px; position: relative; z-index: 2; }
  .card {
    display: flex; align-items: center; justify-content: space-between;
    background: linear-gradient(135deg, rgba(255,255,255,0.09) 0%, rgba(255,255,255,0.03) 100%);
    border: 1px solid rgba(255,255,255,0.16);
    border-radius: 28px;
    padding: 24px 30px;
    box-shadow: 0 18px 40px rgba(0,0,0,0.35), inset 0 1px 0 rgba(255,255,255,0.2);
  }
  .right-group { display: flex; align-items: center; gap: 24px; }
  .temps {
    min-width: 195px; text-align: center;
    padding-left: 22px; border-left: 1px solid rgba(255,255,255,0.14);
  }
  .temp-row {
    display: flex; align-items: center; justify-content: center; gap: 14px;
    font-size: 46px; font-weight: 800; line-height: 1.1; direction: ltr;
  }
  .t-max { color: #fb923c; }
  .t-sep { color: rgba(255,255,255,0.25); font-weight: 400; font-size: 38px; }
  .t-min { color: #38bdf8; }
  .temp-sub { font-size: 16px; color: #94a3b8; margin-top: 8px; }
  .info { display: flex; flex-direction: column; gap: 6px; }
  .day-name { font-size: 30px; font-weight: 800; color: #ffffff; }
  .day-date { font-size: 19px; color: #cbd5e1; margin-bottom: 4px; }
  .desc { font-size: 20px; color: #e2e8f0; font-weight: 600; }
  .meta { display: flex; gap: 18px; font-size: 17px; color: #94a3b8; margin-top: 4px; }
  .meta span { display: inline-flex; align-items: center; gap: 5px; }
  .w-icon { width: 112px; height: 112px; flex-shrink: 0; }
  .footer {
    text-align: center; margin-top: 32px; padding-top: 22px;
    border-top: 1px solid rgba(255,255,255,0.12);
    position: relative; z-index: 2;
  }
  .f-brand { font-size: 21px; font-weight: 700; color: #e2e8f0; margin-bottom: 6px; }
  .f-time { font-size: 17px; color: #94a3b8; }
</style>
</head>
<body>
  <div class="glow-1"></div>
  <div class="glow-2"></div>

  <div class="header">
    <div class="title">پیش‌بینی ۳ روزه هوای شیراز</div>
    <div class="subtitle">وضعیت جوی و دمای شیراز برای ۳ روز آینده</div>
    <div class="badge">@TatiliFars</div>
  </div>

  <div class="cards">
    ${days.map((d) => `
      <div class="card">
        <div class="right-group">
          <div class="temps">
            <div class="temp-row">
              <span class="t-max">${toFaDigits(d.max)}°</span>
              <span class="t-sep">|</span>
              <span class="t-min">${toFaDigits(d.min)}°</span>
            </div>
            <div class="temp-sub">بیشینه: ${toFaDigits(d.max)}° / کمینه: ${toFaDigits(d.min)}°</div>
          </div>
          <div class="info">
            <div class="day-name">${d.weekday}</div>
            <div class="day-date">${d.dayMonth}</div>
            <div class="desc">${d.label}</div>
            <div class="meta">
              <span>💧 احتمال بارش: ${toFaDigits(d.rain)}٪</span>
              <span>💨 باد: ${toFaDigits(d.wind)} کیلومتر/ساعت</span>
            </div>
          </div>
        </div>
        ${d.svg}
      </div>
    `).join('')}
  </div>

  <div class="footer">
    <div class="f-brand">کانال تعطیلی فارس • @TatiliFars</div>
    <div class="f-time">به‌روزرسانی: امروز ساعت ${updateTime}</div>
  </div>
</body>
</html>`;

  const browser = await chromium.launch({ headless: true });
  try {
    const page = await browser.newPage({
      viewport: { width: 900, height: 1100 },
      deviceScaleFactor: 2,
    });
    await page.setContent(html, { waitUntil: 'networkidle' });
    await page.waitForTimeout(800);

    const buffer = await page.screenshot({ fullPage: true, type: 'png' });
    const caption = `🌦 <b>پیش‌بینی ۳ روزه هوای شیراز</b>\n\n🆔 @TatiliFars`;
    await sendTelegramPhoto(buffer, caption);
    console.log('Weather card sent successfully!');
  } finally {
    await browser.close();
  }
}

main().catch(async (err) => {
  console.error(err);
  await sendTelegramMessage(`❌ خطا در ساخت کارت هواشناسی:\n${err.message}`);
  process.exit(1);
});
