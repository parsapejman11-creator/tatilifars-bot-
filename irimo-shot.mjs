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
  if (code === 0) return { label: 'آفتابی و صاف', emoji: '☀️', icon: 'sun', glow: 'rgba(251,191,36,0.32)' };
  if (code === 1 || code === 2) return { label: 'کمی تا نیمه‌ابری', emoji: '⛅', icon: 'partly', glow: 'rgba(251,191,36,0.22)' };
  if (code === 3) return { label: 'ابری', emoji: '☁️', icon: 'cloud', glow: 'rgba(148,163,184,0.25)' };
  if (code === 45 || code === 48) return { label: 'مه‌آلود و غبارآلود', emoji: '🌫', icon: 'fog', glow: 'rgba(148,163,184,0.22)' };
  if ([51, 53, 55, 56, 57].includes(code)) return { label: 'نم‌نم باران', emoji: '🌦', icon: 'drizzle', glow: 'rgba(56,189,248,0.28)' };
  if ([61, 63, 80, 81].includes(code)) return { label: 'بارانی', emoji: '🌧', icon: 'rain', glow: 'rgba(56,189,248,0.34)' };
  if ([65, 66, 67, 82].includes(code)) return { label: 'بارش شدید باران', emoji: '⛈', icon: 'heavy-rain', glow: 'rgba(14,165,233,0.38)' };
  if ([71, 73, 75, 77, 85, 86].includes(code)) return { label: 'برفی', emoji: '❄️', icon: 'snow', glow: 'rgba(186,230,253,0.32)' };
  if ([95, 96, 99].includes(code)) return { label: 'رگبار و رعدوبرق', emoji: '⛈', icon: 'storm', glow: 'rgba(250,204,21,0.3)' };
  return { label: 'نیمه‌ابری', emoji: '⛅', icon: 'partly', glow: 'rgba(148,163,184,0.22)' };
}

