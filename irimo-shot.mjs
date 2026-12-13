import { chromium } from 'playwright';

const { BOT_TOKEN, ADMIN_ID } = process.env;
if (!BOT_TOKEN || !ADMIN_ID) process.exit(1);

const fa = (v) => String(v).replace(/\d/g, (d) => '۰۱۲۳۴۵۶۷۸۹'[d]);

const weatherMap = (c) => {
  if (c === 0) return { label: 'آفتابی و صاف', emoji: '☀️', type: 'sun', glow: 'rgba(251,191,36,0.32)' };
  if (c <= 2) return { label: 'کمی تا نیمه‌ابری', emoji: '⛅', type: 'partly', glow: 'rgba(251,191,36,0.22)' };
  if (c === 3) return { label: 'ابری', emoji: '☁️', type: 'cloud', glow: 'rgba(148,163,184,0.25)' };
  if (c === 45 || c === 48) return { label: 'مه‌آلود', emoji: '🌫', type: 'fog', glow: 'rgba(148,163,184,0.22)' };
  if ([51, 53, 55, 56, 57].includes(c)) return { label: 'نم‌نم باران', emoji: '🌦', type: 'drizzle', glow: 'rgba(56,189,248,0.28)' };
  if ([61, 63, 80, 81].includes(c)) return { label: 'بارانی', emoji: '🌧', type: 'rain', glow: 'rgba(56,189,248,0.35)' };
  if ([65, 66, 67, 82].includes(c)) return { label: 'بارش شدید باران', emoji: '⛈', type: 'rain', glow: 'rgba(14,165,233,0.4)' };
  if ([71, 73, 75, 77, 85, 86].includes(c)) return { label: 'برفی', emoji: '❄️', type: 'snow', glow: 'rgba(186,230,253,0.32)' };
  if ([95, 96, 99].includes(c)) return { label: 'رگبار و رعدوبرق', emoji: '⛈', type: 'storm', glow: 'rgba(250,204,21,0.32)' };
  return { label: 'نیمه‌ابری', emoji: '⛅', type: 'partly', glow: 'rgba(148,163,184,0.22)' };
};

const iconSVG = (t, i) => {
  const cloud = (c1, c2, y = 68) => `
    <defs><linearGradient id="g${i}" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stop-color="${c1}"/><stop offset="100%" stop-color="${c2}"/></linearGradient></defs>
    <path d="M26 ${y}h60a18 18 0 0 0 3-35.7A25 25 0 0 0 37 ${y - 30}a15 15 0 0 0-11 30z" fill="url(#g${i})" filter="drop-shadow(0 10px 14px rgba(0,0,0,0.45))"/>`;
  if (t === 'sun') return `<svg viewBox="0 0 120 120" class="w-icon"><defs><radialGradient id="s${i}" cx="35%" cy="35%" r="65%"><stop offset="0%" stop-color="#FFFBEB"/><stop offset="50%" stop-color="#F59E0B"/><stop offset="100%" stop-color="#EA580C"/></radialGradient></defs><g stroke="#FDE047" stroke-width="5.5" stroke-linecap="round"><line x1="60" y1="10" x2="60" y2="21"/><line x1="60" y1="99" x2="60" y2="110"/><line x1="10" y1="60" x2="21" y2="60"/><line x1="99" y1="60" x2="110" y2="60"/><line x1="24" y1="24" x2="32" y2="32"/><line x1="88" y1="88" x2="96" y2="96"/><line x1="96" y1="24" x2="88" y2="32"/><line x1="32" y1="88" x2="24" y2="96"/></g><circle cx="60" cy="60" r="29" fill="url(#s${i})" filter="drop-shadow(0 0 16px rgba(251,191,36,0.75))"/></svg>`;
  if (t === 'partly') return `<svg viewBox="0 0 120 120" class="w-icon"><circle cx="44" cy="44" r="22" fill="#F59E0B" filter="drop-shadow(0 0 14px rgba(251,191,36,0.75))"/>${cloud('#FFFFFF', '#94A3B8', 84)}</svg>`;
  if (t === 'rain' || t === 'drizzle') return `<svg viewBox="0 0 120 120" class="w-icon">${cloud('#E2E8F0', '#475569')}<g stroke="#38BDF8" stroke-width="5" stroke-linecap="round" filter="drop-shadow(0 0 6px rgba(56,189,248,0.85))"><line x1="38" y1="77" x2="31" y2="96"/><line x1="54" y1="80" x2="47" y2="100"/><line x1="70" y1="77" x2="63" y2="96"/><line x1="84" y1="80" x2="77" y2="98"/></g></svg>`;
  if (t === 'storm') return `<svg viewBox="0 0 120 120" class="w-icon">${cloud('#CBD5E1', '#334155', 66)}<polygon points="62,65 48,87 58,87 52,108 74,80 62,80" fill="#FACC15" filter="drop-shadow(0 0 10px rgba(250,204,21,0.9))"/></svg>`;
  if (t === 'snow') return `<svg viewBox="0 0 120 120" class="w-icon">${cloud('#E2E8F0', '#94A3B8')}<g fill="#E0F2FE"><circle cx="38" cy="84" r="5"/><circle cx="58" cy="90" r="5.5"/><circle cx="78" cy="84" r="5"/></g></svg>`;
  if (t === 'fog') return `<svg viewBox="0 0 120 120" class="w-icon">${cloud('#CBD5E1', '#64748B', 64)}<g stroke="#E2E8F0" stroke-width="5" stroke-linecap="round" opacity="0.85"><line x1="24" y1="80" x2="94" y2="80"/><line x1="34" y1="93" x2="84" y2="93"/></g></svg>`;
  return `<svg viewBox="0 0 120 120" class="w-icon">${cloud('#F8FAFC', '#64748B', 80)}</svg>`;
};

