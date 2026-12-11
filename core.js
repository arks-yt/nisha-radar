// Спільний код для сторінки програми і фонового автопілота.
const CORE = (() => {
  const API = 'https://www.googleapis.com/youtube/v3/';
  const DAILY = 10000;
  const ptDate = () => new Date().toLocaleDateString('en-CA', { timeZone: 'America/Los_Angeles' });

  async function getQuota() {
    const { quota } = await chrome.storage.local.get('quota');
    return quota && quota.date === ptDate() ? quota : { date: ptDate(), used: 0 };
  }
  let qLock = Promise.resolve();
  function addQuota(n) {
    const p = qLock.then(async () => {
      const q = await getQuota();
      q.used += n;
      await chrome.storage.local.set({ quota: q });
      return q;
    });
    qLock = p.catch(() => {});
    return p;
  }
  async function quotaLeft() { return DAILY - (await getQuota()).used; }
  async function markQuotaExhausted() {
    await chrome.storage.local.set({ quota: { date: ptDate(), used: DAILY } });
  }

  function apiError(reason, msg) {
    const map = {
      quotaExceeded: 'Ліміт YouTube API на сьогодні вичерпано. Він оновиться приблизно о 10:00 за Києвом.',
      keyInvalid: 'Ключ API неправильний. Перевір його в ⚙ Налаштування.',
      badRequest: 'Ключ API неправильний або запит некоректний.',
      accessNotConfigured: 'У Google Cloud не ввімкнено YouTube Data API v3 для цього ключа.',
      forbidden: 'Доступ заборонено — перевір обмеження ключа в Google Cloud.',
      ipRefererBlocked: 'Ключ має обмеження, що блокують розширення. Зніми обмеження ключа в Google Cloud.'
    };
    const e = new Error(map[reason] || ('Помилка YouTube API: ' + (msg || reason || 'невідома')));
    e.reason = reason;
    return e;
  }

  async function yt(key, endpoint, params, cost) {
    const u = new URL(API + endpoint);
    for (const [k, v] of Object.entries({ ...params, key })) if (v !== '' && v != null) u.searchParams.set(k, v);
    let r;
    try { r = await fetch(u); } catch (e) { throw new Error('Немає зʼєднання з YouTube.'); }
    const j = await r.json().catch(() => ({}));
    await addQuota(cost);
    if (!r.ok) {
      const e = j.error || {};
      const reason = (e.errors && e.errors[0] && e.errors[0].reason) || e.status;
      if (reason === 'quotaExceeded') await markQuotaExhausted();
      throw apiError(reason, e.message);
    }
    return j;
  }

  const chunks = (a, n) => { const o = []; for (let i = 0; i < a.length; i += n) o.push(a.slice(i, i + n)); return o; };
  const idsOf = x => (x.items || []).map(i => i.id && i.id.videoId).filter(Boolean);

  async function details(key, ids, onStatus) {
    onStatus && onStatus(`Збираю статистику ${ids.length} відео...`);
    const videoItems = [];
    for (const c of chunks(ids, 50)) {
      const r = await yt(key, 'videos', { part: 'snippet,statistics,contentDetails', id: c.join(','), maxResults: 50 }, 1);
      videoItems.push(...(r.items || []));
    }
    const chIds = [...new Set(videoItems.map(v => v.snippet.channelId))];
    onStatus && onStatus(`Перевіряю ${chIds.length} каналів...`);
    const channelItems = [];
    for (const c of chunks(chIds, 50)) {
      const r = await yt(key, 'channels', { part: 'snippet,statistics', id: c.join(','), maxResults: 50 }, 1);
      channelItems.push(...(r.items || []));
    }
    return { videoItems, channelItems };
  }

  // Повний аналіз ≈ 305 одиниць
  async function fullAnalysis(key, query, region, lang, onStatus) {
    onStatus && onStatus('Шукаю відео в ніші (релевантні, найпопулярніші, найновіші)...');
    const base = { part: 'snippet', type: 'video', q: query, maxResults: 50, regionCode: region, relevanceLanguage: lang };
    const [rel, top, fresh] = await Promise.all(['relevance', 'viewCount', 'date'].map(order => yt(key, 'search', { ...base, order }, 100)));
    const idsRel = idsOf(rel), idsTop = idsOf(top), idsFresh = idsOf(fresh);
    const all = [...new Set([...idsRel, ...idsTop, ...idsFresh])];
    if (!all.length) throw new Error('Нічого не знайдено. Спробуй інший запит, мову або країну.');
    const d = await details(key, all, onStatus);
    onStatus && onStatus('Читаю коментарі під свіжими хітами...');
    const commentItems = await topComments(key, d.videoItems);
    const res = NA.analyzeData({ query, idsRel, idsTop, idsFresh, ...d, commentItems });
    res.region = region; res.lang = lang; res.date = Date.now();
    return res;
  }

  // Коментарі під 3 найсвіжішими хітами (≈3 одиниці)
  async function topComments(key, videoItems) {
    const now = Date.now();
    const cand = videoItems.filter(v => (v.statistics || {}).commentCount > 0)
      .map(v => ({ id: v.id, age: Math.max(1, (now - Date.parse(v.snippet.publishedAt)) / 864e5), views: +(v.statistics.viewCount || 0) }))
      .filter(v => v.age <= 365).sort((a, b) => b.views / b.age - a.views / a.age).slice(0, 3);
    const out = [];
    for (const c of cand) {
      try {
        const r = await yt(key, 'commentThreads', { part: 'snippet', videoId: c.id, maxResults: 50, order: 'relevance', textFormat: 'plainText' }, 1);
        out.push(...(r.items || []));
      } catch (e) { if (e.reason === 'quotaExceeded') throw e; /* коментарі вимкнені — пропускаємо */ }
    }
    return out;
  }

  // Переклад назви ніші (MyMemory — безкоштовно)
  async function translate(text, from, to) {
    if (from === to) return text;
    try {
      const j = await (await fetch(`https://api.mymemory.translated.net/get?q=${encodeURIComponent(text)}&langpair=${from}|${to}`)).json();
      const t = j && j.responseData && j.responseData.translatedText;
      return t && !/MYMEMORY WARNING|QUERY LENGTH/i.test(t) ? t.toLowerCase() : text;
    } catch (e) { return text; }
  }
  const LANGS = { en: { name: 'Англійська', region: 'US' }, uk: { name: 'Українська', region: 'UA' }, pl: { name: 'Польська', region: 'PL' },
    de: { name: 'Німецька', region: 'DE' }, es: { name: 'Іспанська', region: 'ES' }, pt: { name: 'Португальська', region: 'BR' } };
  // Та сама ніша в 6 мовах: де попит є, а конкуренції мало
  async function langGap(key, query, baseLang, onStatus) {
    const from = baseLang && LANGS[baseLang] ? baseLang : (/[\u0400-\u04FF]/.test(query) ? 'uk' : 'en');
    const rows = [];
    for (const [lang, info] of Object.entries(LANGS)) {
      onStatus && onStatus(`${info.name}: перекладаю і перевіряю...`);
      const q = await translate(query, from, lang);
      try {
        const r = await quickScan(key, q, info.region, lang);
        rows.push({ lang, name: info.name, q, total: r.total, medViews: r.medViews, count: r.count, smallShare: r.smallShare, newChannels: r.newChannels });
      } catch (e) { if (e.reason === 'quotaExceeded') throw e; rows.push({ lang, name: info.name, q, error: e.message }); }
    }
    const best = Math.max(1, ...rows.filter(r => !r.error).map(r => r.medViews || 0));
    for (const r of rows) {
      if (r.error) continue;
      // Можливість: глядачі є (медіана ≥ 3 тис.), а відео за рік мало або хіти беруть малі канали
      r.gap = r.medViews >= 3000 && (r.count < 40 || r.smallShare >= 0.3);
      r.demandRel = r.medViews / best;
    }
    return { from, rows, date: Date.now() };
  }

  // Швидкий скан ≈ 102 одиниці: найпопулярніші відео за останній рік
  async function quickScan(key, query, region, lang) {
    const after = new Date(Date.now() - 365 * 86400000).toISOString();
    const s = await yt(key, 'search', { part: 'snippet', type: 'video', q: query, maxResults: 50, order: 'viewCount',
      publishedAfter: after, regionCode: region, relevanceLanguage: lang }, 100);
    const ids = idsOf(s);
    const d = ids.length ? await details(key, ids) : { videoItems: [], channelItems: [] };
    const res = NA.quickAnalyze({ query, ids, ...d });
    res.region = region; res.lang = lang; res.date = Date.now();
    return res;
  }

  // Підказки YouTube — безкоштовно, без ліміту
  function jsonp(url) {
    return new Promise((res, rej) => {
      const cb = '__nrcb' + Math.random().toString(36).slice(2);
      const sc = document.createElement('script');
      const t = setTimeout(() => { done(); rej(new Error('timeout')); }, 8000);
      function done() { clearTimeout(t); delete window[cb]; sc.remove(); }
      window[cb] = d => { done(); res(d); };
      sc.onerror = () => { done(); rej(new Error('jsonp')); };
      sc.src = url + '&callback=' + cb;
      document.head.appendChild(sc);
    });
  }
  async function sugOne(qq, hl) {
    if (self.__WEB__) { // телефон / веб-версія
      const d = await jsonp(`https://suggestqueries.google.com/complete/search?client=youtube&ds=yt&hl=${hl}&q=${encodeURIComponent(qq)}`);
      return (d[1] || []).map(x => Array.isArray(x) ? x[0] : x);
    }
    const j = await (await fetch(`https://suggestqueries.google.com/complete/search?client=firefox&ds=yt&ie=utf-8&oe=utf-8&hl=${hl}&q=${encodeURIComponent(qq)}`)).json();
    return j[1] || [];
  }
  async function suggestions(q, hl) {
    const cyr = /[\u0400-\u04FF]/.test(q);
    hl = hl || (cyr ? 'uk' : 'en');
    const letters = cyr ? ['а', 'в', 'д', 'к', 'н', 'п', 'с', 'т'] : ['a', 'b', 'c', 'f', 'h', 'm', 's', 't'];
    const out = new Set();
    await Promise.all([q, ...letters.map(l => q + ' ' + l)].map(async qq => {
      try { (await sugOne(qq, hl)).forEach(s => out.add(String(s).trim())); } catch (e) { /* пропускаємо */ }
    }));
    out.delete(q); out.delete(q.toLowerCase());
    return [...out];
  }

  const nkey = (q, region, lang) => `${q.trim().toLowerCase()}|${region || ''}|${lang || ''}`;

  return { DAILY, ptDate, getQuota, quotaLeft, yt, fullAnalysis, quickScan, suggestions, nkey, langGap, LANGS };
})();
