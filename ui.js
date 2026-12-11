// Ніша Радар — інтерфейс у стилі Zlit. Працює і як програма (ПК/телефон), і як розширення Chrome.
(async function () {
  if (window.__storeReady) await window.__storeReady;
  const WEB = !!self.__WEB__;
  const $ = (s, r) => (r || document).querySelector(s);
  const $$ = (s, r) => [...(r || document).querySelectorAll(s)];
  const { fmt, pct } = NA;
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const send = (cmd, extra = {}) => chrome.runtime.sendMessage({ cmd, ...extra });
  const get = async k => (await chrome.storage.local.get(k))[k];
  const set = (k, v) => chrome.storage.local.set({ [k]: v });
  const ageTxt = d => d >= 365 ? (d / 365).toFixed(1).replace('.0', '') + ' р. тому' : d >= 30 ? Math.round(d / 30) + ' міс. тому' : Math.max(1, Math.round(d)) + ' дн. тому';
  const cls = t => t >= 65 ? 'good' : t >= 45 ? 'mid' : 'bad';
  const r1 = x => Math.round((x || 0) * 100);
  const money = n => n >= 1000 ? (n / 1000).toFixed(n >= 1e4 ? 0 : 1).replace('.0', '') + 'k' : String(Math.round(n));
  const upd = d => d >= 0.15 ? d.toFixed(1) + '/день' : '~' + Math.max(1, Math.round(d * 30)) + '/міс';

  const S = { profile: (await get('profile')) || null, ownKey: (await get('key')) || '', trial: (await get('trial')) || { used: 0 }, history: (await get('history')) || [], current: null,
    prefs: { clean: true, minKeep: 45, keepDays: 60, view: 'short', ...((await get('prefs')) || {}) }, tab: null, sugs: [] };

  // ---------- ключ: у кожного свій; вбудований — лише 3 пробні аналізи ----------
  const TRIAL_MAX = 3;
  const BUILTIN = (self.CONFIG && CONFIG.YT_API_KEY) || '';
  const trialLeft = () => BUILTIN ? Math.max(0, TRIAL_MAX - (S.trial.used || 0)) : 0;
  const keyNow = () => S.ownKey || (trialLeft() ? BUILTIN : '');

  // ---------- іконки (як у Zlit) ----------
  const I = {
    analyze: '<circle cx="11" cy="11" r="7"/><path d="M20 20l-4-4M8 11h6"/>',
    auto: '<path d="M13 2L4.5 13.5H11l-1 8.5 8.5-11.5H12z"/>',
    favs: '<path d="M12 3.5l2.6 5.3 5.9.9-4.3 4.1 1 5.8L12 16.9l-5.2 2.7 1-5.8-4.3-4.1 5.9-.9z"/>',
    compare: '<path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/>',
    settings: '<path d="M4 6h10M18 6h2M4 12h4M12 12h8M4 18h12"/><circle cx="16" cy="6" r="2"/><circle cx="10" cy="12" r="2"/><circle cx="18" cy="18" r="2"/>',
    sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>',
    moon: '<path d="M20 14.5A8 8 0 019.5 4 8 8 0 1020 14.5z"/>',
    plus: '<path d="M12 5v14M5 12h14"/>', trash: '<path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3"/>',
    copy: '<rect x="8" y="8" width="12" height="12" rx="2"/><path d="M16 8V5a1 1 0 00-1-1H5a1 1 0 00-1 1v10a1 1 0 001 1h3"/>',
    globe: '<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3c2.5 2.7 3.8 5.7 3.8 9s-1.3 6.3-3.8 9c-2.5-2.7-3.8-5.7-3.8-9S9.5 5.7 12 3z"/>',
    star: '<path d="M12 3.5l2.6 5.3 5.9.9-4.3 4.1 1 5.8L12 16.9l-5.2 2.7 1-5.8-4.3-4.1 5.9-.9z"/>',
    dl: '<path d="M12 4v11M7 10l5 5 5-5M5 20h14"/>', ext: '<path d="M14 4h6v6M20 4l-9 9M18 14v5a1 1 0 01-1 1H5a1 1 0 01-1-1V7a1 1 0 011-1h5"/>',
    logo: '<g stroke="#fff"><circle cx="12" cy="12" r="8.6" stroke-width="1.7" opacity=".55"/><circle cx="12" cy="12" r="4.9" stroke-width="1.7" opacity=".85"/></g>' +
      '<path d="M12 12L12 3.4A8.6 8.6 0 0118.1 5.9Z" fill="#fff" stroke="none" opacity=".35"/><path d="M12 12l5.6-5.6" stroke="#fff" stroke-width="2.4"/>' +
      '<circle cx="15.3" cy="7.4" r="1.6" fill="#fff" stroke="none"/><circle cx="12" cy="12" r="1.7" fill="#fff" stroke="none"/>',
    share: '<path d="M12 3v12M8 7l4-4 4 4"/><path d="M6 11H5a1 1 0 00-1 1v8a1 1 0 001 1h14a1 1 0 001-1v-8a1 1 0 00-1-1h-1"/>',
    addsq: '<rect x="4" y="4" width="16" height="16" rx="3"/><path d="M12 8v8M8 12h8"/>',
    play: '<path d="M7 4.5v15l12.5-7.5z"/>', pause: '<path d="M7 5v14M17 5v14"/>'
  };
  const ic = k => '<svg viewBox="0 0 24 24">' + (I[k] || '') + '</svg>';
  const PAGES = { analyze: 'Аналіз ніші', auto: 'Автопілот', favs: 'Обране', compare: 'Порівняння', settings: 'Налаштування' };
  const SECTIONS = [{ g: 'Ніші', items: ['analyze', 'auto', 'favs', 'compare'] }, { g: 'Програма', items: ['settings'] }];
  const BOTTOM = ['analyze', 'auto', 'favs', 'compare', 'settings'];
  const BNAME = { analyze: 'Аналіз', auto: 'Автопілот', favs: 'Обране', compare: 'Порівняння', settings: 'Ще' };

  // ---------- каркас ----------
  document.body.innerHTML = `
  <header class="topbar">
    <div class="brand"><span class="logo">${ic('logo')}</span><span class="brand-t">Ніша Радар</span></div>
    <div class="sp"></div>
    <span class="quota-pill" id="quota"></span>
    <button class="btn sm" id="install-btn" hidden>${ic('dl')}<span class="hide-s">Встановити</span></button>
    <button class="btn icon ghost" id="theme-btn" title="Тема"></button>
    <button class="avatar" id="avatar" title="Профіль" hidden></button>
  </header>
  <div class="layout"><nav class="side" id="side"></nav><main id="main"></main></div>
  <nav class="bottom" id="bottom"></nav>
  <div class="toast" id="toast" hidden></div><div class="sheet" id="sheet" hidden></div>`;
  function setTheme(th) {
    document.documentElement.dataset.theme = th;
    try { localStorage.setItem('nr.theme', JSON.stringify(th)); } catch (e) {}
    $('#theme-btn').innerHTML = ic(th === 'dark' ? 'sun' : 'moon');
    const m = document.querySelector('meta[name="theme-color"]'); if (m) m.content = th === 'dark' ? '#0a0a0c' : '#ffffff';
  }
  $('#theme-btn').onclick = () => setTheme(document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark');
  setTheme(document.documentElement.dataset.theme || 'dark');
  const page = () => (location.hash.slice(1) || 'analyze').split('/')[0];
  function renderNav() {
    const cur = page();
    $('#side').innerHTML = SECTIONS.map(g => `<div class="ng">${g.g}</div>` + g.items.map(k => `<a href="#${k}" class="ni${k === cur ? ' on' : ''}">${ic(k)}<span>${PAGES[k]}</span></a>`).join('')).join('');
    $('#bottom').innerHTML = BOTTOM.map(k => `<a href="#${k}" class="bi${k === cur ? ' on' : ''}">${ic(k)}<span>${BNAME[k]}</span></a>`).join('');
  }
  let toastT;
  function toast(msg) { const el = $('#toast'); el.textContent = msg; el.hidden = false; clearTimeout(toastT); toastT = setTimeout(() => (el.hidden = true), 4000); }
  async function showQuota() {
    const q = await CORE.getQuota(), left = Math.max(0, CORE.DAILY - q.used);
    $('#quota').textContent = `Ліміт: ${fmt(left)} · ≈${Math.floor(left / 105)} перевірок`;
    $('#quota').title = `Використано сьогодні ${q.used} з ${CORE.DAILY}. Повний аналіз ≈310, швидкий ≈105.`;
  }
  // встановлення програми
  let deferred = null;
  window.addEventListener('beforeinstallprompt', e => { e.preventDefault(); deferred = e; $('#install-btn').hidden = false; });
  const IOS = /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const STANDALONE = window.matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
  if (WEB && IOS && !STANDALONE) $('#install-btn').hidden = false;
  function iosSheet() {
    const sh = $('#sheet'); sh.hidden = false;
    sh.innerHTML = `<div class="sheet-in" style="text-align:center"><span class="logo big" style="width:72px;height:72px;margin:10px auto 12px">${ic('logo')}</span>
      <h3>Встановити на iPhone</h3><ol>
      <li>Відкрий цю сторінку саме в <b>Safari</b>.</li>
      <li>Натисни <b>«Поділитися»</b> <span class="ios-ic">${ic('share')}</span> внизу екрана.</li>
      <li>Прокрути і вибери <b>«На екран Додому»</b> <span class="ios-ic">${ic('addsq')}</span>.</li>
      <li>Натисни <b>«Додати»</b> — на екрані зʼявиться червоний значок «Ніша Радар».</li></ol>
      <button class="btn primary wide" id="sh-ok">Зрозуміло</button></div>`;
    $('#sh-ok').onclick = () => { sh.hidden = true; };
  }
  $('#sheet').onclick = e => { if (e.target.id === 'sheet') $('#sheet').hidden = true; };
  $('#install-btn').onclick = async () => {
    if (IOS) return iosSheet();
    if (!deferred) return toast('Меню браузера ⋮ → «Встановити програму»');
    deferred.prompt(); await deferred.userChoice; deferred = null; $('#install-btn').hidden = true;
  };
  // підсвічування того, на що натиснув
  document.addEventListener('click', e => {
    const el = e.target.closest('.btn, .bi, .ni, .chip, .avatar, tr.clk');
    if (!el) return;
    el.classList.remove('flash'); void el.offsetWidth; el.classList.add('flash');
    setTimeout(() => el.classList.remove('flash'), 500);
  }, true);

  const card = (title, body, extra) => `<section class="card${extra ? ' ' + extra : ''}">${title ? `<h3>${title}</h3>` : ''}${body}</section>`;
  const head = (k, right) => `<div class="phead"><h1>${PAGES[k]}</h1>${right || ''}</div>`;
  const kpi = (l, v, sub) => `<div class="kpi"><div class="kl">${l}</div><div class="kv">${v}</div><div class="kd">${sub || ''}</div></div>`;
  const loading = txt => `<div class="loading"><span></span><span></span><span></span></div><div class="status" style="text-align:center">${esc(txt || '')}</div>`;
  const bars = items => `<div class="bars">${items.map(i => `<div class="bar"><div class="bl"><span>${i.l}</span><b>${i.txt}</b></div><div class="bt"><i style="width:${Math.max(1, i.v * 100)}%"></i></div></div>`).join('')}</div>`;
  const sw = (id, on, label) => `<label class="sw"><input type="checkbox" id="${id}"${on ? ' checked' : ''}><span></span>${label}</label>`;
  function status(msg, err) { const el = $('#status'); if (el) { el.className = 'status' + (err ? ' err' : ''); el.textContent = msg || ''; } else if (msg) toast(msg); }
  function download(name, text, type) {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([text], { type })); a.download = name; a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 3000);
  }
  function csv(name, header, rows) {
    const q = v => { v = v == null ? '' : String(v); return /[";\n]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v; };
    download(name, '﻿' + [header, ...rows].map(r => r.map(q).join(';')).join('\n'), 'text/csv;charset=utf-8');
  }

  // ======================= АНАЛІЗ =======================
  const REGIONS = [['', 'Весь світ'], ['US', 'США'], ['GB', 'Британія'], ['UA', 'Україна'], ['PL', 'Польща'], ['DE', 'Німеччина'], ['ES', 'Іспанія'], ['BR', 'Бразилія'], ['IN', 'Індія'], ['CA', 'Канада'], ['AU', 'Австралія']];
  const LANGS = [['', 'Будь-яка мова'], ['en', 'Англійська'], ['uk', 'Українська'], ['ru', 'Російська'], ['pl', 'Польська'], ['de', 'Німецька'], ['es', 'Іспанська'], ['pt', 'Португальська']];
  const opt = (arr, v) => arr.map(([k, n]) => `<option value="${k}"${k === v ? ' selected' : ''}>${n}</option>`).join('');

  async function pageAnalyze() {
    const region = (await get('region')) || '', lang = (await get('lang')) || '';
    $('#main').innerHTML = head('analyze') + `
      ${!S.current ? `<div class="hero"><span class="logo big">${ic('logo')}</span><h1>Знайди нішу, де можна вирости</h1>
        <p>Попит, конкуренція, шанс для нового каналу, старі хіти для переробки — і коротка відповідь: варто чи ні.</p></div>` : ''}
      ${card('', `<div class="search"><div class="search-row"><input class="inp" id="q" placeholder="Тема або ніша, напр.: roblox war games, рибалка взимку" autocomplete="off" value="${esc(S.current ? S.current.query : '')}">
        <button class="btn primary big" id="go">${ic('analyze')}Аналізувати</button></div>
        <div class="opts-row"><select class="inp" id="region">${opt(REGIONS, region)}</select><select class="inp" id="lang">${opt(LANGS, lang)}</select>
        <button class="btn" id="sug">Підніші <small class="muted">безкоштовно</small></button><button class="btn" id="to-auto">${ic('auto')}В автопілот</button></div>
        <div class="chips" id="chips" style="margin:12px 0 0"></div><div class="status" id="status"></div></div>`)}
      <div id="res"></div>`;
    $('#go').onclick = () => runAnalysis($('#q').value);
    $('#q').onkeydown = e => { if (e.key === 'Enter') runAnalysis($('#q').value); };
    $('#sug').onclick = suggest;
    $('#to-auto').onclick = async () => {
      const q = $('#q').value.trim(); if (!q) return status('Впиши тему.', true);
      if (!S.ownKey) return keySheet('Автопілот працює зі своїм ключем.');
      await send('addSeeds', { seeds: [q], region: $('#region').value, lang: $('#lang').value });
      await send('set', { data: { on: true } });
      toast('Тему і її підніші передано автопілоту ✔');
    };
    $('#region').onchange = $('#lang').onchange = () => chrome.storage.local.set({ region: $('#region').value, lang: $('#lang').value });
    if (S.sugs.length) renderChips();
    if (S.current) renderResult(S.current);
  }
  function renderChips() {
    $('#chips').innerHTML = S.sugs.map(s => `<button class="chip" data-s="${esc(s)}">${esc(s)}</button>`).join('');
    $$('#chips .chip').forEach(c => c.onclick = () => { $('#q').value = c.dataset.s; runAnalysis(c.dataset.s); });
  }
  async function suggest() {
    const q = $('#q').value.trim(); if (!q) return status('Впиши тему, щоб знайти підніші.', true);
    status('Шукаю підніші в підказках YouTube...');
    S.sugs = (await CORE.suggestions(q, $('#lang').value)).slice(0, 40);
    renderChips();
    status(S.sugs.length ? 'Натисни на підтему, щоб її проаналізувати.' : 'Підказок не знайдено.');
  }

  async function runAnalysis(query, force) {
    query = (query || '').trim();
    if (!query) return status('Впиши нішу або тему.', true);
    if (!keyNow()) return keySheet();
    const region = $('#region') ? $('#region').value : '', lang = $('#lang') ? $('#lang').value : '';
    chrome.storage.local.set({ region, lang });
    const k = CORE.nkey(query, region, lang);
    const cached = S.history.find(h => CORE.nkey(h.query, h.region, h.lang) === k);
    if (!force && cached && Date.now() - cached.date < 3 * 864e5) {
      S.current = cached; renderResult(cached);
      status('Показано збережений аналіз — ліміт не витрачено.');
      return;
    }
    $('#go').disabled = true;
    $('#res').innerHTML = card('', loading('Починаю...'));
    try {
      const usingTrial = !S.ownKey;
      const res = await CORE.fullAnalysis(keyNow(), query, region, lang, m => { const s = $('#res .status'); if (s) s.textContent = m; });
      S.current = res;
      S.history = S.history.filter(h => CORE.nkey(h.query, h.region, h.lang) !== k);
      S.history.unshift(res); S.history = S.history.slice(0, 100);
      await set('history', S.history);
      if (usingTrial) { S.trial.used = (S.trial.used || 0) + 1; await set('trial', S.trial);
        toast(trialLeft() ? `Пробний аналіз. Залишилось: ${trialLeft()}` : 'Пробні аналізи закінчились — отримай свій ключ (2 хв)'); }
      renderResult(res); status('');
      $('#res').scrollIntoView({ behavior: 'smooth', block: 'start' });
    } catch (e) { $('#res').innerHTML = `<div class="note err">${esc(e.message)}</div>`; }
    finally { const g = $('#go'); if (g) g.disabled = false; showQuota(); }
  }

  const thumb = v => v.thumb || `https://i.ytimg.com/vi/${v.id}/mqdefault.jpg`;
  const vitem = (v, extra) => `<a class="vitem" href="https://www.youtube.com/watch?v=${esc(v.id)}" target="_blank" rel="noopener">
    <div class="vth"><img src="${esc(thumb(v))}" alt="" loading="lazy"></div>
    <div class="vin"><b>${esc(v.title)}</b><small>${esc(v.channelTitle)} · ${v.subs != null ? fmt(v.subs) + ' підп.' : 'підписники приховані'} · ${ageTxt(v.ageDays)}</small>
    <div class="vst"><span class="tag good">${fmt(v.views)} перегл.</span><span>${fmt(v.vpd)}/день</span>${extra ? extra(v) : ''}</div></div></a>`;
  const TABS = {
    remake: { t: '♻️ Старі хіти', hint: 'Відео 2+ роки тому з великими переглядами. Чим менше свіжих схожих — тим краще для переробки.',
      list: r => r.lists.remake, row: v => vitem(v, v => `<span class="tag ${v.freshSimilar <= 1 ? 'good' : 'mid'}">свіжих схожих: ${v.freshSimilar}</span>`) },
    outliers: { t: '🚀 Хіти малих каналів', hint: 'Набрали в 3+ рази більше переглядів, ніж у каналу підписників.',
      list: r => r.lists.outliers, row: v => vitem(v, v => `<span class="tag good">×${(v.ratio || 0).toFixed(1)}</span>`) },
    competitors: { t: '👥 Конкуренти', hint: 'Канали, що збирають найбільше переглядів у ніші.', list: r => r.lists.competitors || [],
      row: c => `<a class="chead c" href="https://www.youtube.com/channel/${esc(c.id)}" target="_blank" rel="noopener"><img src="${esc(c.thumb)}" alt="">
        <div><b>${esc(c.title)}</b><small>${c.subs != null ? fmt(c.subs) + ' підп.' : 'підписники приховані'} · +${c.subsPerMonth != null ? fmt(c.subsPerMonth) : '—'}/міс · ${c.perWeek != null ? c.perWeek.toFixed(1) : '—'} відео/тиж</small>
        <small>У ніші: ${c.nicheVideos} відео, ${fmt(c.nicheViews)} перегл. · найкраще: «${esc(c.best.title)}»</small></div></a>` },
    questions: { t: '💬 Питання глядачів', hint: 'Питання з коментарів під свіжими хітами — кожне може стати відео.', list: r => r.questions || [],
      row: q => `<div class="qrow"><b>👍 ${q.likes}</b><div>${esc(q.text)}${q.videoId ? ` <a class="small" href="https://www.youtube.com/watch?v=${esc(q.videoId)}" target="_blank" rel="noopener">відео ↗</a>` : ''}</div></div>` },
    newChannels: { t: '🆕 Нові канали', hint: 'Канали до року, які вже мають відео 10 тис.+ у ніші.', list: r => r.lists.newChannels,
      row: v => vitem(v, v => `<span class="tag">канал ${ageTxt(v.chAgeDays).replace(' тому', '')}</span>`) },
    top: { t: '🏆 Топ', hint: 'Найпопулярніші відео за запитом.', list: r => r.lists.top, row: v => vitem(v) }
  };

  function renderResult(res) {
    const hero = $('.hero'); if (hero) hero.remove();
    const m = res.metrics, B = (res.brief || NA.brief(res)).filter(b => b[0] !== 'Вердикт');
    const fk = CORE.nkey(res.query, res.region, res.lang);
    const isFull = S.prefs.view === 'full';
    const I2 = res.insights, F = res.formats, G = res.langGap;
    const top = (arr, n) => (arr || []).slice(0, n).map(x => `<b>${esc(x.k)}</b> <span class="muted small">×${x.lift.toFixed(1)}</span>`).join(', ') || '<span class="muted">мало даних</span>';
    $('#res').innerHTML = `
    ${card('', `<div class="res-top"><div class="ring xl" style="--p:${res.total}"><b>${res.total}<small>зі 100</small></b></div>
      <div><div class="verdict ${res.verdict.key}">${res.verdict.label}</div>
        <div class="tags"><span class="tag">${res.type.label}</span><span class="tag">${esc(m.category)}</span><span class="tag">${esc(res.query)}${res.region ? ' · ' + res.region : ''}${res.lang ? ' · ' + res.lang : ''}</span>${res.cloud ? '<span class="tag">☁ хмара</span>' : ''}</div>
        ${bars([{ l: 'Попит', v: res.scores.demand / 25, txt: Math.round(res.scores.demand) + '/25' }, { l: 'Низька конкуренція', v: res.scores.comp / 25, txt: Math.round(res.scores.comp) + '/25' },
          { l: 'Шанс новачка', v: res.scores.chance / 30, txt: Math.round(res.scores.chance) + '/30' }, { l: 'Переробка / ріст', v: res.scores.opp / 20, txt: Math.round(res.scores.opp) + '/20' }])}
        <div class="row-btns"><button class="btn sm" id="fav-btn">${ic('star')}<span>В обране</span></button><button class="btn sm" id="lg-btn">${ic('globe')}Інші мови <small class="muted">~630</small></button>
          <button class="btn sm ghost" id="re-btn">Оновити дані</button></div></div></div>`)}
    ${card('⚡ Коротко', `<div class="adv">${B.map(([k, v]) => `<div class="advi ${k === 'Ризик' ? 'db' : k === 'Чому' ? 'dg' : 'dm'}"><i></i><div><span class="lbl">${esc(k)}:</span> ${esc(v)}</div></div>`).join('')}</div>
      <div class="seg" style="margin:16px 0 0" id="vseg"><button data-v="short" class="${!isFull ? 'on' : ''}">Коротко</button><button data-v="full" class="${isFull ? 'on' : ''}">Повний розбір</button></div>`)}
    <div id="full" ${isFull ? '' : 'hidden'}>
      <div class="kpis">${kpi('Медіана свіжих відео', fmt(m.demandBase), 'переглядів')}${kpi('Нових відео', upd(m.uploadsPerDay), 'конкуренція')}
        ${kpi('Хіти малих каналів', pct(m.smallWinShare), 'до 20 тис. підп.')}${kpi('Нові канали з 10 тис.+', m.newChannels, 'за рік')}
        ${kpi('Канали-мільйонники', pct(m.bigShare), 'частка топу')}${kpi('Топ за останній рік', pct(m.recentShareTop), 'свіжість')}
        ${kpi('Вік топ-відео', m.medTopAge.toFixed(1) + ' р.', 'медіана')}${kpi('Дохід (приблизно)', money(m.income[0]) + '–' + money(m.income[1]), '$/міс при 8 відео')}</div>
      ${card('Чому такий результат', `<ul class="ins">${res.reasons.map(([k, t]) => `<li class="${k === '+' ? 'dg' : k === '-' ? 'db' : ''}">${esc(t)}</li>`).join('')}</ul>`)}
      <div class="two">
        ${card('🧠 Що працює в ніші', I2 ? `<div class="chips">${I2.keywords.length ? I2.keywords.map(k => `<span class="chip">${esc(k.w)}</span>`).join('') : '<span class="muted small">слова-хіти не виявлено</span>'}</div>
          <div class="mini"><div><small>Довжина</small>${top(I2.lengths, 2)}</div><div><small>Дні</small>${top(I2.days, 3)}</div><div><small>Час (Київ)</small>${top(I2.hours, 2)}</div><div><small>Назва у хітів</small><b>~${I2.titleLen.win}</b> <span class="muted small">симв.</span></div></div>
          <ul class="ins" style="margin-top:12px">${I2.pats.filter(p => Math.abs(p.win - p.all) >= 0.08).map(p => `<li class="${p.win > p.all ? 'dg' : 'db'}">${p.t}: у хітів ${pct(p.win)}, загалом ${pct(p.all)}</li>`).join('')}</ul>` : '<p class="muted">Замало свіжих відео для висновків.</p>')}
        ${card('🎬 Shorts чи довгі', F ? `<div class="mini"><div><small>Довгі (за рік)</small><b>${F.long.n ? fmt(F.long.med) : '—'}</b><small>відео: ${F.long.n} · хіти малих ${pct(F.long.small)}</small></div>
          <div><small>Shorts (за рік)</small><b>${F.shorts.n ? fmt(F.shorts.med) : '—'}</b><small>відео: ${F.shorts.n} · хіти малих ${pct(F.shorts.small)}</small></div></div>
          <div class="note info" style="margin:12px 0 0">${esc(F.tip)}</div>` : '<p class="muted">Онови дані, щоб побачити.</p>')}
      </div>
      ${res.ideas && res.ideas.length ? card('💡 Ідеї для відео', res.ideas.map((i, n) => `<div class="idea"><div class="ix"><div class="it">${i.t}</div><div class="tx">${esc(i.text)}</div>
        <div class="why">${esc(i.why)}${i.id ? ` · <a href="https://www.youtube.com/watch?v=${esc(i.id)}" target="_blank" rel="noopener">джерело ↗</a>` : ''}</div></div>
        <button class="btn sm icon ghost cp" data-n="${n}" title="Копіювати">${ic('copy')}</button></div>`).join('')) : ''}
      <div id="lg">${G ? renderLang(G) : ''}</div>
      <div class="note">💰 Дохід дуже приблизний: RPM категорії ~$${m.rpm[0]}–${m.rpm[1]} за 1000 переглядів, після монетизації (1000 підп. + 4000 год). Сильно залежить від країн глядачів.</div>
      <div class="seg" id="tseg">${Object.entries(TABS).map(([k, T]) => `<button data-k="${k}">${T.t} ${T.list(res).length}</button>`).join('')}</div>
      <section class="card vlist" id="tbody"></section>
    </div>`;
    $$('#vseg button').forEach(b => b.onclick = async () => {
      S.prefs.view = b.dataset.v; $$('#vseg button').forEach(x => x.classList.toggle('on', x === b));
      $('#full').hidden = S.prefs.view !== 'full';
      set('prefs', { ...((await get('prefs')) || {}), view: S.prefs.view });
    });
    const tab = k => {
      S.tab = k; const T = TABS[k], L = T.list(res);
      $$('#tseg button').forEach(b => b.classList.toggle('on', b.dataset.k === k));
      $('#tbody').innerHTML = `<p class="muted small" style="margin:6px 10px 10px">${T.hint}</p>` + (L.length ? L.map(T.row).join('') : '<p class="muted" style="margin:10px">Нічого не знайдено.</p>');
    };
    $$('#tseg button').forEach(b => b.onclick = () => tab(b.dataset.k));
    tab(S.tab && TABS[S.tab] ? S.tab : (res.lists.remake.length ? 'remake' : 'outliers'));
    $$('.cp').forEach(b => b.onclick = () => navigator.clipboard.writeText(res.ideas[+b.dataset.n].text).then(() => toast('Скопійовано ✔')));
    const favState = async () => { const on = ((await get('favs')) || []).some(f => f.k === fk); $('#fav-btn span').textContent = on ? 'В обраному' : 'В обране'; $('#fav-btn').classList.toggle('primary', on); return on; };
    favState();
    $('#fav-btn').onclick = async () => {
      if (await favState()) await send('favRemove', { k: fk });
      else await send('favAdd', { fav: { k: fk, query: res.query, region: res.region, lang: res.lang, snap: { d: res.date, total: res.total, medViews: Math.round(m.demandBase), smallShare: m.smallWinShare } } });
      favState(); toast((await favState()) ? 'Додано в обране — перевірятиметься щотижня ⭐' : 'Прибрано з обраного');
    };
    $('#lg-btn').onclick = () => runLang(res);
    $('#re-btn').onclick = () => runAnalysis(res.query, true);
  }
  function renderLang(G) {
    const rows = [...G.rows].sort((a, b) => (b.gap - a.gap) || ((b.total || 0) - (a.total || 0)));
    return card('🌍 Ця ніша іншими мовами', `<p class="muted small">🟢 — глядачі є, а відео мало або хіти беруть малі канали: можна зайти з адаптованою версією.</p>
      <div class="tbl"><table><tr><th></th><th>Мова</th><th>Запит</th><th>Бал</th><th>Медіана</th><th>Відео за рік</th><th>Хіти малих</th></tr>
      ${rows.map(r => r.error ? `<tr><td></td><td>${r.name}</td><td>${esc(r.q)}</td><td colspan="4" class="muted">${esc(r.error)}</td></tr>` :
        `<tr><td>${r.gap ? '🟢' : ''}</td><td>${r.name}</td><td>${esc(r.q)}</td><td><b class="${cls(r.total)}">${r.total}</b></td><td>${fmt(r.medViews)}</td><td>${r.count >= 50 ? '50+' : r.count}</td><td>${pct(r.smallShare)}</td></tr>`).join('')}</table></div>`);
  }
  async function runLang(res) {
    if (!S.ownKey) return keySheet('«Інші мови» працюють зі своїм ключем.');
    $('#lg-btn').disabled = true; $('#full').hidden = false; $('#lg').innerHTML = card('🌍 Ця ніша іншими мовами', loading('Перекладаю і перевіряю...'));
    $('#lg').scrollIntoView({ behavior: 'smooth', block: 'center' });
    try {
      const G = await CORE.langGap(S.ownKey, res.query, res.lang, m => { const s = $('#lg .status'); if (s) s.textContent = m; });
      res.langGap = G; $('#lg').innerHTML = renderLang(G);
      const i = S.history.findIndex(h => CORE.nkey(h.query, h.region, h.lang) === CORE.nkey(res.query, res.region, res.lang));
      if (i >= 0) { S.history[i].langGap = G; await set('history', S.history); }
      const g = G.rows.filter(r => r.gap).map(r => r.name);
      toast(g.length ? 'Можливості: ' + g.join(', ') : 'Явних «порожніх» мов не знайдено');
    } catch (e) { $('#lg').innerHTML = `<div class="note err">${esc(e.message)}</div>`; }
    finally { const b = $('#lg-btn'); if (b) b.disabled = false; showQuota(); }
  }

  // ======================= АВТОПІЛОТ =======================
  async function pageAuto() {
    const A = (await get('auto')) || {};
    $('#main').innerHTML = head('auto') + `
      ${card('', `<button class="btn primary bigstart${A.on ? ' stop' : ''}" id="a-start">${A.on ? '<span class="live"></span>Працює · Стоп' : ic('play') + 'Старт'}</button>
        <input type="checkbox" id="a-on" hidden${A.on ? ' checked' : ''}>
        <p class="muted small" style="margin:4px 0 14px">Сам бере підніші з підказок YouTube, перевіряє їх (~105 од.) і найкращі розбирає повністю.
        ${WEB ? 'У програмі працює, поки вона відкрита; цілодобово — через ☁ хмару.' : 'Працює у фоні, поки запущений Chrome.'} Схожі підніші пропускає — ліміт іде тільки на нове.</p>
        <textarea class="inp" id="seeds" placeholder="Теми, по одній у рядку. Напр.:&#10;roblox war games&#10;minecraft survival"></textarea>
        <div class="row-btns"><button class="btn primary" id="add">${ic('plus')}Додати й запустити</button><button class="btn ghost" id="clr">${ic('trash')}Очистити</button></div>
        <div class="fld" style="margin-top:14px"><span>Повний аналіз, якщо бал ≥</span><input class="inp" id="thr" type="number" min="0" max="100" value="${A.threshold ?? 60}"></div>
        <div class="fld"><span>Лишати ліміту для себе</span><input class="inp" id="res-q" type="number" min="0" max="9000" step="500" value="${A.reserve ?? 1500}"></div>
        <div class="muted small">Країна і мова — з полів на сторінці «Аналіз».</div>`)}
      <div id="a-state"></div>
      ${card('Знайдені ніші', `<div class="toolbar"><input class="inp" id="f-t" placeholder="Фільтр за назвою"><input class="inp" id="f-m" type="number" min="0" max="100" placeholder="Бал від" style="max-width:110px">
        <button class="btn" id="csv">${ic('dl')}CSV</button></div><div class="tbl" id="a-res"></div>`)}`;
    $('#a-start').onclick = async () => {
      const on = !$('#a-on').checked;
      if (on && !S.ownKey) return keySheet('Автопілот працює зі своїм ключем — так він не ділить ліміт ні з ким.');
      const a = (await get('auto')) || {};
      if (on && !(a.queue || []).length && !(a.results || []).length) {
        const seeds = $('#seeds').value.split('\n').map(x => x.trim()).filter(Boolean);
        if (!seeds.length) { $('#seeds').focus(); return toast('Впиши хоча б одну тему — і тисни Старт.'); }
        await send('addSeeds', { seeds, region: (await get('region')) || '', lang: (await get('lang')) || '' }); $('#seeds').value = '';
      }
      await send('set', { data: { on } });
      if (on && WEB && 'Notification' in window && Notification.permission === 'default') Notification.requestPermission();
      toast(on ? 'Автопілот запущено ▶' : 'Автопілот зупинено');
    };
    $('#a-on').onchange = () => { if ($('#a-on').checked && !S.ownKey) { $('#a-on').checked = false; location.hash = 'settings'; return toast('Спершу встав ключ API.'); } send('set', { data: { on: $('#a-on').checked } }); if (WEB && $('#a-on').checked && 'Notification' in window && Notification.permission === 'default') Notification.requestPermission(); };
    $('#thr').onchange = () => send('set', { data: { threshold: Math.max(0, Math.min(100, +$('#thr').value || 60)) } });
    $('#res-q').onchange = () => send('set', { data: { reserve: Math.max(0, Math.min(9000, +$('#res-q').value || 0)) } });
    $('#add').onclick = async () => {
      const seeds = $('#seeds').value.split('\n').map(s => s.trim()).filter(Boolean);
      if (!seeds.length) return toast('Впиши хоча б одну тему.');
      $('#add').disabled = true;
      await send('addSeeds', { seeds, region: (await get('region')) || '', lang: (await get('lang')) || '' });
      await send('set', { data: { on: true } });
      $('#add').disabled = false; $('#seeds').value = ''; toast('Додано в автопілот ✔');
    };
    let sure = false;
    $('#clr').onclick = () => { if (!sure) { sure = true; $('#clr').lastChild.textContent = 'Точно очистити?'; setTimeout(() => { sure = false; const b = $('#clr'); if (b) b.lastChild.textContent = 'Очистити'; }, 3000); return; } send('clear'); };
    $('#f-t').oninput = $('#f-m').oninput = async () => drawAuto(await get('auto'));
    $('#csv').onclick = async () => { const a = (await get('auto')) || {}; csv('nishi-avtopilot.csv', ['Бал', 'Ніша', 'Країна', 'Мова', 'Медіана переглядів', 'Хіти малих %', 'Нові канали', 'Мільйонники %', 'Повний бал', 'Дата'],
      (a.results || []).map(r => [r.total, r.query, r.region, r.lang, Math.round(r.medViews), r1(r.smallShare), r.newChannels, r1(r.bigShare), r.fullScore ?? '', new Date(r.date).toLocaleString('uk-UA')])); };
    drawAuto(A);
  }
  function drawAuto(A) {
    if (page() !== 'auto') return;
    A = A || {};
    const res = A.results || [];
    $('#a-on').checked = !!A.on;
    const st = $('#a-start');
    if (st) { st.classList.toggle('stop', !!A.on); st.innerHTML = A.on ? '<span class="live"></span>Працює · Стоп' : ic('play') + 'Старт'; }
    $('#a-state').innerHTML = `<div class="kpis">${kpi('Стан', A.on ? '🟢 Працює' : '⚪ Вимкнено', '')}${kpi('У черзі', (A.queue || []).length, 'підніш')}${kpi('Перевірено', res.length, `сьогодні: ${A.day === CORE.ptDate() ? (A.scannedToday || 0) : 0}`)}${kpi('Зекономлено', A.skippedSimilar || 0, 'схожих пропущено')}</div>
      ${A.state ? `<div class="note info">${esc(A.state)}</div>` : ''}`;
    const ft = ($('#f-t').value || '').toLowerCase(), fm = +$('#f-m').value || 0;
    const rows = res.filter(r => r.total >= fm && (!ft || r.query.toLowerCase().includes(ft))).slice(0, 150);
    $('#a-res').innerHTML = !res.length ? '<p class="muted">Тут зʼявляться перевірені ніші, найкращі — зверху.</p>' : !rows.length ? '<p class="muted">Під фільтр нічого не підходить.</p>' :
      `<table><tr><th>Бал</th><th>Ніша</th><th>Медіана</th><th>Хіти малих</th><th>Нові канали</th><th>Мільйонники</th><th>Повний</th></tr>
      ${rows.map((r, i) => `<tr><td><b class="${cls(r.total)}">${r.total}</b></td><td>${esc(r.query)} <small class="muted">${esc([r.region, r.lang].filter(Boolean).join(' · '))}</small>${r.cloud ? ' <span class="tag">☁</span>' : ''}</td>
        <td>${fmt(r.medViews)}</td><td>${pct(r.smallShare)}</td><td>${r.newChannels}</td><td>${pct(r.bigShare)}</td>
        <td>${r.full ? `<button class="btn sm primary" data-o="${i}">${r.fullScore} · відкрити</button>` : `<button class="btn sm" data-f="${i}">Зробити</button>`}</td></tr>`).join('')}</table>`;
    $$('#a-res [data-o],#a-res [data-f]').forEach(b => b.onclick = async () => {
      const r = rows[+(b.dataset.o ?? b.dataset.f)];
      await chrome.storage.local.set({ region: r.region || '', lang: r.lang || '' });
      openNiche(r.query, r.region, r.lang, b.dataset.f != null);
    });
  }
  async function openNiche(query, region, lang, force) {
    const h = S.history.find(x => CORE.nkey(x.query, x.region, x.lang) === CORE.nkey(query, region, lang));
    if (h && !force) S.current = h;
    location.hash = 'analyze';
    await new Promise(r => setTimeout(r, 60));
    if (!h || force) { $('#q').value = query; runAnalysis(query, force); }
  }

  // ======================= ОБРАНЕ =======================
  function spark(sn) {
    if (!sn || sn.length < 2) return '<small class="muted">графік — після 2-ї перевірки</small>';
    const W = 140, H = 34, v = sn.map(s => s.total), mn = Math.min(...v, 0), mx = Math.max(...v, 100);
    const pts = v.map((x, i) => [(i / (v.length - 1)) * W, H - 2 - ((x - mn) / (mx - mn || 1)) * (H - 4)]);
    const d = pts.map((p, i) => (i ? 'L' : 'M') + p[0].toFixed(1) + ' ' + p[1].toFixed(1)).join(' ');
    return `<svg class="spark" viewBox="0 0 ${W} ${H}"><path class="area" d="${d} L${W} ${H} L0 ${H}Z"/><path class="ln" d="${d}"/></svg>`;
  }
  async function pageFavs() {
    const F = (await get('favs')) || [];
    $('#main').innerHTML = head('favs') + (!F.length ? `<div class="note info">Натисни «⭐ В обране» на результаті аналізу — ніша перевірятиметься сама раз на тиждень, тут буде видно, росте вона чи падає.${S.prefs ? '' : ''}</div>` :
      F.map(f => {
        const sn = f.snaps || [], last = sn[sn.length - 1], prev = sn[sn.length - 2], d = last && prev ? last.total - prev.total : null;
        return card('', `<div class="fav-h"><div class="ring sm" style="--p:${last ? last.total : 0}"><b>${last ? last.total : '—'}</b></div>
          <div><div class="nm" data-k="${esc(f.k)}">${esc(f.query)}</div><small class="muted">${esc([f.region, f.lang].filter(Boolean).join(' · ') || 'весь світ')} · перевірок: ${sn.length} · наступна ${new Date((f.last || 0) + 7 * 864e5).toLocaleDateString('uk-UA')}</small></div>
          <div class="sp2">${d != null ? `<span class="tag ${d > 0 ? 'good' : d < 0 ? 'bad' : ''}">${d > 0 ? '📈 +' : d < 0 ? '📉 ' : ''}${d}</span>` : ''}${spark(sn)}
          <button class="btn icon ghost rm" data-k="${esc(f.k)}" title="Прибрати">${ic('trash')}</button></div></div>
          <textarea class="inp nt" data-k="${esc(f.k)}" placeholder="Нотатка: ідеї, назва каналу, план..." style="margin-top:12px;min-height:56px">${esc(f.note || '')}</textarea>`);
      }).join(''));
    $$('.nm').forEach(el => el.onclick = () => { const f = F.find(x => x.k === el.dataset.k); chrome.storage.local.set({ region: f.region || '', lang: f.lang || '' }).then(() => openNiche(f.query, f.region, f.lang)); });
    $$('.rm').forEach(b => b.onclick = () => send('favRemove', { k: b.dataset.k }));
    $$('.nt').forEach(t => t.onchange = () => send('favNote', { k: t.dataset.k, note: t.value }).then(() => toast('Нотатку збережено')));
  }

  // ======================= ПОРІВНЯННЯ =======================
  function pageCompare() {
    const rows = [...S.history].sort((a, b) => b.total - a.total);
    $('#main').innerHTML = head('compare', `<div class="row-btns" style="margin:0"><button class="btn" id="csv">${ic('dl')}CSV</button><button class="btn ghost" id="clr">${ic('trash')}</button></div>`) +
      (!rows.length ? '<div class="note info">Тут зʼявляться всі повні аналізи — щоб порівняти, яка ніша краща.</div>' :
        card('', `<div class="tbl"><table><tr><th>Бал</th><th>Ніша</th><th>Тип</th><th>Попит</th><th>Нових відео</th><th>Хіти малих</th><th>Старі хіти</th><th>Дата</th></tr>
        ${rows.map((r, i) => `<tr class="clk" data-i="${i}"><td><b class="${r.verdict.key}">${r.total}</b></td><td>${esc(r.query)} <small class="muted">${esc([r.region, r.lang].filter(Boolean).join(' · '))}</small>${r.cloud ? ' <span class="tag">☁</span>' : ''}</td>
          <td>${r.type.label}</td><td>${fmt(r.metrics.demandBase)}</td><td>${upd(r.metrics.uploadsPerDay)}</td><td>${pct(r.metrics.smallWinShare)}</td>
          <td>${r.lists.remake.filter(x => x.freshSimilar <= 1).length}</td><td class="muted">${new Date(r.date).toLocaleDateString('uk-UA')}</td></tr>`).join('')}</table></div>`));
    $$('tr.clk').forEach(tr => tr.onclick = () => { S.current = rows[+tr.dataset.i]; S.tab = null; location.hash = 'analyze'; });
    $('#csv').onclick = () => csv('nishi-povnyi-analiz.csv', ['Бал', 'Вердикт', 'Тип', 'Ніша', 'Країна', 'Мова', 'Медіана свіжих', 'Нових відео', 'Хіти малих %', 'Нові канали', 'Мільйонники %', 'Старі хіти', 'Категорія', 'Дохід $/міс', 'Дата'],
      S.history.map(r => { const m = r.metrics; return [r.total, r.verdict.label, r.type.label, r.query, r.region, r.lang, Math.round(m.demandBase), upd(m.uploadsPerDay), r1(m.smallWinShare), m.newChannels, r1(m.bigShare), r.lists.remake.filter(x => x.freshSimilar <= 1).length, m.category, Math.round(m.income[0]) + '–' + Math.round(m.income[1]), new Date(r.date).toLocaleString('uk-UA')]; }));
    let sure = false;
    $('#clr').onclick = async () => { if (!sure) { sure = true; toast('Натисни ще раз, щоб очистити всю історію'); setTimeout(() => (sure = false), 3000); return; } S.history = []; await set('history', []); pageCompare(); };
  }

  // ======================= НАЛАШТУВАННЯ =======================
  async function pageSettings() {
    const T = (await get('tg')) || {}, cloudUrl = (await get('cloudUrl')) || '', P = S.prefs;
    const token = T.token || CONFIG.BOT_TOKEN, bot = T.bot || CONFIG.BOT_NAME;
    const tgState = !token ? 'Бот ще не доданий.' : T.chat ? `🟢 Підключено${T.chat.name ? ': ' + esc(T.chat.name) : ''}. До 20 повідомлень на добу.` :
      (T.linking && T.linking.until > Date.now()) ? '⏳ Чекаю, поки натиснеш «Start» у боті...' : `⚪ Не підключено${bot ? ' (бот @' + esc(bot) + ')' : ''}.`;
    $('#main').innerHTML = head('settings') + `
      ${card('👤 Профіль', `<div class="fav-h"><span class="avatar" style="width:44px;height:44px;font-size:18px">${esc((S.profile ? S.profile.email : '?')[0].toUpperCase())}</span>
        <div><b>${esc(S.profile ? S.profile.email : '')}</b><div class="muted small">у програмі з ${S.profile ? new Date(S.profile.since).toLocaleDateString('uk-UA') : ''}</div></div>
        <div class="sp2"><button class="btn ghost" id="logout">Вийти</button></div></div>`)}
      ${card('🔑 Ключ YouTube', `${S.ownKey ? `<div class="note info">✅ Твій власний ключ підключено — ліміт 10 000 одиниць на добу тільки твій.</div>` :
          `<div class="note warn">${trialLeft() ? `Пробний режим: залишилось ${trialLeft()} аналізи. ` : ''}Отримай свій ключ — безкоштовно, ~2 хвилини.</div>`}
        <div class="row-btns"><button class="btn ${S.ownKey ? '' : 'primary'}" id="key-wiz">${S.ownKey ? 'Змінити ключ' : 'Отримати свій ключ'}</button>${S.ownKey ? '<button class="btn ghost" id="key-del">Відʼєднати</button>' : ''}</div>
        <details class="how"><summary>Як безкоштовно збільшити ліміт</summary><p class="muted small">Форма Google «YouTube API Services — Audit and Quota Extension»: <b>support.google.com/youtube/contact/yt_api_form</b>. Опиши, що програма читає тільки публічну статистику.</p></details>`)}
      ${card('📨 Telegram', `<p class="muted small">Програма пише в Telegram тільки після того, як ти сам натиснеш «Start» у боті — це і є згода. Відписатися: /stop у боті.</p>
        <div class="row-btns" style="margin:0 0 10px">${T.chat ? `<button class="btn" id="tg-test">Надіслати тест</button><button class="btn ghost" id="tg-off">Відключити</button>` : `<button class="btn primary" id="tg-link"${token ? '' : ' disabled'}>📨 Підключити Telegram</button>`}
          ${bot ? `<a class="btn ghost" href="https://t.me/${esc(bot)}?start=cloud" target="_blank" rel="noopener">☁ Отримувати й від хмари</a>` : ''}</div>
        <div class="note" id="tg-state">${tgState}</div>
        <details class="how"${token ? '' : ' open'}><summary>Свій бот (1 раз, 1 хвилина)</summary><ol><li>У Telegram: <b>@BotFather</b> → <b>/newbot</b> → назва й імʼя (закінчується на bot).</li>
          <li>Скопіюй токен і встав нижче. Щоб іншим нічого не вставляти — впиши токен у файл <b>config.js</b>.</li></ol>
          <div class="toolbar"><input class="inp" id="tg-token" type="password" placeholder="${CONFIG.BOT_TOKEN ? 'Бот уже вбудований' : '123456:ABC...'}" value="${esc(T.token || '')}"><button class="btn" id="tg-save">Зберегти бота</button></div></details>`)}
      ${card('🧹 Зберігати лише корисне', `${sw('p-clean', P.clean, 'Автоочищення раз на добу')}
        <p class="muted small">Прибирає слабкі ніші й старі аналізи. Обране і все свіже за 3 дні не чіпає; перевірені ніші повторно не скануються.</p>
        <div class="fld"><span>Тримати ніші з балом від</span><input class="inp" id="p-min" type="number" min="0" max="90" value="${P.minKeep}"></div>
        <div class="fld"><span>Повні аналізи зберігати, днів</span><input class="inp" id="p-days" type="number" min="7" max="365" value="${P.keepDays}"></div>
        <button class="btn" id="prune">🧹 Почистити зараз</button>`)}
      ${card('☁ Хмара (працює з вимкненим ПК і телефоном)', `<p class="muted small">${WEB ? 'Програма і хмара лежать в одному репозиторії GitHub — посилання вже підставлене.' : 'Посилання на results.json з твого GitHub (інструкція — у ХМАРА.txt).'} Результати підтягуються самі кожні 30 хв.</p>
        <div class="toolbar"><input class="inp" id="cloud" value="${esc(cloudUrl)}" placeholder="https://raw.githubusercontent.com/arks-yt/nisha-radar/main/cloud/results.json"><button class="btn" id="cloud-save">Зберегти й підтягнути</button></div>`)}
      ${card('💾 Резервна копія', `<p class="muted small">Ніші, обране, нотатки й історія в одному файлі — щоб перенести між ПК і телефоном або не втратити. Ключ API і токен бота у файл не потрапляють.</p>
        <div class="row-btns"><button class="btn" id="bk">${ic('dl')}Зберегти копію</button><button class="btn" id="rs">Відновити з файлу</button><input type="file" id="rs-f" accept=".json" hidden></div>`)}
      ${WEB ? card('📲 Встановити програму', `<p class="muted small"><b>iPhone / iPad:</b> Safari → «Поділитися» → «На екран Додому». <b>Android:</b> Chrome → ⋮ → «Встановити програму». <b>ПК:</b> значок встановлення в адресному рядку.</p>
        <button class="btn primary" id="inst2">${ic('dl')}${IOS ? 'Як встановити на iPhone' : 'Встановити зараз'}</button>`) : ''}`;
    $('#key-wiz').onclick = () => keySheet();
    const kd = $('#key-del'); if (kd) kd.onclick = async () => { S.ownKey = ''; await set('key', ''); await send('set', { data: { on: false } }); toast('Ключ відʼєднано'); pageSettings(); };
    $('#logout').onclick = async () => { await set('profile', null); location.hash = ''; location.reload(); };
    const tgSave = $('#tg-save'); if (tgSave) tgSave.onclick = async () => { const r = await send('tgSetToken', { token: $('#tg-token').value }); toast(r.ok ? (r.bot ? `Бот @${r.bot} додано ✔` : 'Збережено ✔') : r.error); pageSettings(); };
    const link = $('#tg-link');
    if (link) link.onclick = async () => {
      const r = await send('tgLink'); if (!r.ok) return toast(r.error);
      window.open(r.url, '_blank');
      $('#tg-state').textContent = '⏳ У Telegram натисни «Start» — це і є згода на повідомлення.';
      const until = Date.now() + 10 * 60000;
      const t = setInterval(async () => {
        const p = await send('tgPoll');
        if (p.chat) { clearInterval(t); toast('Telegram підключено ✔'); if (page() === 'settings') pageSettings(); }
        else if (Date.now() > until || page() !== 'settings') clearInterval(t);
      }, 3000);
    };
    const tt = $('#tg-test'); if (tt) tt.onclick = async () => { const r = await send('tgTest'); toast(r.ok ? 'Тест надіслано ✔' : r.error); };
    const to = $('#tg-off'); if (to) to.onclick = async () => { await send('tgUnlink'); toast('Telegram відключено'); pageSettings(); };
    const saveP = async () => { S.prefs = { ...S.prefs, clean: $('#p-clean').checked, minKeep: Math.max(0, Math.min(90, +$('#p-min').value || 45)), keepDays: Math.max(7, Math.min(365, +$('#p-days').value || 60)) };
      await set('prefs', { ...((await get('prefs')) || {}), ...S.prefs }); };
    $('#p-clean').onchange = $('#p-min').onchange = $('#p-days').onchange = saveP;
    $('#prune').onclick = async () => { await saveP(); const r = await send('prune'); S.history = (await get('history')) || [];
      toast(r && r.ok ? `Почищено ✔ аналізів: ${r.removedFull}, ніш: ${r.removedAuto}, ~${r.freedKb} КБ` : 'Не вдалося почистити'); };
    $('#cloud-save').onclick = async () => { const url = $('#cloud').value.trim(); await set('cloudUrl', url); if (!url) return toast('Хмару відключено');
      const r = await send('pullCloud'); toast(r && r.ok ? `З хмари: ${r.added} ніш ✔` : 'Не вдалося: ' + ((r && r.error) || 'помилка')); };
    $('#bk').onclick = async () => {
      const all = await chrome.storage.local.get(null); delete all.key; if (all.tg) all.tg = { ...all.tg, token: '' };
      download(`nisha-radar-${new Date().toISOString().slice(0, 10)}.json`, JSON.stringify({ app: 'nisha-radar', v: 1, date: Date.now(), data: all }), 'application/json');
      toast('Копію збережено ✔');
    };
    $('#rs').onclick = () => $('#rs-f').click();
    $('#rs-f').onchange = async e => {
      const f = e.target.files[0]; if (!f) return;
      try {
        const j = JSON.parse(await f.text());
        if (j.app !== 'nisha-radar' || !j.data) throw new Error('Це не файл резервної копії «Ніша Радар».');
        const keep = await chrome.storage.local.get(['key', 'tg']); const data = { ...j.data };
        if (keep.tg) data.tg = { ...(data.tg || {}), token: keep.tg.token || '' };
        await chrome.storage.local.set(data); toast('Відновлено ✔'); setTimeout(() => location.reload(), 700);
      } catch (err) { toast(err.message || 'Не вдалося прочитати файл'); }
    };
    const i2 = $('#inst2'); if (i2) i2.onclick = () => { if (IOS) iosSheet(); else if (deferred) $('#install-btn').click(); else toast('Меню браузера ⋮ → «Встановити програму»'); };
  }

  // ======================= ІНСТРУКЦІЯ: СВІЙ КЛЮЧ =======================
  function keyWizard(el, { onDone, onSkip, reason } = {}) {
    el.innerHTML = `<span class="logo big" style="width:64px;height:64px;border-radius:18px;margin:4px auto 12px">${ic('logo')}</span>
      <h2 style="margin:0 0 6px">Свій ключ YouTube</h2>
      <p class="muted" style="margin:0 0 16px">${reason ? esc(reason) + ' ' : ''}Безкоштовно, ~2 хвилини, один раз. У тебе буде свій ліміт — 10 000 одиниць на добу, ні з ким не ділиш. Картка не потрібна.</p>
      <ol class="wiz">
        <li><div><b>Створи проєкт у Google Cloud</b><span>Увійди своєю Google-поштою. Назва проєкту будь-яка, напр. «nisha» → <b>Create / Створити</b>. Якщо попросить — прийми умови.</span></div>
          <a class="btn sm" href="https://console.cloud.google.com/projectcreate" target="_blank" rel="noopener">Відкрити ↗</a></li>
        <li><div><b>Увімкни YouTube Data API v3</b><span>Перевір, що вгорі вибрано твій новий проєкт → <b>Enable / Увімкнути</b>.</span></div>
          <a class="btn sm" href="https://console.cloud.google.com/apis/library/youtube.googleapis.com" target="_blank" rel="noopener">Відкрити ↗</a></li>
        <li><div><b>Створи ключ</b><span><b>+ Create credentials / Створити облікові дані</b> → <b>API key / Ключ API</b> → скопіюй ключ (починається з AIza).</span></div>
          <a class="btn sm" href="https://console.cloud.google.com/apis/credentials" target="_blank" rel="noopener">Відкрити ↗</a></li>
        <li><div><b>Встав ключ сюди</b><input class="inp" id="wk" placeholder="AIza..." autocomplete="off" spellcheck="false"><div class="wk-st muted small" id="wk-st"></div></div></li>
      </ol>
      <button class="btn primary big wide" id="wk-ok">Перевірити й зберегти</button>
      ${onSkip && trialLeft() ? `<button class="btn ghost wide" id="wk-skip" style="margin-top:8px">Спробувати без ключа · ${trialLeft()} аналізи</button>` : ''}
      ${onSkip && !trialLeft() ? `<button class="btn ghost wide" id="wk-skip" style="margin-top:8px">Пізніше</button>` : ''}`;
    const st = (t, bad) => { const e = $('#wk-st', el); e.textContent = t; e.className = 'wk-st small ' + (bad ? 'bad' : 'good'); };
    $('#wk-ok', el).onclick = async () => {
      const k = $('#wk', el).value.trim().replace(/\s/g, '');
      if (!/^AIza[\w-]{20,}$/.test(k)) return st('Це не схоже на ключ: він починається з AIza і має ~39 символів.', true);
      $('#wk-ok', el).disabled = true; st('Перевіряю...');
      try {
        await CORE.yt(k, 'videos', { part: 'id', id: 'dQw4w9WgXcQ' }, 1);
        S.ownKey = k; await set('key', k); st('✅ Ключ працює!'); toast('Свій ключ підключено ✔');
        setTimeout(() => onDone && onDone(), 500);
      } catch (e) {
        const m = e.message || '';
        st(/не ввімкнено/.test(m) ? 'Ключ є, але YouTube API не ввімкнено — зроби крок 2 (саме в цьому проєкті) і спробуй ще раз через хвилину.' :
          /неправильний/.test(m) ? 'Google каже, що ключ неправильний. Скопіюй його ще раз повністю.' : m, true);
      } finally { $('#wk-ok', el).disabled = false; }
    };
    const sk = $('#wk-skip', el); if (sk) sk.onclick = () => onSkip();
  }
  function keySheet(reason) {
    const sh = $('#sheet'); sh.hidden = false;
    sh.innerHTML = `<div class="sheet-in" id="ks" style="text-align:center;max-width:560px;margin:0 auto"></div>`;
    keyWizard($('#ks'), { reason, onDone: () => { sh.hidden = true; if (page() === 'settings') pageSettings(); } });
  }

  // ======================= ВХІД =======================
  const PRESETS = ['roblox', 'minecraft', 'gta 5', 'рибалка', 'рецепти', 'авто ремонт', 'ai інструменти', 'фітнес вдома'];
  function login(step) {
    $('.layout').hidden = true; $('#bottom').hidden = true; $('#avatar').hidden = true;
    const wrap = document.createElement('div'); wrap.className = 'login'; wrap.id = 'login';
    const old = $('#login'); if (old) old.remove();
    document.body.insertBefore(wrap, $('#toast'));
    if (!step || step === 1) {
      wrap.innerHTML = `<span class="logo big">${ic('logo')}</span><h1>Ніша Радар</h1><p>Знайди нішу, де новий канал реально може вирости.</p>
        <input class="inp" id="em" type="email" inputmode="email" autocomplete="email" placeholder="твоя@пошта.com">
        <button class="btn primary big" id="em-go">Увійти</button>
        <div class="fine">Пароль не потрібен. Пошта — це твій профіль у програмі.</div>`;
      const go = async () => {
        const em = $('#em').value.trim().toLowerCase();
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(em)) { $('#em').focus(); return toast('Перевір адресу пошти'); }
        S.profile = { email: em, since: Date.now() }; await set('profile', S.profile);
        login(S.ownKey ? 3 : 2);
      };
      $('#em-go').onclick = go; $('#em').onkeydown = e => { if (e.key === 'Enter') go(); };
      setTimeout(() => $('#em').focus(), 50);
      return;
    }
    if (step === 2) { keyWizard(wrap, { onDone: () => login(3), onSkip: () => (trialLeft() ? enter('analyze') : login(3)) }); return; }
    wrap.innerHTML = `<span class="logo big">${ic('logo')}</span><h1>Про що канал?</h1><p>Впиши теми або вибери — програма сама знайде й перевірить підніші.</p>
      <input class="inp" id="tp" placeholder="напр.: roblox war games">
      <div class="chips">${PRESETS.map(p => `<button class="chip" data-p="${p}">${p}</button>`).join('')}</div>
      <button class="btn primary big" id="st">${ic('play')}Старт</button>
      <button class="btn ghost wide" id="man" style="margin-top:8px">Аналізувати вручну, за запитом</button>
      <div class="fine">Автопілот можна зупинити будь-коли.</div>`;
    const picked = new Set();
    $$('.chip', wrap).forEach(c => c.onclick = () => { c.classList.toggle('on'); c.classList.contains('on') ? picked.add(c.dataset.p) : picked.delete(c.dataset.p); });
    const keyOk = async () => { if (S.ownKey) return true; login(2); return false; };
    $('#st').onclick = async () => {
      const seeds = [...picked, ...$('#tp').value.split(',').map(x => x.trim()).filter(Boolean)];
      if (!seeds.length) { $('#tp').focus(); return toast('Впиши тему або вибери зі списку'); }
      if (!(await keyOk())) return;
      $('#st').disabled = true;
      await send('addSeeds', { seeds, region: '', lang: '' }); await send('set', { data: { on: true } });
      if (WEB && 'Notification' in window && Notification.permission === 'default') Notification.requestPermission();
      enter('auto'); toast('Автопілот запущено ▶ Перші ніші зʼявляться за хвилину-дві');
    };
    $('#man').onclick = () => enter('analyze');
  }
  function enter(h) {
    const l = $('#login'); if (l) l.remove();
    $('.layout').hidden = false; $('#bottom').hidden = false;
    const av = $('#avatar'); av.hidden = false; av.textContent = S.profile.email[0].toUpperCase(); av.title = S.profile.email;
    if (location.hash.slice(1) === h) route(); else location.hash = h;
  }
  $('#avatar').onclick = () => { location.hash = 'settings'; };
  $('#inst2') && 0;

  // ---------- маршрутизація ----------
  const ROUTES = { analyze: pageAnalyze, auto: pageAuto, favs: pageFavs, compare: pageCompare, settings: pageSettings };
  async function route() { if (!S.profile) return; renderNav(); await (ROUTES[page()] || pageAnalyze)(); window.scrollTo(0, 0); }
  window.addEventListener('hashchange', route);
  chrome.storage.onChanged.addListener(ch => {
    if (ch.quota) showQuota();
    if (ch.history) S.history = ch.history.newValue || [];
    if (ch.auto && page() === 'auto') drawAuto(ch.auto.newValue);
    if (ch.favs && page() === 'favs') pageFavs();
    if (ch.tg && page() === 'settings' && !document.activeElement.matches('input')) { /* стан оновиться при наступному відкритті */ }
  });
  send('seen');
  showQuota();
  if (!S.profile) login(1);
  else { const av = $('#avatar'); av.hidden = false; av.textContent = S.profile.email[0].toUpperCase(); av.title = S.profile.email; route(); }
})();