async function main() {
  const res = await fetch('https://api.open-meteo.com/v1/forecast?latitude=29.5918&longitude=52.5837&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max,wind_speed_10m_max&timezone=Asia%2FTehran&forecast_days=4');
  const data = await res.json();
  const slots = ['۲۴ ساعت اول', '۲۴ ساعت دوم', '۲۴ ساعت سوم'];

  const days = [1, 2, 3].map((i, idx) => {
    const d = new Date(`${data.daily.time[i]}T12:00:00+03:30`);
    const w = weatherMap(data.daily.weather_code[i]);
    return {
      slot: slots[idx],
      weekday: new Intl.DateTimeFormat('fa-IR', { timeZone: 'Asia/Tehran', weekday: 'long' }).format(d),
      dayMonth: new Intl.DateTimeFormat('fa-IR', { timeZone: 'Asia/Tehran', day: 'numeric', month: 'long' }).format(d),
      ...w,
      svg: iconSVG(w.type, idx),
      max: Math.round(data.daily.temperature_2m_max[i]),
      min: Math.round(data.daily.temperature_2m_min[i]),
      rain: Math.round(data.daily.precipitation_probability_max[i] ?? 0),
      wind: Math.round(data.daily.wind_speed_10m_max[i] ?? 0),
    };
  });

  const updateTime = new Intl.DateTimeFormat('fa-IR', { timeZone: 'Asia/Tehran', hour: '2-digit', minute: '2-digit' }).format(new Date());

  const html = `<!DOCTYPE html><html lang="fa" dir="rtl"><head><meta charset="UTF-8"/>
<link href="https://fonts.googleapis.com/css2?family=Vazirmatn:wght@400;600;700;800;900&display=swap" rel="stylesheet">
<style>
  *{box-sizing:border-box;margin:0;padding:0}
  body{width:920px;font-family:'Vazirmatn',Tahoma,sans-serif;color:#f8fafc;padding:48px 44px 40px;
    background:radial-gradient(circle at 12% 8%,rgba(56,189,248,.22),transparent 42%),
    radial-gradient(circle at 88% 22%,rgba(99,102,241,.24),transparent 45%),
    linear-gradient(165deg,#0b162c 0%,#0d1326 55%,#070a14 100%)}
  .header{text-align:center;margin-bottom:34px}
  .title{font-size:48px;font-weight:900;margin-bottom:8px;text-shadow:0 6px 24px rgba(0,0,0,.45)}
  .subtitle{font-size:22px;color:#94a3b8;margin-bottom:18px}
  .badge{display:inline-block;background:rgba(56,189,248,.16);border:1px solid rgba(125,211,252,.4);color:#bae6fd;padding:7px 22px;border-radius:999px;font-size:20px;font-weight:700;direction:ltr}
  .cards{display:flex;flex-direction:column;gap:22px}
  .card{position:relative;display:flex;align-items:center;justify-content:space-between;overflow:hidden;
    background:linear-gradient(135deg,rgba(255,255,255,.12),rgba(255,255,255,.04));
    border:1px solid rgba(255,255,255,.2);border-radius:30px;padding:26px 32px;
    box-shadow:0 22px 44px rgba(0,0,0,.42),inset 0 1.5px 1px rgba(255,255,255,.32)}
  .glow{position:absolute;left:-30px;top:50%;transform:translateY(-50%);width:230px;height:230px;border-radius:50%;filter:blur(42px)}
  .rg{display:flex;align-items:center;gap:26px;position:relative;z-index:2}
  .temps{min-width:205px;text-align:center;padding-left:24px;border-left:1px solid rgba(255,255,255,.16)}
  .trow{display:flex;align-items:center;justify-content:center;gap:12px;font-size:48px;font-weight:900;direction:ltr}
  .tmax{color:#fb923c}.tsep{color:rgba(255,255,255,.22);font-weight:400;font-size:38px}.tmin{color:#38bdf8}
  .tsub{font-size:16px;color:#94a3b8;margin-top:8px}
  .info{display:flex;flex-direction:column;gap:6px}
  .dtop{display:flex;align-items:center;gap:12px}
  .dname{font-size:31px;font-weight:800}
  .pill{font-size:14px;font-weight:700;color:#cbd5e1;background:rgba(255,255,255,.1);border:1px solid rgba(255,255,255,.16);padding:3px 12px;border-radius:999px}
  .ddate{font-size:19px;color:#cbd5e1}.desc{font-size:21px;font-weight:700;margin-top:2px}
  .meta{display:flex;gap:18px;font-size:17px;color:#94a3b8;margin-top:4px}
  .w-icon{width:120px;height:120px;position:relative;z-index:2}
  .footer{text-align:center;margin-top:32px;padding-top:22px;border-top:1px solid rgba(255,255,255,.14)}
  .fbrand{font-size:22px;font-weight:800;margin-bottom:6px}.ftime{font-size:17px;color:#94a3b8;margin-bottom:10px}
  .fpill{display:inline-block;font-size:15px;color:#cbd5e1;background:rgba(255,255,255,.07);border:1px solid rgba(255,255,255,.14);padding:5px 18px;border-radius:10px}
</style></head><body>
  <div class="header">
    <div class="title">پیش‌بینی ۳ روزه هوای شیراز</div>
    <div class="subtitle">وضعیت جوی و دمای شیراز برای ۳ روز آینده</div>
    <div class="badge">@TatiliFars</div>
  </div>
  <div class="cards">${days.map((d) => `
    <div class="card">
      <div class="glow" style="background:${d.glow}"></div>
      <div class="rg">
        <div class="temps">
          <div class="trow"><span class="tmax">${fa(d.max)}°</span><span class="tsep">|</span><span class="tmin">${fa(d.min)}°</span></div>
          <div class="tsub">بیشینه: <span dir="ltr">${fa(d.max)}°</span> / کمینه: <span dir="ltr">${fa(d.min)}°</span></div>
        </div>
        <div class="info">
          <div class="dtop"><div class="dname">${d.weekday}</div><div class="pill">${d.slot}</div></div>
          <div class="ddate">${d.dayMonth}</div>
          <div class="desc">${d.label}</div>
          <div class="meta"><span>💧 احتمال بارش: ${fa(d.rain)}٪</span><span>💨 باد: ${fa(d.wind)} کیلومتر/ساعت</span></div>
        </div>
      </div>
      ${d.svg}
    </div>`).join('')}
  </div>
  <div class="footer">
    <div class="fbrand">کانال تعطیلی فارس • <span dir="ltr">@TatiliFars</span></div>
    <div class="ftime">به‌روزرسانی: امروز ساعت ${updateTime}</div>
    <div class="fpill">پایگاه خبری تعطیلی فارس</div>
  </div>
</body></html>`;

  const browser = await chromium.launch({ headless: true });
  try {
    const page = await browser.newPage({ viewport: { width: 920, height: 1160 }, deviceScaleFactor: 1.5 });
    await page.setContent(html, { waitUntil: 'networkidle' });
    await page.waitForTimeout(600);
    const buffer = await page.screenshot({ fullPage: true, type: 'jpeg', quality: 88 });

    const caption = `🌦 <b>پیش‌بینی ۳ روزه هوای شیراز</b>\n\n` +
      days.map((d) => `🔹 <b>${d.slot} (${d.weekday} ${d.dayMonth}):</b>\n${d.emoji} وضعیت: ${d.label}\n🌡 دما: ${fa(d.min)}° تا ${fa(d.max)}° | 💧 بارش: ${fa(d.rain)}٪`).join('\n\n') +
      `\n\n🆔 @TatiliFars`;

    const form = new FormData();
    form.append('chat_id', ADMIN_ID);
    form.append('caption', caption);
    form.append('parse_mode', 'HTML');
    form.append('photo', new Blob([buffer], { type: 'image/jpeg' }), 'shiraz-weather.jpg');

    const tg = await fetch(`https://api.telegram.org/bot${BOT_TOKEN}/sendPhoto`, { method: 'POST', body: form });
    const resTg = await tg.json();
    if (!resTg.ok) throw new Error(JSON.stringify(resTg));
  } finally {
    await browser.close();
  }
}

main().catch(async (err) => {
  await fetch(`https://api.telegram.org/bot${BOT_TOKEN}/sendMessage`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ chat_id: ADMIN_ID, text: `❌ خطا:\n${err.message}` }),
  });
  process.exit(1);
});
