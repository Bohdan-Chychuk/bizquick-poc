{
/* ================== BizQuick POC ==================
   Гіпотеза: майстер без технічних навичок сам, без підказок, збере й опублікує
   сторінку з послугами, цінами та онлайн-записом за ≤ 15 хв.
   Режим тесту заміряє час, кроки, спроби публікації і збирає відповіді учасника. */

const $ = s => document.querySelector(s);
const app = $('#app'), panel = $('#panel'), scrim = $('#scrim');
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const uid = () => Math.random().toString(36).slice(2, 9);
const fmtT = s => s == null ? '—' : `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, '0')}`;
const store = {
  get(k, d) { try { const v = localStorage.getItem(k); return v ? JSON.parse(v) : d; } catch (e) { return d; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} }
};
const LIMIT = 15 * 60; // критерій: 15 хвилин
// Адреса веб-застосунку Google Apps Script (див. google-apps-script.gs). Порожньо — результати лише в браузері.
const SHEET_URL = 'https://script.google.com/macros/s/AKfycbyeY5Ue-jAtA7dQHSp9ESrhpQiE2Lka7d7A9KQCglhvbunUFswbz1mDbs6WHqa8AAtM/exec';

/* ---------- дані шаблонів ---------- */
const NICHES = {
  nails:   { label: 'Манікюр',      color: '#C2416B', name: 'Nail Studio',    sub: 'Манікюр і педикюр', svc: [['Манікюр + покриття', 900, 90], ['Корекція нарощування', 800, 120], ['Педикюр', 1000, 90]] },
  barber:  { label: 'Барбершоп',    color: '#2E3A4F', name: 'Barber Room',    sub: 'Чоловічі стрижки',  svc: [['Чоловіча стрижка', 600, 60], ['Стрижка + борода', 850, 90], ['Оформлення бороди', 400, 30]] },
  massage: { label: 'Масаж',        color: '#2F7D6B', name: 'Massage Studio', sub: 'Масаж і релакс',    svc: [['Класичний масаж спини', 700, 60], ['Антицелюлітний масаж', 900, 60], ['Масаж обличчя', 600, 40]] },
  cosmo:   { label: 'Косметологія', color: '#7A4FC4', name: 'Beauty Cabinet', sub: 'Догляд за шкірою',  svc: [['Чистка обличчя', 1200, 90], ['Пілінг', 900, 60], ['Консультація', 300, 30]] },
};
const CATALOG = [
  { type: 'header',   title: 'Шапка',                 desc: 'Ім’я, ніша, місто' },
  { type: 'services', title: 'Послуги й ціни',        desc: 'Прайс із тривалістю' },
  { type: 'gallery',  title: 'Мої роботи',            desc: 'Фото ваших робіт' },
  { type: 'booking',  title: 'Онлайн-запис',          desc: 'Календар з вільними вікнами' },
  { type: 'prepay',   title: 'Передоплата',           desc: 'LiqPay, mono або WayForPay' },
  { type: 'telegram', title: 'Нагадування в Telegram', desc: 'Клієнт не забуде про візит' },
  { type: 'reviews',  title: 'Відгуки',               desc: 'Що кажуть клієнти' },
  { type: 'about',    title: 'Про мене',              desc: 'Кілька слів про вас' },
  { type: 'contacts', title: 'Контакти',              desc: 'Адреса, телефон, Instagram' },
];
const TITLE = Object.fromEntries(CATALOG.map(c => [c.type, c.title]));
const COLORS = ['#2F5BEA', '#C2416B', '#2E3A4F', '#2F7D6B', '#7A4FC4', '#C2600C'];
const FONTS = [['Inter', 'Сучасний'], ['Playfair Display', 'Елегантний'], ['Nunito', 'М’який']];
const DAYS = ['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Нд'];

function defaults(type, n) {
  const N = NICHES[n] || NICHES.nails;
  return {
    header: { name: N.name, sub: N.sub, city: 'Львів' },
    services: { items: N.svc.map(([name, price, dur]) => ({ id: uid(), name, price, dur })) },
    gallery: { photos: [] },
    booking: { days: [0, 1, 2, 3, 4, 5], from: 10, to: 19, step: 60 },
    prepay: { pct: 30, prov: 'monobank' },
    telegram: { h24: true, h2: true },
    reviews: { items: [{ id: uid(), who: 'Ірина', text: 'Дуже акуратно і швидко, запишусь ще!' }] },
    about: { text: 'Працюю з 2019 року, використовую стерильні інструменти та якісні матеріали.' },
    contacts: { addr: 'вул. Городоцька, 10', phone: '+380 67 000 00 00', ig: '@my.studio' },
  }[type];
}

/* ---------- стан ---------- */
let S = store.get('bq_state', null) || fresh();
function fresh() { return { view: 'home', niche: null, color: '#2F5BEA', font: 'Inter', blocks: [], published: false, bookings: [], test: null, sel: null }; }
const save = () => store.set('bq_state', S);
const T = () => S.test;
const now = () => Date.now();
const elapsed = () => T() ? (now() - T().t0) / 1000 : 0;
function log(type, extra) {
  if (!T() || T().finished) return;
  T().events.push({ t: Math.round(elapsed()), type, ...(extra || {}) });
  save();
}

/* ---------- тост ---------- */
let tt;
function toast(msg) { const el = $('#toast'); el.textContent = msg; el.hidden = false; clearTimeout(tt); tt = setTimeout(() => el.hidden = true, 3500); }

/* ---------- верхня панель ---------- */
function topbar() {
  const mid = $('#topMid'), act = $('#topAct');
  mid.innerHTML = ''; act.innerHTML = '';
  if (S.niche && ['editor', 'site', 'cabinet'].includes(S.view)) {
    const tabs = [['editor', 'Редактор'], ['site', 'Мій сайт'], ['cabinet', 'Кабінет']];
    mid.innerHTML = tabs.map(([v, l]) => `<button class="tab ${S.view === v ? 'on' : ''}" data-go="${v}" ${v !== 'editor' && !S.published ? 'disabled title="Спершу опублікуйте сторінку"' : ''}>${l}</button>`).join('');
  }
  if (S.view === 'editor') act.innerHTML = `<button class="btn sm" data-act="style">Стиль</button><button class="btn sm pri" data-act="publish">${S.published ? 'Оновити сайт' : 'Опублікувати'}</button>`;
  if (T() && !T().finished && S.view !== 'home' && S.view !== 'intro') act.innerHTML += `<span class="badge">Тест триває</span><button class="btn sm dark" data-act="finish">Завершити тест</button>`;
}

/* ---------- рендер блоків сайту ---------- */
function blockHTML(b, live) {
  const d = b.data, has = t => S.blocks.some(x => x.type === t);
  switch (b.type) {
    case 'header': return `<div class="hd"><div class="av">${esc((d.name || '?').trim().charAt(0).toUpperCase())}</div><h2>${esc(d.name || 'Ваше ім’я')}</h2><p>${esc(d.sub)}${d.city ? ' · ' + esc(d.city) : ''}</p></div>`;
    case 'services': return `<div class="sec"><h3>Послуги й ціни</h3>${d.items.length ? d.items.map(i => `<div class="svc"><span>${esc(i.name || 'Послуга')}<small>${esc(i.dur || 0)} хв</small></span><b>${esc(i.price || 0)} ₴</b></div>`).join('') : '<p class="mut small">Додайте першу послугу</p>'}</div>`;
    case 'gallery': {
      const tiles = d.photos.length ? d.photos.map(p => `<img src="${p}" alt="Робота майстра">`).join('') : ['#E9D5DC', '#DCD6EE', '#D6E6E1', '#EFE2D3', '#D9E1F2', '#EADBD3'].map(c => `<div style="background:${c}"></div>`).join('');
      return `<div class="sec"><h3>Мої роботи</h3><div class="gal">${tiles}</div>${d.photos.length ? '' : '<p class="note">Тут будуть ваші фото — додайте їх у налаштуваннях блоку</p>'}</div>`;
    }
    case 'booking': return live ? bookingWidget() : `<div class="sec"><h3>Онлайн-запис</h3><p class="small mut">${d.days.map(i => DAYS[i]).join(', ')} · ${d.from}:00–${d.to}:00</p><div class="slots">${slotsFor(d).slice(0, 6).map(s => `<span class="chip">${s}</span>`).join('')}</div>${has('prepay') ? `<p class="note">Передоплата ${S.blocks.find(x => x.type === 'prepay').data.pct}% при записі</p>` : ''}</div>`;
    case 'prepay': return `<div class="sec"><h3>Передоплата</h3><p class="small">При записі клієнт вносить ${d.pct}% вартості через ${esc(d.prov)}. Гроші одразу надходять на ваш рахунок.</p></div>`;
    case 'telegram': return `<div class="sec"><h3>Нагадування в Telegram</h3><p class="small">Клієнт отримає нагадування${d.h24 ? ' за 24 год' : ''}${d.h24 && d.h2 ? ' і' : ''}${d.h2 ? ' за 2 год' : ''} до візиту.</p></div>`;
    case 'reviews': return `<div class="sec"><h3>Відгуки</h3>${d.items.map(r => `<div class="rev"><b>${esc(r.who)}</b><p class="small" style="margin:4px 0 0">${esc(r.text)}</p></div>`).join('')}</div>`;
    case 'about': return `<div class="sec"><h3>Про мене</h3><p class="small" style="margin:0">${esc(d.text)}</p></div>`;
    case 'contacts': return `<div class="sec"><h3>Контакти</h3><p class="small" style="margin:0">${esc(d.addr)}<br>${esc(d.phone)}<br>Instagram: ${esc(d.ig)}</p></div>`;
  }
  return '';
}
function slotsFor(d) { const out = []; for (let m = d.from * 60; m + d.step <= d.to * 60; m += d.step) out.push(`${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`); return out; }
const siteStyle = () => `--c:${S.color};--sf:'${S.font}'`;
const slugName = () => ((S.blocks.find(b => b.type === 'header')?.data.name || 'my').toLowerCase().replace(/[^a-z0-9а-яіїєґ]+/gi, '').slice(0, 18) || 'my') + '.bizquick.ua';

/* ---------- екрани ---------- */
const V = {};
V.home = () => `
<div class="wrap"><div class="hero">
  <div>
    <h1>Сайт із онлайн-записом за 15 хвилин</h1>
    <p class="lead">Proof of Concept BizQuick: майстер обирає шаблон під свою нішу, збирає сторінку з готових блоків, публікує її — і клієнти записуються самі.</p>
    <div class="row">
      <button class="btn pri" data-go="intro">Почати тест</button>
      <button class="btn" data-act="demo">Відкрити без тесту</button>
    </div>
    <p class="small mut" style="margin-top:18px"><a href="#results" class="mut">Результати тестів на цьому пристрої</a> · POC для самостійного завдання №3</p>
  </div>
  <div class="hero-pic"><svg viewBox="0 0 400 360" width="100%" height="100%" style="position:absolute;inset:0" aria-label="Сторінка майстра, зібрана з блоків">
    <rect x="110" y="10" width="190" height="340" rx="28" fill="#15171C"/><rect x="120" y="22" width="170" height="316" rx="20" fill="#fff"/>
    <rect x="132" y="36" width="146" height="62" rx="10" fill="#C2416B"/><circle cx="205" cy="58" r="12" fill="#fff" opacity=".35"/><rect x="172" y="76" width="66" height="7" rx="3" fill="#fff"/>
    <rect x="132" y="108" width="146" height="70" rx="10" fill="#F6F5F2"/><rect x="142" y="120" width="70" height="7" rx="3" fill="#15171C"/><rect x="142" y="138" width="90" height="5" rx="2" fill="#B5B2AA"/><rect x="250" y="136" width="20" height="7" rx="3" fill="#15171C"/><rect x="142" y="156" width="80" height="5" rx="2" fill="#B5B2AA"/><rect x="250" y="154" width="20" height="7" rx="3" fill="#15171C"/>
    <rect x="132" y="188" width="146" height="88" rx="10" fill="#F6F5F2" stroke="#2F5BEA" stroke-width="2" stroke-dasharray="6 4"/><rect x="142" y="200" width="60" height="7" rx="3" fill="#15171C"/>
    <g fill="#fff" stroke="#DEDCD6">${[0, 1, 2].map(i => `<rect x="${142 + i * 44}" y="218" width="38" height="20" rx="6"/>`).join('')}</g><rect x="186" y="218" width="38" height="20" rx="6" fill="#2F5BEA"/>
    <rect x="142" y="250" width="126" height="16" rx="6" fill="#2F5BEA"/>
    <rect x="132" y="286" width="146" height="40" rx="10" fill="#F6F5F2"/>
    <g><rect x="292" y="190" width="104" height="40" rx="10" fill="#2F5BEA"/><text x="344" y="215" fill="#fff" font-family="Inter,sans-serif" font-size="13" font-weight="700" text-anchor="middle">+ Онлайн-запис</text></g>
    <g><rect x="0" y="110" width="104" height="40" rx="10" fill="#fff" stroke="#DEDCD6"/><text x="52" y="135" fill="#15171C" font-family="Inter,sans-serif" font-size="13" font-weight="700" text-anchor="middle">Послуги й ціни</text></g>
    <path d="M292 210 L282 210" stroke="#2F5BEA" stroke-width="2"/><path d="M104 130 L130 130" stroke="#B5B2AA" stroke-width="2"/>
  </svg></div>
</div></div>`;

V.intro = () => `
<div class="wrap narrow"><h1>Тест прототипу</h1>
<p class="lead">Дякуємо, що допомагаєте! Тест займає до 15 хвилин. Ми перевіряємо продукт, а не вас: помилок тут не буває.</p>
<form class="card stack" id="introForm">
  <label class="f">Ваше ім’я або псевдонім<input type="text" name="who" required placeholder="Напр., Олена"></label>
  <label class="f">Чим ви займаєтесь<select name="role"><option>Майстер манікюру</option><option>Барбер / перукар</option><option>Масажист</option><option>Косметолог</option><option>Брові / вії</option><option>Інше</option></select></label>
  <label class="f">Як зараз приймаєте записи<select name="now"><option>Instagram Direct</option><option>Телефон / Viber / Telegram</option><option>Система запису (Altegio, Booksy тощо)</option><option>Свій сайт</option><option>Інше</option></select></label>
  <label class="f">Чи створювали ви колись сайт<select name="exp"><option>Ніколи</option><option>Пробував(-ла), не вийшло</option><option>Так, сам(-а)</option></select></label>
  <div class="task"><p><b>Завдання.</b> Уявіть, що клієнти пишуть вам у Direct, а ви хочете, щоб вони записувались самі.</p>
  <p>1. Створіть у BizQuick свою сторінку: з вашим ім’ям, щонайменше двома вашими послугами з цінами та можливістю записатися онлайн. Опублікуйте її.</p>
  <p>2. Відкрийте опубліковану сторінку як клієнт і запишіться до себе на будь-який час.</p>
  <p class="small mut">Коли закінчите — натисніть «Завершити тест» угорі.</p></div>
  <button class="btn pri" type="submit">Почати</button>
</form></div>`;

V.niche = () => `
<div class="wrap"><h1>Яка у вас ніша?</h1><p class="lead">Ми підготуємо сторінку-шаблон з типовими послугами — ви зможете все змінити.</p>
<div class="niches">${Object.entries(NICHES).map(([k, n]) => `<button class="niche" data-niche="${k}"><span class="sw" style="background:${n.color}">${n.label[0]}</span><h3>${n.label}</h3><span class="small mut">${n.svc.map(s => s[0]).slice(0, 2).join(', ')}…</span></button>`).join('')}</div></div>`;

V.editor = () => `
<div class="ed">
  <div class="ed-bar"><button class="btn" data-act="lib">+ Додати блок</button><button class="btn" data-act="style">Колір і шрифт</button></div>
  <div class="phone s" style="${siteStyle()}"><div class="url">${esc(slugName())}</div>
  ${S.blocks.map((b, i) => `<div class="blk ${S.sel === b.id ? 'sel' : ''}" data-edit="${b.id}"><span class="blk-tag">${TITLE[b.type]}</span><div class="blk-tools"><button data-up="${b.id}" aria-label="Вище" ${i === 0 ? 'disabled' : ''}>↑</button><button data-down="${b.id}" aria-label="Нижче" ${i === S.blocks.length - 1 ? 'disabled' : ''}>↓</button><button data-del="${b.id}" aria-label="Видалити">×</button></div>${blockHTML(b, false)}</div>`).join('')}
  <button class="add-blk" data-act="lib">+ Додати блок</button>
  </div>
</div>`;

V.site = () => {
  const pub = T() && !T().booked;
  return `<div class="site">
  ${S.justPublished ? `<div class="ok pubnote">Сайт опубліковано: <b>${esc(slugName())}</b>. Посилання можна поставити в шапку Instagram.</div>` : ''}
  <div class="phone s" style="${siteStyle()}"><div class="url">${esc(slugName())}</div>${S.blocks.map(b => `<div style="margin-bottom:10px">${blockHTML(b, true)}</div>`).join('')}</div></div>`;
};

/* ---------- віджет запису для клієнта ---------- */
let BK = { svc: null, day: null, time: null, step: 1 };
function nextDays(d) { const out = []; const base = new Date(); for (let i = 1; out.length < 7 && i < 21; i++) { const x = new Date(base); x.setDate(base.getDate() + i); const wd = (x.getDay() + 6) % 7; if (d.days.includes(wd)) out.push(x); } return out; }
const dkey = x => `${x.getFullYear()}-${x.getMonth() + 1}-${x.getDate()}`;
const dlabel = x => `${DAYS[(x.getDay() + 6) % 7]}, ${x.getDate()}.${String(x.getMonth() + 1).padStart(2, '0')}`;
function bookingWidget() {
  const b = S.blocks.find(x => x.type === 'booking').data, svcs = S.blocks.find(x => x.type === 'services')?.data.items || [];
  const pre = S.blocks.find(x => x.type === 'prepay')?.data, tg = S.blocks.find(x => x.type === 'telegram');
  if (BK.step === 3) return `<div class="sec"><h3>Ви записані!</h3><p class="small">${esc(BK.done)}</p>${tg ? '<span class="pill">Нагадування прийде в Telegram</span>' : '<p class="small mut">Майстер підтвердить запис.</p>'}<div class="step"><button class="chip" data-bk="again">Записатися ще раз</button></div></div>`;
  const days = nextDays(b), svc = svcs.find(s => s.id === BK.svc);
  const taken = new Set(S.bookings.filter(x => x.day === BK.day).map(x => x.time));
  const price = svc ? Number(svc.price) || 0 : 0, dep = pre ? Math.round(price * pre.pct / 100) : 0;
  return `<div class="sec" id="bookW"><h3>Онлайн-запис</h3>
  <div class="step"><span class="small mut">1. Послуга</span><div class="slots">${svcs.map(s => `<button class="chip ${BK.svc === s.id ? 'on' : ''}" data-bsvc="${s.id}">${esc(s.name)} · ${esc(s.price)} ₴</button>`).join('') || '<span class="small mut">Майстер ще не додав послуг</span>'}</div></div>
  ${svc ? `<div class="step"><span class="small mut">2. День</span><div class="slots">${days.map(x => `<button class="chip ${BK.day === dkey(x) ? 'on' : ''}" data-bday="${dkey(x)}" data-blabel="${dlabel(x)}">${dlabel(x)}</button>`).join('')}</div></div>` : ''}
  ${svc && BK.day ? `<div class="step"><span class="small mut">3. Час</span><div class="slots">${slotsFor(b).map(t => `<button class="chip ${BK.time === t ? 'on' : ''}" data-btime="${t}" ${taken.has(t) ? 'disabled' : ''}>${t}</button>`).join('')}</div></div>` : ''}
  ${BK.time ? `<div class="step"><label class="f">Ваше ім’я<input type="text" id="cName" value="${esc(BK.name || '')}"></label><label class="f">Телефон<input type="tel" id="cPhone" value="${esc(BK.phone || '')}" placeholder="+380"></label>
   ${pre ? `<p class="small">До сплати зараз: <b>${dep} ₴</b> (${pre.pct}%), решта — на місці.</p>` : ''}
   <button class="cta" data-bk="confirm">${pre ? `Оплатити ${dep} ₴ і записатися` : 'Записатися'}</button>${pre ? '<p class="note">Демо: справжня оплата в POC не проводиться</p>' : ''}</div>` : ''}
  </div>`;
}

V.cabinet = () => {
  const sum = S.bookings.reduce((a, b) => a + (b.dep || 0), 0);
  return `<div class="wrap"><h1>Кабінет майстра</h1><p class="lead">Записи, які клієнти зробили через ваш сайт.</p>
  <div class="kpis"><div class="kpi"><b>${S.bookings.length}</b><span class="small mut">записів</span></div><div class="kpi"><b>${sum} ₴</b><span class="small mut">передоплат отримано (демо)</span></div><div class="kpi"><b>${S.blocks.length}</b><span class="small mut">блоків на сайті</span></div></div>
  ${S.bookings.length ? `<div class="card scroll"><table><thead><tr><th>Дата</th><th>Час</th><th>Послуга</th><th>Клієнт</th><th>Передоплата</th></tr></thead><tbody>${S.bookings.map(b => `<tr><td>${esc(b.dayLabel)}</td><td>${esc(b.time)}</td><td>${esc(b.svc)}</td><td>${esc(b.name)}<br><span class="mut">${esc(b.phone)}</span></td><td class="n">${b.dep ? esc(b.dep) + ' ₴' : '—'}</td></tr>`).join('')}</tbody></table></div>` : '<div class="card"><p class="mut" style="margin:0">Поки що записів немає. Відкрийте вкладку «Мій сайт» і запишіться як клієнт.</p></div>'}</div>`;
};

V.survey = () => {
  const sc = (name, n) => `<div class="scale">${Array.from({ length: n }, (_, i) => `<label><input type="radio" name="${name}" value="${i + 1}" required>${i + 1}</label>`).join('')}</div>`;
  return `<div class="wrap narrow"><h1>Кілька питань</h1><p class="lead">Чесні відповіді допоможуть найбільше.</p>
  <form class="card stack" id="survey">
   <div class="f"><b>Наскільки легко було створити сторінку?</b><span class="small mut">1 — дуже важко, 7 — дуже легко</span>${sc('seq', 7)}</div>
   <div class="f"><b>Наскільки ймовірно, що ви поставили б таке посилання у свій Instagram?</b><span class="small mut">1 — точно ні, 5 — точно так</span>${sc('use', 5)}</div>
   <label class="f">Скільки ви готові платити за це на місяць<select name="price"><option>Не платив(-ла) б</option><option>до 150 ₴</option><option>150–300 ₴</option><option>300–500 ₴</option><option>понад 500 ₴</option></select></label>
   <label class="f">Що було найскладнішим або незрозумілим?<textarea name="hard"></textarea></label>
   <label class="f">Чого не вистачило, щоб ви почали цим користуватися?<textarea name="miss"></textarea></label>
   <button class="btn pri" type="submit">Надіслати</button>
  </form></div>`;
};

function checks() {
  const h = S.blocks.find(b => b.type === 'header'), s = S.blocks.find(b => b.type === 'services');
  const named = h && h.data.name.trim() && !Object.values(NICHES).some(n => n.name === h.data.name.trim());
  const svcOk = s && s.data.items.filter(i => i.name.trim() && Number(i.price) > 0).length >= 2;
  const bookOk = S.blocks.some(b => b.type === 'booking');
  return { named: !!named, svcOk: !!svcOk, bookOk };
}

function result(t) {
  const ev = t.events, first = k => ev.find(e => e.type === k);
  const pub = first('published'), bk = first('booking');
  const c = t.final || {};
  return {
    id: t.id, who: t.who, role: t.role, now: t.now, exp: t.exp, date: new Date(t.t0).toLocaleString('uk-UA'),
    niche: t.niche ? NICHES[t.niche].label : '—',
    publish_s: pub ? pub.t : null, booking_s: bk ? bk.t : null, total_s: t.total ?? null,
    publish_attempts: ev.filter(e => e.type === 'publish_try').length,
    failed_attempts: ev.filter(e => e.type === 'publish_try' && !e.ok).length,
    blocks_added: ev.filter(e => e.type === 'add').length, blocks_removed: ev.filter(e => e.type === 'del').length,
    moves: ev.filter(e => e.type === 'move').length, edits: ev.filter(e => e.type === 'edit').length, style: ev.filter(e => e.type === 'style').length,
    services: c.services ?? null, blocks: c.blocks || '', name_changed: c.named ?? null,
    success: !!pub && pub.t <= LIMIT,
    seq: t.survey?.seq ?? null, use: t.survey?.use ?? null, price: t.survey?.price || '', hard: t.survey?.hard || '', miss: t.survey?.miss || '',
  };
}
function resultText(r) {
  return `Учасник: ${r.who} (${r.role}) · записи зараз: ${r.now} · досвід сайтів: ${r.exp} · ${r.date}
Ніша: ${r.niche}
Опублікував сторінку: ${r.publish_s != null ? 'так, за ' + fmtT(r.publish_s) : 'ні'} · критерій ≤15 хв: ${r.success ? 'виконано' : 'не виконано'}
Записався як клієнт: ${r.booking_s != null ? 'так, на ' + fmtT(r.booking_s) : 'ні'} · загальний час: ${fmtT(r.total_s)}
Спроб публікації: ${r.publish_attempts} (невдалих: ${r.failed_attempts}) · блоків додано/видалено: ${r.blocks_added}/${r.blocks_removed} · переміщень: ${r.moves} · редагувань: ${r.edits} · змін стилю: ${r.style}
Підсумкова сторінка: ${r.blocks} · послуг: ${r.services} · своє ім’я: ${r.name_changed ? 'так' : 'ні'}
Легкість (1–7): ${r.seq ?? '—'} · поставив би в Instagram (1–5): ${r.use ?? '—'} · готовий платити: ${r.price || '—'}
Найскладніше: ${r.hard || '—'}
Чого не вистачило: ${r.miss || '—'}`;
}

function sheetRow(r) {
  return { 'ID': r.id, 'Дата': r.date, 'Учасник': r.who, 'Хто': r.role, 'Записи зараз': r.now, 'Досвід сайтів': r.exp, 'Ніша': r.niche,
    'Опублікував': r.publish_s != null ? 'так' : 'ні', 'До публікації, с': r.publish_s ?? '', 'До публікації': fmtT(r.publish_s), 'Критерій ≤15 хв': r.success ? 'так' : 'ні',
    'Записався як клієнт': r.booking_s != null ? 'так' : 'ні', 'До запису, с': r.booking_s ?? '', 'Загальний час, с': r.total_s ?? '',
    'Спроб публікації': r.publish_attempts, 'Невдалих спроб': r.failed_attempts, 'Блоків додано': r.blocks_added, 'Блоків видалено': r.blocks_removed,
    'Переміщень': r.moves, 'Редагувань': r.edits, 'Змін стилю': r.style, 'Блоки сторінки': r.blocks, 'Послуг': r.services ?? '', 'Своє ім’я': r.name_changed ? 'так' : 'ні',
    'Легкість (1–7)': r.seq ?? '', 'Instagram (1–5)': r.use ?? '', 'Готовий платити': r.price, 'Найскладніше': r.hard, 'Чого не вистачило': r.miss };
}
function sendToSheet(t) {
  if (!SHEET_URL) return Promise.resolve('off');
  return fetch(SHEET_URL, { method: 'POST', mode: 'no-cors', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify(sheetRow(result(t))) })
    .then(() => { t.sent = true; save(); markSent(); return 'ok'; }, () => { t.sent = false; save(); markSent(); return 'fail'; });
}
function markSent() {
  const el = document.getElementById('sendState'); if (!el || !T()) return;
  el.className = T().sent ? 'ok' : 'warn';
  el.textContent = T().sent ? 'Результат автоматично надіслано організатору. Дякуємо!' : 'Не вдалося надіслати автоматично — натисніть «Скопіювати результат» і перешліть текст організатору.';
}

V.done = () => {
  const r = result(T());
  return `<div class="wrap narrow"><h1>Дякуємо!</h1><p class="lead">Тест завершено.${SHEET_URL ? '' : ' Натисніть «Скопіювати результат» і надішліть його організатору.'}</p>
  ${SHEET_URL ? `<div id="sendState" class="${T().sent ? 'ok' : 'warn'}" style="margin-bottom:16px">${T().sent ? 'Результат автоматично надіслано організатору. Дякуємо!' : 'Надсилаємо результат…'}</div>` : ''}
  <div class="kpis"><div class="kpi"><b>${fmtT(r.publish_s)}</b><span class="small mut">до публікації</span></div><div class="kpi"><b>${r.publish_attempts}</b><span class="small mut">спроб публікації</span></div><div class="kpi"><b>${r.seq ?? '—'}/7</b><span class="small mut">легкість</span></div></div>
  <pre class="out" id="out">${esc(resultText(r))}</pre>
  <div class="row"><button class="btn pri" data-copy="out">Скопіювати результат</button><button class="btn" data-act="newtest">Новий учасник</button><a class="btn ghost" href="#results">Усі результати</a></div></div>`;
};

V.results = () => {
  const list = store.get('bq_sessions', []).map(result);
  const pubs = list.filter(r => r.publish_s != null).map(r => r.publish_s).sort((a, b) => a - b);
  const med = pubs.length ? (pubs.length % 2 ? pubs[(pubs.length - 1) / 2] : (pubs[pubs.length / 2 - 1] + pubs[pubs.length / 2]) / 2) : null;
  const avg = k => { const v = list.map(r => r[k]).filter(x => x != null); return v.length ? (v.reduce((a, b) => a + Number(b), 0) / v.length).toFixed(1).replace('.', ',') : '—'; };
  const ok = list.filter(r => r.success).length;
  const all = list.map(resultText).join('\n\n---\n\n');
  return `<div class="wrap"><h1>Результати тестів</h1><p class="lead">Сесії, пройдені на цьому пристрої. Критерій успіху: ≥ 4 з 5 учасників опублікували сторінку без підказок за ≤ 15 хв.</p>
  <div class="kpis"><div class="kpi"><b>${list.length}</b><span class="small mut">учасників</span></div><div class="kpi"><b>${ok} з ${list.length}</b><span class="small mut">виконали критерій</span></div><div class="kpi"><b>${fmtT(med)}</b><span class="small mut">медіана до публікації</span></div><div class="kpi"><b>${avg('seq')}</b><span class="small mut">легкість, з 7</span></div><div class="kpi"><b>${avg('use')}</b><span class="small mut">поставив би, з 5</span></div></div>
  ${list.length ? `<div class="card scroll"><table><thead><tr><th>Учасник</th><th>Ніша</th><th>До публікації</th><th>Спроб</th><th>Запис</th><th>Легкість</th><th>Instagram</th><th>Ціна</th></tr></thead><tbody>${list.map(r => `<tr><td>${esc(r.who)}<br><span class="mut">${esc(r.role)}</span></td><td>${esc(r.niche)}</td><td class="n">${fmtT(r.publish_s)} ${r.success ? '<span class="pill">ок</span>' : ''}</td><td class="n">${r.publish_attempts}</td><td class="n">${fmtT(r.booking_s)}</td><td class="n">${r.seq ?? '—'}</td><td class="n">${r.use ?? '—'}</td><td>${esc(r.price)}</td></tr>`).join('')}</tbody></table></div>
  <h2 style="margin-top:24px">Текст для звіту</h2><pre class="out" id="allout">${esc(all)}</pre>
  <div class="row"><button class="btn pri" data-copy="allout">Скопіювати все</button><button class="btn" data-act="dl">Завантажити JSON</button><button class="btn ghost" data-act="clear">Очистити</button></div>
  <div id="clearBox"></div>` : '<div class="card"><p class="mut" style="margin:0">Ще немає завершених тестів на цьому пристрої.</p></div>'}
  <p style="margin-top:20px"><a href="#" class="btn">На головну</a></p></div>`;
};

/* ---------- панель ---------- */
function openPanel(html) { panel.innerHTML = html; panel.hidden = false; scrim.hidden = false; panel.querySelector('input,select,button')?.focus(); }
function closePanel() { panel.hidden = true; scrim.hidden = true; panel.innerHTML = ''; if (S.sel) { S.sel = null; render(); } }
const ph = t => `<div class="ph"><h2>${t}</h2><button class="btn sm ghost" data-act="close" aria-label="Закрити">Готово</button></div>`;

function libPanel() {
  openPanel(ph('Додати блок') + `<div class="lib">${CATALOG.map(c => { const used = S.blocks.some(b => b.type === c.type); return `<button data-add="${c.type}" ${used ? 'disabled' : ''}><b>${c.title}${used ? ' · вже є' : ''}</b><small>${c.desc}</small></button>`; }).join('')}</div>`);
}
function stylePanel() {
  openPanel(ph('Колір і шрифт') + `<div class="stack"><div class="f"><b>Головний колір</b><div class="sw-row">${COLORS.map(c => `<button class="swatch ${S.color === c ? 'on' : ''}" style="background:${c}" data-color="${c}" aria-label="Колір ${c}"></button>`).join('')}</div></div>
  <div class="f"><b>Шрифт</b><div class="row">${FONTS.map(([f, l]) => `<button class="fontb ${S.font === f ? 'on' : ''}" data-font="${f}" style="font-family:'${f}'">Аа <span class="small">${l}</span></button>`).join('')}</div></div></div>`);
}
function editPanel(id) {
  const b = S.blocks.find(x => x.id === id); if (!b) return;
  S.sel = id; const d = b.data; let f = '';
  const inp = (k, l, v, type = 'text') => `<label class="f">${l}<input type="${type}" data-k="${k}" value="${esc(v)}"></label>`;
  switch (b.type) {
    case 'header': f = inp('name', 'Ім’я або назва студії', d.name) + inp('sub', 'Що ви робите', d.sub) + inp('city', 'Місто', d.city); break;
    case 'services': f = `<div id="svcList">${d.items.map(i => `<div class="li" data-row="${i.id}"><label class="f">Послуга<input type="text" data-svc="name" value="${esc(i.name)}"></label><label class="f">Ціна, ₴<input type="number" inputmode="numeric" data-svc="price" value="${esc(i.price)}"></label><label class="f dur">Хв<input type="number" inputmode="numeric" data-svc="dur" value="${esc(i.dur)}"></label><button class="x" data-svcdel="${i.id}" aria-label="Видалити послугу">×</button></div>`).join('')}</div><button class="btn" data-act="svcadd">+ Додати послугу</button>`; break;
    case 'gallery': f = `<label class="f">Додати фото робіт<input type="file" accept="image/*" multiple id="photos"></label><p class="small mut">Фото зберігаються лише у вашому браузері (POC).</p>${d.photos.length ? `<button class="btn" data-act="photoclear">Прибрати фото</button>` : ''}`; break;
    case 'booking': f = `<div class="f"><b>Робочі дні</b><div class="days">${DAYS.map((n, i) => `<label><input type="checkbox" data-day="${i}" ${d.days.includes(i) ? 'checked' : ''}>${n}</label>`).join('')}</div></div>
      <div class="row"><label class="f" style="flex:1">З<select data-k="from" data-num>${Array.from({ length: 14 }, (_, i) => i + 7).map(h => `<option value="${h}" ${d.from === h ? 'selected' : ''}>${h}:00</option>`).join('')}</select></label><label class="f" style="flex:1">До<select data-k="to" data-num>${Array.from({ length: 14 }, (_, i) => i + 9).map(h => `<option value="${h}" ${d.to === h ? 'selected' : ''}>${h}:00</option>`).join('')}</select></label></div>
      <label class="f">Крок запису<select data-k="step" data-num>${[30, 60, 90, 120].map(m => `<option value="${m}" ${d.step === m ? 'selected' : ''}>${m} хв</option>`).join('')}</select></label>`; break;
    case 'prepay': f = `<label class="f">Скільки брати наперед<select data-k="pct" data-num>${[20, 30, 50, 100].map(p => `<option value="${p}" ${d.pct === p ? 'selected' : ''}>${p}%</option>`).join('')}</select></label><label class="f">Платіжний сервіс<select data-k="prov">${['monobank', 'LiqPay', 'WayForPay'].map(p => `<option ${d.prov === p ? 'selected' : ''}>${p}</option>`).join('')}</select></label><p class="small mut">У POC оплата імітується.</p>`; break;
    case 'telegram': f = `<label class="row"><input type="checkbox" data-bool="h24" ${d.h24 ? 'checked' : ''}> За 24 години</label><label class="row"><input type="checkbox" data-bool="h2" ${d.h2 ? 'checked' : ''}> За 2 години</label><p class="small mut">У POC повідомлення імітуються.</p>`; break;
    case 'reviews': f = d.items.map((r, i) => inp(`rev.${i}.who`, 'Ім’я клієнта', r.who) + `<label class="f">Відгук<textarea data-k="rev.${i}.text">${esc(r.text)}</textarea></label>`).join(''); break;
    case 'about': f = `<label class="f">Про вас<textarea data-k="text">${esc(d.text)}</textarea></label>`; break;
    case 'contacts': f = inp('addr', 'Адреса', d.addr) + inp('phone', 'Телефон', d.phone, 'tel') + inp('ig', 'Instagram', d.ig); break;
  }
  openPanel(ph(TITLE[b.type]) + `<div class="stack" data-block="${id}">${f}<button class="btn ghost" data-del="${id}">Видалити блок</button></div>`);
  render(true);
}

function publishPanel() {
  const c = checks(), ok = c.named && c.svcOk && c.bookOk;
  log('publish_try', { ok });
  if (!ok) {
    openPanel(ph('Ще трохи') + `<div class="stack"><div class="warn">Щоб клієнти могли записатися, на сторінці має бути:</div>
    <p>${c.named ? '✓' : '○'} Ваше ім’я або назва студії в шапці</p><p>${c.svcOk ? '✓' : '○'} Щонайменше дві послуги з цінами</p><p>${c.bookOk ? '✓' : '○'} Блок «Онлайн-запис»</p></div>`);
    return;
  }
  const first = !S.published;
  S.published = true; S.justPublished = true;
  if (first) { log('published'); if (T()) T().final = { named: c.named, services: S.blocks.find(b => b.type === 'services').data.items.length, blocks: S.blocks.map(b => TITLE[b.type]).join(', ') }; }
  go('site'); toast(first ? 'Сайт опубліковано!' : 'Зміни опубліковано');
}

/* ---------- маршрутизація ---------- */
function go(v) { S.view = v; if (v !== 'site') S.justPublished = false; save(); closePanel(); render(); scrollTo(0, 0); }
function render(keepPanel) {
  const v = location.hash === '#results' ? 'results' : S.view;
  app.innerHTML = (V[v] || V.home)();
  topbar();
  if (!keepPanel && panel.hidden === false && !S.sel) {}
}

/* ---------- події ---------- */
document.addEventListener('click', e => {
  const t = e.target.closest('[data-go],[data-act],[data-niche],[data-add],[data-edit],[data-up],[data-down],[data-del],[data-color],[data-font],[data-svcdel],[data-copy],[data-bsvc],[data-bday],[data-btime],[data-bk]');
  if (!t) { if (e.target === scrim) closePanel(); return; }
  const ds = t.dataset;
  if (ds.go) { if (t.disabled) return; if (location.hash === '#results') history.replaceState(null, '', location.pathname); go(ds.go); return; }
  if (ds.niche) {
    S.niche = ds.niche; S.color = NICHES[ds.niche].color;
    S.blocks = ['header', 'services', 'gallery', 'booking', 'contacts'].map(type => ({ id: uid(), type, data: defaults(type, ds.niche) }));
    if (T()) { T().niche = ds.niche; log('niche', { niche: ds.niche }); }
    go('editor'); toast('Шаблон готовий. Натисніть на будь-який блок, щоб його змінити.'); return;
  }
  if (ds.add) { S.blocks.push({ id: uid(), type: ds.add, data: defaults(ds.add, S.niche) }); log('add', { block: ds.add }); save(); closePanel(); render(); toast(`Блок «${TITLE[ds.add]}» додано внизу сторінки`); return; }
  if (ds.up || ds.down) { e.stopPropagation(); const id = ds.up || ds.down, i = S.blocks.findIndex(b => b.id === id), j = ds.up ? i - 1 : i + 1; if (j < 0 || j >= S.blocks.length) return; [S.blocks[i], S.blocks[j]] = [S.blocks[j], S.blocks[i]]; log('move'); save(); render(!panel.hidden); return; }
  if (ds.del && !ds.svcdel) { e.stopPropagation(); const b = S.blocks.find(x => x.id === ds.del); S.blocks = S.blocks.filter(x => x.id !== ds.del); log('del', { block: b?.type }); save(); closePanel(); render(); toast(`Блок «${TITLE[b?.type] || ''}» видалено`); return; }
  if (ds.edit) { editPanel(ds.edit); return; }
  if (ds.color) { S.color = ds.color; log('style'); save(); render(true); stylePanel(); return; }
  if (ds.font) { S.font = ds.font; log('style'); save(); render(true); stylePanel(); return; }
  if (ds.svcdel) { const b = S.blocks.find(x => x.id === S.sel); b.data.items = b.data.items.filter(i => i.id !== ds.svcdel); log('edit', { f: 'svcdel' }); save(); render(true); editPanel(S.sel); return; }
  if (ds.copy) { const txt = document.getElementById(ds.copy).textContent; navigator.clipboard?.writeText(txt).then(() => toast('Скопійовано'), () => { selectText(ds.copy); toast('Виділено — натисніть Ctrl+C / «Копіювати»'); }) ?? selectText(ds.copy); return; }
  if (ds.bsvc) { BK.svc = ds.bsvc; BK.time = null; render(); return; }
  if (ds.bday) { BK.day = ds.bday; BK.dayLabel = ds.blabel; BK.time = null; render(); return; }
  if (ds.btime) { BK.time = ds.btime; render(); document.getElementById('cName')?.focus(); return; }
  if (ds.bk === 'again') { BK = { svc: null, day: null, time: null, step: 1 }; render(); return; }
  if (ds.bk === 'confirm') {
    const name = document.getElementById('cName').value.trim(), phone = document.getElementById('cPhone').value.trim();
    if (!name || phone.replace(/\D/g, '').length < 9) { toast('Вкажіть ім’я і номер телефону'); BK.name = name; BK.phone = phone; return; }
    const svc = S.blocks.find(x => x.type === 'services').data.items.find(s => s.id === BK.svc), pre = S.blocks.find(x => x.type === 'prepay')?.data;
    const dep = pre ? Math.round((Number(svc.price) || 0) * pre.pct / 100) : 0;
    t.disabled = true; t.textContent = pre ? 'Оплата…' : 'Записуємо…';
    setTimeout(() => {
      S.bookings.push({ day: BK.day, dayLabel: BK.dayLabel, time: BK.time, svc: svc.name, name, phone, dep });
      BK = { step: 3, done: `${svc.name}, ${BK.dayLabel} о ${BK.time}${dep ? `. Передоплату ${dep} ₴ отримано.` : '.'}` };
      log('booking'); if (T()) T().booked = true; save(); render(); toast('Майстру надійшов новий запис (Telegram, демо)');
    }, pre ? 1200 : 500);
    return;
  }
  const a = ds.act;
  if (a === 'demo') { S = fresh(); go('niche'); return; }
  if (a === 'lib') return libPanel();
  if (a === 'style') return stylePanel();
  if (a === 'close') return closePanel();
  if (a === 'publish') return publishPanel();
  if (a === 'svcadd') { const b = S.blocks.find(x => x.id === S.sel); b.data.items.push({ id: uid(), name: '', price: '', dur: 60 }); log('edit', { f: 'svcadd' }); save(); render(true); editPanel(S.sel); panel.querySelector('#svcList .li:last-child input')?.focus(); return; }
  if (a === 'photoclear') { const b = S.blocks.find(x => x.id === S.sel); b.data.photos = []; save(); render(true); editPanel(S.sel); return; }
  if (a === 'finish') { T().total = Math.round(elapsed()); log('finish'); go('survey'); return; }
  if (a === 'newtest') { S = fresh(); history.replaceState(null, '', location.pathname); go('intro'); return; }
  if (a === 'dl') { const blob = new Blob([JSON.stringify(store.get('bq_sessions', []).map(result), null, 2)], { type: 'application/json' }); const l = document.createElement('a'); l.href = URL.createObjectURL(blob); l.download = 'bizquick-poc-results.json'; document.body.append(l); l.click(); l.remove(); return; }
  if (a === 'clear') { $('#clearBox').innerHTML = `<div class="warn" style="margin-top:12px">Видалити всі результати з цього пристрою? <button class="btn sm" data-act="clearyes">Так, видалити</button></div>`; return; }
  if (a === 'clearyes') { store.set('bq_sessions', []); render(); return; }
});
function selectText(id) { const r = document.createRange(); r.selectNodeContents(document.getElementById(id)); const s = getSelection(); s.removeAllRanges(); s.addRange(r); }

let editTimer = {};
document.addEventListener('input', e => {
  const el = e.target, box = el.closest('[data-block]'); if (!box) return;
  const b = S.blocks.find(x => x.id === box.dataset.block); if (!b) return;
  if (el.dataset.k) {
    const path = el.dataset.k.split('.');
    let v = el.dataset.num !== undefined ? Number(el.value) : el.value;
    if (path[0] === 'rev') b.data.items[+path[1]][path[2]] = v; else b.data[path[0]] = v;
  } else if (el.dataset.svc) {
    const row = el.closest('[data-row]'), it = b.data.items.find(i => i.id === row.dataset.row);
    it[el.dataset.svc] = el.dataset.svc === 'name' ? el.value : el.value === '' ? '' : Number(el.value);
  } else if (el.dataset.day) {
    const i = +el.dataset.day; b.data.days = el.checked ? [...new Set([...b.data.days, i])].sort() : b.data.days.filter(x => x !== i);
  } else if (el.dataset.bool) b.data[el.dataset.bool] = el.checked;
  else if (el.id === 'photos') {
    [...el.files].slice(0, 6).forEach(file => { const fr = new FileReader(); fr.onload = () => { b.data.photos.push(fr.result); b.data.photos = b.data.photos.slice(-6); save(); render(true); }; fr.readAsDataURL(file); });
    log('edit', { f: 'photo' }); return;
  }
  const key = b.id + (el.dataset.k || el.dataset.svc || el.dataset.day || el.dataset.bool);
  clearTimeout(editTimer[key]); editTimer[key] = setTimeout(() => log('edit', { block: b.type }), 800);
  save(); render(true);
});
document.addEventListener('change', e => { if (e.target.matches('select[data-k],input[type=checkbox]')) e.target.dispatchEvent(new Event('input', { bubbles: true })); });

document.addEventListener('submit', e => {
  e.preventDefault();
  const fd = Object.fromEntries(new FormData(e.target));
  if (e.target.id === 'introForm') {
    S = fresh(); S.test = { id: uid(), t0: now(), who: fd.who.trim(), role: fd.role, now: fd.now, exp: fd.exp, events: [] };
    log('start'); go('niche'); return;
  }
  if (e.target.id === 'survey') {
    T().survey = { seq: +fd.seq, use: +fd.use, price: fd.price, hard: fd.hard.trim(), miss: fd.miss.trim() };
    T().finished = true; if (T().total == null) T().total = Math.round(elapsed());
    const list = store.get('bq_sessions', []); list.push(T()); store.set('bq_sessions', list);
    go('done'); sendToSheet(T());
  }
});
document.addEventListener('keydown', e => { if (e.key === 'Escape' && !panel.hidden) closePanel(); });
$('#logo').addEventListener('click', e => { e.preventDefault(); history.replaceState(null, '', location.pathname); if (T() && !T().finished) { toast('Тест триває — натисніть «Завершити тест», коли закінчите'); return; } go('home'); });
addEventListener('hashchange', () => render());

if (!V[S.view]) S.view = 'home';
render();
}