function getWeatherSVG(type, idx) {
  const id = `i${idx}`;
  const icons = {
    sun: `
      <svg viewBox="0 0 120 120" class="w-icon">
        <defs>
          <radialGradient id="sMain${id}" cx="35%" cy="32%" r="65%">
            <stop offset="0%" stop-color="#FFFBEB"/>
            <stop offset="40%" stop-color="#FDE047"/>
            <stop offset="78%" stop-color="#F59E0B"/>
            <stop offset="100%" stop-color="#EA580C"/>
          </radialGradient>
        </defs>
        <g stroke="#FDE047" stroke-width="5.5" stroke-linecap="round" opacity="0.9">
          <line x1="60" y1="10" x2="60" y2="21"/><line x1="60" y1="99" x2="60" y2="110"/>
          <line x1="10" y1="60" x2="21" y2="60"/><line x1="99" y1="60" x2="110" y2="60"/>
          <line x1="24" y1="24" x2="32" y2="32"/><line x1="88" y1="88" x2="96" y2="96"/>
          <line x1="96" y1="24" x2="88" y2="32"/><line x1="32" y1="88" x2="24" y2="96"/>
        </g>
        <circle cx="60" cy="60" r="29" fill="url(#sMain${id})" filter="drop-shadow(0 0 16px rgba(251,191,36,0.75))"/>
        <ellipse cx="50" cy="48" rx="10" ry="6" fill="#FFFFFF" opacity="0.4" transform="rotate(-25 50 48)"/>
      </svg>`,
    partly: `
      <svg viewBox="0 0 120 120" class="w-icon">
        <defs>
          <radialGradient id="spSun${id}" cx="35%" cy="35%" r="65%">
            <stop offset="0%" stop-color="#FEF08A"/>
            <stop offset="55%" stop-color="#F59E0B"/>
            <stop offset="100%" stop-color="#EA580C"/>
          </radialGradient>
          <linearGradient id="spCl${id}" x1="0%" y1="0%" x2="0%" y2="100%">
            <stop offset="0%" stop-color="#FFFFFF"/>
            <stop offset="65%" stop-color="#E2E8F0"/>
            <stop offset="100%" stop-color="#94A3B8"/>
          </linearGradient>
        </defs>
        <circle cx="44" cy="44" r="23" fill="url(#spSun${id})" filter="drop-shadow(0 0 14px rgba(251,191,36,0.7))"/>
        <path d="M36 86h46a19 19 0 0 0 3-37.7A26 26 0 0 0 35 55a16 16 0 0 0 1 31z" fill="url(#spCl${id})" filter="drop-shadow(0 10px 14px rgba(0,0,0,0.45))"/>
        <path d="M46 53c5-7 16-10 24-6" stroke="#FFFFFF" stroke-width="3.5" stroke-linecap="round" fill="none" opacity="0.7"/>
      </svg>`,
    cloud: `
      <svg viewBox="0 0 120 120" class="w-icon">
        <defs>
          <linearGradient id="clTop${id}" x1="0%" y1="0%" x2="0%" y2="100%">
            <stop offset="0%" stop-color="#F8FAFC"/>
            <stop offset="60%" stop-color="#CBD5E1"/>
            <stop offset="100%" stop-color="#64748B"/>
          </linearGradient>
          <linearGradient id="clBack${id}" x1="0%" y1="0%" x2="0%" y2="100%">
            <stop offset="0%" stop-color="#94A3B8"/>
            <stop offset="100%" stop-color="#475569"/>
          </linearGradient>
        </defs>
        <path d="M42 68h46a15 15 0 0 0 2-29.8A20 20 0 0 0 50 42a13 13 0 0 0-8 26z" fill="url(#clBack${id})" opacity="0.75"/>
        <path d="M26 84h58a19 19 0 0 0 3-37.7A26 26 0 0 0 35 52a16 16 0 0 0-9 32z" fill="url(#clTop${id})" filter="drop-shadow(0 12px 16px rgba(0,0,0,0.5))"/>
        <path d="M40 50c6-7 17-9 25-5" stroke="#FFFFFF" stroke-width="3.5" stroke-linecap="round" fill="none" opacity="0.7"/>
      </svg>`,
    drizzle: `
      <svg viewBox="0 0 120 120" class="w-icon">
        <defs>
          <linearGradient id="drCl${id}" x1="0%" y1="0%" x2="0%" y2="100%">
            <stop offset="0%" stop-color="#F1F5F9"/>
            <stop offset="100%" stop-color="#64748B"/>
          </linearGradient>
        </defs>
        <path d="M28 70h56a18 18 0 0 0 3-35.7A25 25 0 0 0 37 40a15 15 0 0 0-9 30z" fill="url(#drCl${id})" filter="drop-shadow(0 8px 14px rgba(0,0,0,0.45))"/>
        <g fill="#38BDF8" filter="drop-shadow(0 0 6px rgba(56,189,248,0.8))">
          <path d="M42 78c0 0-5 8-5 12a5 5 0 0 0 10 0c0-4-5-12-5-12z"/>
          <path d="M62 82c0 0-5 8-5 12a5 5 0 0 0 10 0c0-4-5-12-5-12z"/>
          <path d="M80 78c0 0-5 8-5 12a5 5 0 0 0 10 0c0-4-5-12-5-12z"/>
        </g>
      </svg>`,
    rain: `
      <svg viewBox="0 0 120 120" class="w-icon">
        <defs>
          <linearGradient id="rnCl${id}" x1="0%" y1="0%" x2="0%" y2="100%">
            <stop offset="0%" stop-color="#E2E8F0"/>
            <stop offset="55%" stop-color="#94A3B8"/>
            <stop offset="100%" stop-color="#475569"/>
          </linearGradient>
        </defs>
        <path d="M26 68h60a18 18 0 0 0 3-35.7A25 25 0 0 0 37 38a15 15 0 0 0-11 30z" fill="url(#rnCl${id})" filter="drop-shadow(0 10px 14px rgba(0,0,0,0.5))"/>
        <g stroke="#38BDF8" stroke-width="5" stroke-linecap="round" filter="drop-shadow(0 0 6px rgba(56,189,248,0.85))">
          <line x1="38" y1="77" x2="31" y2="95"/>
          <line x1="54" y1="80" x2="47" y2="100"/>
          <line x1="70" y1="77" x2="63" y2="95"/>
          <line x1="84" y1="80" x2="77" y2="98"/>
        </g>
      </svg>`,
    'heavy-rain': `
      <svg viewBox="0 0 120 120" class="w-icon">
        <defs>
          <linearGradient id="hrCl${id}" x1="0%" y1="0%" x2="0%" y2="100%">
            <stop offset="0%" stop-color="#CBD5E1"/>
            <stop offset="55%" stop-color="#64748B"/>
            <stop offset="100%" stop-color="#334155"/>
          </linearGradient>
        </defs>
        <path d="M24 66h64a18 18 0 0 0 3-35.7A25 25 0 0 0 37 36a15 15 0 0 0-13 30z" fill="url(#hrCl${id})" filter="drop-shadow(0 10px 16px rgba(0,0,0,0.55))"/>
        <g stroke="#0EA5E9" stroke-width="5" stroke-linecap="round" filter="drop-shadow(0 0 8px rgba(14,165,233,0.9))">
          <line x1="34" y1="75" x2="26" y2="98"/>
          <line x1="49" y1="77" x2="41" y2="102"/>
          <line x1="64" y1="75" x2="56" y2="98"/>
          <line x1="79" y1="77" x2="71" y2="102"/>
        </g>
      </svg>`,
    storm: `
      <svg viewBox="0 0 120 120" class="w-icon">
        <defs>
          <linearGradient id="stCl${id}" x1="0%" y1="0%" x2="0%" y2="100%">
            <stop offset="0%" stop-color="#CBD5E1"/>
            <stop offset="100%" stop-color="#334155"/>
          </linearGradient>
        </defs>
        <path d="M24 66h64a18 18 0 0 0 3-35.7A25 25 0 0 0 37 36a15 15 0 0 0-13 30z" fill="url(#stCl${id})" filter="drop-shadow(0 10px 16px rgba(0,0,0,0.55))"/>
        <polygon points="62,65 48,87 58,87 52,108 74,80 62,80" fill="#FACC15" filter="drop-shadow(0 0 10px rgba(250,204,21,0.9))"/>
        <g stroke="#38BDF8" stroke-width="4.5" stroke-linecap="round">
          <line x1="36" y1="76" x2="29" y2="94"/>
          <line x1="82" y1="76" x2="75" y2="94"/>
        </g>
      </svg>`,
    snow: `
      <svg viewBox="0 0 120 120" class="w-icon">
        <path d="M26 68h60a18 18 0 0 0 3-35.7A25 25 0 0 0 37 38a15 15 0 0 0-11 30z" fill="#CBD5E1" filter="drop-shadow(0 8px 14px rgba(0,0,0,0.45))"/>
        <g fill="#E0F2FE" filter="drop-shadow(0 0 6px rgba(224,242,254,0.9))">
          <circle cx="38" cy="84" r="5"/><circle cx="58" cy="90" r="5.5"/><circle cx="78" cy="84" r="5"/>
          <circle cx="48" cy="100" r="4"/><circle cx="68" cy="100" r="4"/>
        </g>
      </svg>`,
    fog: `
      <svg viewBox="0 0 120 120" class="w-icon">
        <path d="M28 66h58a17 17 0 0 0 2-33.8A24 24 0 0 0 38 38a15 15 0 0 0-10 28z" fill="#94A3B8"/>
        <g stroke="#E2E8F0" stroke-width="5" stroke-linecap="round" opacity="0.85">
          <line x1="24" y1="80" x2="94" y2="80"/>
          <line x1="34" y1="93" x2="84" y2="93"/>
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
  const startIdx = 1; // همیشه از فردا (۳ روز آینده)
  const slotTitles = ['۲۴ ساعت اول', '۲۴ ساعت دوم', '۲۴ ساعت سوم'];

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
      slot: slotTitles[offset],
      weekday,
      dayMonth,
      label: w.label,
      emoji: w.emoji,
      glow: w.glow,
      svg: getWeatherSVG(w.icon, offset),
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
<link href="https://fonts.googleapis.com/css2?family=Vazirmatn:wght@400;600;700;800;900&display=swap" rel="stylesheet">
<style>
  * { box-sizing: border-box; margin: 0; padding: 0; }
  body {
    width: 920px;
    font-family: 'Vazirmatn', Tahoma, sans-serif;
    background:
      radial-gradient(circle at 12% 8%, rgba(56, 189, 248, 0.22) 0%, transparent 42%),
      radial-gradient(circle at 88% 22%, rgba(99, 102, 241, 0.24) 0%, transparent 45%),
      radial-gradient(circle at 50% 96%, rgba(30, 64, 175, 0.32) 0%, transparent 50%),
      linear-gradient(165deg, #0b162c 0%, #0d1326 52%, #070a14 100%);
    color: #f8fafc;
    padding: 50px 44px 42px;
    position: relative;
    overflow: hidden;
  }
  .header { text-align: center; margin-bottom: 36px; position: relative; z-index: 2; }
  .title {
    font-size: 48px; font-weight: 900; letter-spacing: -0.6px; margin-bottom: 8px;
    text-shadow: 0 6px 24px rgba(0,0,0,0.45);
  }
  .subtitle { font-size: 22px; color: #94a3b8; font-weight: 400; margin-bottom: 18px; }
  .badge {
    display: inline-flex; align-items: center; gap: 8px;
    background: linear-gradient(135deg, rgba(56,189,248,0.22), rgba(56,189,248,0.08));
    border: 1px solid rgba(125,211,252,0.4);
    box-shadow: 0 8px 20px rgba(0,0,0,0.25), inset 0 1px 0 rgba(255,255,255,0.25);
    color: #bae6fd; padding: 7px 22px; border-radius: 999px;
    font-size: 20px; font-weight: 700; direction: ltr;
  }
  .cards { display: flex; flex-direction: column; gap: 22px; position: relative; z-index: 2; }
  .card {
    position: relative;
    display: flex; align-items: center; justify-content: space-between;
    background: linear-gradient(135deg, rgba(255,255,255,0.12) 0%, rgba(255,255,255,0.04) 55%, rgba(255,255,255,0.07) 100%);
    border: 1px solid rgba(255,255,255,0.2);
    border-radius: 30px;
    padding: 26px 32px;
    box-shadow:
      0 22px 44px rgba(0,0,0,0.42),
      inset 0 1.5px 1px rgba(255,255,255,0.32),
      inset 0 -1px 1px rgba(255,255,255,0.06);
    overflow: hidden;
  }
  .card-glow {
    position: absolute; left: -30px; top: 50%; transform: translateY(-50%);
    width: 240px; height: 240px; border-radius: 50%;
    filter: blur(42px); pointer-events: none; z-index: 0;
  }
  .right-group { display: flex; align-items: center; gap: 26px; position: relative; z-index: 2; }
  .temps {
    min-width: 205px; text-align: center;
    padding-left: 24px; border-left: 1px solid rgba(255,255,255,0.16);
  }
  .temp-row {
    display: flex; align-items: center; justify-content: center; gap: 12px;
    font-size: 48px; font-weight: 900; line-height: 1.1; direction: ltr;
  }
  .t-max { color: #fb923c; text-shadow: 0 0 18px rgba(251,146,60,0.35); }
  .t-sep { color: rgba(255,255,255,0.22); font-weight: 400; font-size: 38px; }
  .t-min { color: #38bdf8; text-shadow: 0 0 18px rgba(56,189,248,0.35); }
  .temp-sub { font-size: 16px; color: #94a3b8; margin-top: 10px; }
  .info { display: flex; flex-direction: column; gap: 6px; }
  .day-top { display: flex; align-items: center; gap: 12px; }
  .day-name { font-size: 31px; font-weight: 800; color: #ffffff; }
  .slot-pill {
    font-size: 14px; font-weight: 700; color: #cbd5e1;
    background: rgba(255,255,255,0.1);
    border: 1px solid rgba(255,255,255,0.16);
    padding: 3px 12px; border-radius: 999px;
  }
  .day-date { font-size: 19px; color: #cbd5e1; }
  .desc { font-size: 21px; color: #f1f5f9; font-weight: 700; margin-top: 2px; }
  .meta { display: flex; gap: 18px; font-size: 17px; color: #94a3b8; margin-top: 4px; }
  .meta span { display: inline-flex; align-items: center; gap: 6px; }
  .icon-wrap { position: relative; z-index: 2; display: flex; align-items: center; justify-content: center; }
  .w-icon { width: 124px; height: 124px; flex-shrink: 0; }
  .footer {
    text-align: center; margin-top: 34px; padding-top: 24px;
    border-top: 1px solid rgba(255,255,255,0.14);
    position: relative; z-index: 2;
  }
  .f-brand { font-size: 22px; font-weight: 800; color: #f1f5f9; margin-bottom: 6px; }
  .f-time { font-size: 17px; color: #94a3b8; margin-bottom: 12px; }
  .f-pill {
    display: inline-block;
    font-size: 15px; color: #cbd5e1;
    background: rgba(255,255,255,0.07);
    border: 1px solid rgba(255,255,255,0.14);
    padding: 5px 18px; border-radius: 10px;
  }
</style>
</head>
<body>
  <div class="header">
    <div class="title">پیش‌بینی ۳ روزه هوای شیراز</div>
    <div class="subtitle">وضعیت جوی و دمای شیراز برای ۳ روز آینده</div>
    <div class="badge">@TatiliFars</div>
  </div>

  <div class="cards">
    ${days.map((d) => `
      <div class="card">
        <div class="card-glow" style="background: ${d.glow};"></div>
        <div class="right-group">
          <div class="temps">
            <div class="temp-row">
              <span class="t-max">${toFaDigits(d.max)}°</span>
              <span class="t-sep">|</span>
              <span class="t-min">${toFaDigits(d.min)}°</span>
            </div>
            <div class="temp-sub">بیشینه: <span dir="ltr">${toFaDigits(d.max)}°</span> / کمینه: <span dir="ltr">${toFaDigits(d.min)}°</span></div>
          </div>
          <div class="info">
            <div class="day-top">
              <div class="day-name">${d.weekday}</div>
              <div class="slot-pill">${d.slot}</div>
            </div>
            <div class="day-date">${d.dayMonth}</div>
            <div class="desc">${d.label}</div>
            <div class="meta">
              <span>💧 احتمال بارش: ${toFaDigits(d.rain)}٪</span>
              <span>💨 باد: ${toFaDigits(d.wind)} کیلومتر/ساعت</span>
            </div>
          </div>
        </div>
        <div class="icon-wrap">${d.svg}</div>
      </div>
    `).join('')}
  </div>

  <div class="footer">
    <div class="f-brand">کانال تعطیلی فارس • <span dir="ltr">@TatiliFars</span></div>
    <div class="f-time">به‌روزرسانی: امروز ساعت ${updateTime}</div>
    <div class="f-pill">پایگاه خبری تعطیلی فارس</div>
  </div>
</body>
</html>`;

  const browser = await chromium.launch({ headless: true });
  try {
    const page = await browser.newPage({
      viewport: { width: 920, height: 1180 },
      deviceScaleFactor: 2,
    });
    await page.setContent(html, { waitUntil: 'networkidle' });
    await page.waitForTimeout(800);

    const buffer = await page.screenshot({ fullPage: true, type: 'png' });

    const captionLines = days.map(
      (d) =>
        `🔹 <b>${d.slot} (${d.weekday} ${d.dayMonth}):</b>\n` +
        `${d.emoji} وضعیت: ${d.label}\n` +
        `🌡 دما: ${toFaDigits(d.min)}° تا ${toFaDigits(d.max)}° | 💧 بارش: ${toFaDigits(d.rain)}٪`
    );

    const caption =
      `🌦 <b>پیش‌بینی ۳ روزه هوای شیراز</b>\n\n` +
      captionLines.join('\n\n') +
      `\n\n🆔 @TatiliFars`;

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
