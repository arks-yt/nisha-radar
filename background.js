importScripts('analysis.js', 'core.js', 'tg.js', 'config.js');

chrome.action.onClicked.addListener(() => {
  chrome.tabs.create({ url: chrome.runtime.getURL('app.html') });
});

// ---------- Загальне ----------
const DEF = { on: false, queue: [], done: [], results: [], seeds: [], threshold: 60, reserve: 1500, state: '',
  scannedToday: 0, skippedSimilar: 0, day: '', newGood: 0, lastCloud: 0 };
const TGDEF = { token: '', bot: '', chat: null, linking: null, lastUpd: 0, sentDay: '', sent: 0, lastWeekly: '' };
const FULL_COST = 310, QUICK_COST = 105, MAX_QUEUE = 500, MAX_RESULTS = 800, MAX_DONE = 4000, WEEK = 7 * 864e5;

function ensureAlarm() {
  chrome.alarms.get('auto', a => { if (!a) chrome.alarms.create('auto', { periodInMinutes: 1 }); });
}
ensureAlarm();
chrome.runtime.onInstalled.addListener(ensureAlarm);
chrome.runtime.onStartup.addListener(ensureAlarm);
chrome.alarms.onAlarm.addListener(a => { if (a.name === 'auto') tick(); });

// Кожен ключ сховища змінюється по черзі, щоб нічого не перезаписалось.
const locks = {};
function mutateKey(key, def, fn) {
  const prev = locks[key] || Promise.resolve();
  const p = prev.then(async () => {
    const d = (await chrome.storage.local.get(key))[key];
    const A = Array.isArray(def) ? (d || []) : { ...def, ...(d || {}) };
    const r = await fn(A);
    await chrome.storage.local.set({ [key]: A });
    return r;
  });
  locks[key] = p.catch(() => {});
  return p;
}
const mutate = fn => mutateKey('auto', DEF, fn);
const mutateTg = fn => mutateKey('tg', TGDEF, fn);
const mutateFavs = fn => mutateKey('favs', [], fn);

const kyivNow = () => { const d = new Date(Date.now() + 2 * 3600000); return { day: d.getUTCDay(), hour: d.getUTCHours() }; };
const weekId = () => { const d = new Date(); const t = Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()); return Math.floor((t / 864e5 + 3) / 7); };

// ---------- Черга ----------
function enqueue(A, q, region, lang, depth, rank = 0, isSeed = false) {
  q = String(q).trim();
  if (!q || q.length > 100) return false;
  const k = CORE.nkey(q, region, lang);
  if (A.done.includes(k) || A.queue.some(x => x.k === k)) return false;
  const t = NA.toks(q);
  const same = x => x.region === region && x.lang === lang && NA.similar(t, x.t || NA.toks(x.q));
  if (!isSeed && (A.queue.some(same) || A.results.some(r => same({ ...r, q: r.query })))) { A.skippedSimilar++; return false; }
  if (A.queue.length >= MAX_QUEUE) return false;
  A.queue.push({ k, q, t, region, lang, depth, prio: isSeed ? -100 : NA.priority(rank, depth, q) });
  return true;
}

async function addSeeds(seeds, region, lang) {
  const sugs = {};
  for (const s of seeds) sugs[s] = await CORE.suggestions(s, lang);
  await mutate(A => {
    for (const s of seeds) {
      if (!A.seeds.some(x => x.q === s && x.region === region && x.lang === lang)) A.seeds.push({ q: s, region, lang });
      enqueue(A, s, region, lang, 0, 0, true);
      sugs[s].slice(0, 40).forEach((x, i) => enqueue(A, x, region, lang, 1, i));
    }
    A.state = `Додано тем: ${seeds.length}. У черзі: ${A.queue.length} (схожих пропущено: ${A.skippedSimilar}).`;
  });
}

// ---------- Сповіщення ----------
function setBadge(n) {
  chrome.action.setBadgeBackgroundColor({ color: '#00b89c' });
  chrome.action.setBadgeText({ text: n > 0 ? String(Math.min(n, 99)) : '' });
}
function winNotify(title, message) {
  try { chrome.notifications.create('nr-' + Date.now(), { type: 'basic', iconUrl: 'icons/i128.png', priority: 1, title, message }); } catch (e) {}
}
chrome.notifications && chrome.notifications.onClicked.addListener(() => chrome.tabs.create({ url: chrome.runtime.getURL('app.html') }));

async function tgToken() {
  const { tg } = await chrome.storage.local.get('tg');
  return (tg && tg.token) || CONFIG.BOT_TOKEN || '';
}
// Пише тільки тому, хто сам підключився (дав згоду), і не частіше 20 разів на добу.
async function tgSend(html) {
  const token = await tgToken();
  const { tg } = await chrome.storage.local.get('tg');
  if (!token || !tg || !tg.chat) return false;
  const ok = await mutateTg(T => {
    const d = CORE.ptDate();
    if (T.sentDay !== d) { T.sentDay = d; T.sent = 0; }
    if (T.sent >= 20) return false;
    T.sent++; return true;
  });
  if (!ok) return false;
  try { await TG.send(token, tg.chat.id, html); return true; }
  catch (e) { if (e.code === 403) await mutateTg(T => { T.chat = null; }); return false; } // користувач заблокував бота
}

async function notifyGood(res, full) {
  const { lastNotify = 0 } = await chrome.storage.local.get('lastNotify');
  if (Date.now() - lastNotify > 3600000) {
    winNotify(`Ніша Радар: нова хороша ніша (бал ${res.total})`, `«${res.query}» — медіана ${NA.fmt(res.medViews)} переглядів, хітів у малих каналів ${NA.pct(res.smallShare)}.`);
    chrome.storage.local.set({ lastNotify: Date.now() });
  }
  tgSend(TG.goodMsg(res, full));
}

// ---------- Telegram: згода, команди, тижневий звіт ----------
let tgBusy = false;
async function tgPoll() {
  if (tgBusy) return;
  const token = await tgToken();
  const { tg, cloudUrl, auto } = await chrome.storage.local.get(['tg', 'cloudUrl', 'auto']);
  const T0 = { ...TGDEF, ...(tg || {}) };
  if (!token || (!T0.chat && !(T0.linking && T0.linking.until > Date.now()))) return;
  tgBusy = true;
  try {
    const ups = await TG.updates(token);
    const acts = [];
    await mutateTg(T => {
      if (T.linking && T.linking.until < Date.now()) T.linking = null;
      for (const u of ups) {
        const p = TG.parse(u);
        if (!p || p.id <= T.lastUpd) continue;
        T.lastUpd = Math.max(T.lastUpd, p.id);
        if (T.linking && p.cmd === '/start' && p.arg === T.linking.code) {
          T.chat = { id: p.chat, name: p.name, since: Date.now() }; T.linking = null;
          acts.push([p.chat, `✅ <b>Ніша Радар підключено</b>${p.name ? ', ' + TG.esc(p.name) : ''}!\nСюди приходитимуть знайдені хороші ніші, зміни в обраних і тижневий звіт.\n\n${TG.HELP}`]);
          continue;
        }
        if (!T.chat || p.chat !== T.chat.id) continue; // чужі чати ігноруємо
        if (p.cmd === '/stop') { acts.push([p.chat, '🔕 Відписано. Повідомлень більше не буде. Підключитися знову — кнопкою в програмі.']); T.chat = null; }
        else if (p.cmd === '/top' && !cloudUrl) acts.push([p.chat, TG.topMsg((auto && auto.results) || [])]);
        else if (p.cmd === '/help' || (p.cmd === '/start' && !p.arg)) acts.push([p.chat, TG.HELP]);
      }
    });
    for (const [chat, text] of acts) { try { await TG.send(token, chat, text); } catch (e) {} }
  } catch (e) { /* 409 тощо — спробуємо наступного разу */ }
  finally { tgBusy = false; }
}

async function tgWeekly() {
  const { tg, cloudUrl, auto, favs } = await chrome.storage.local.get(['tg', 'cloudUrl', 'auto', 'favs']);
  if (!tg || !tg.chat || cloudUrl) return; // якщо є хмара — звіт шле вона
  const k = kyivNow();
  if (k.day !== 1 || k.hour < 10 || tg.lastWeekly === String(weekId())) return;
  await mutateTg(T => { T.lastWeekly = String(weekId()); });
  await tgSend(TG.weeklyMsg((auto && auto.results) || [], favs || []));
}

// ---------- Обране: автоперевірка раз на тиждень ----------
async function watchFavs(key) {
  const { favs = [] } = await chrome.storage.local.get('favs');
  const due = favs.filter(f => !f.last || Date.now() - f.last > WEEK).sort((a, b) => (a.last || 0) - (b.last || 0))[0];
  if (!due) return false;
  let r;
  try { r = await CORE.quickScan(key, due.query, due.region, due.lang); }
  catch (e) { await mutateFavs(F => { const f = F.find(x => x.k === due.k); if (f) f.last = Date.now() - WEEK + 6 * 3600000; }); return true; }
  let delta = null;
  await mutateFavs(F => {
    const f = F.find(x => x.k === due.k);
    if (!f) return;
    f.snaps = f.snaps || [];
    const prev = f.snaps[f.snaps.length - 1];
    f.snaps.push({ d: Date.now(), total: r.total, medViews: Math.round(r.medViews), smallShare: r.smallShare, count: r.count });
    f.snaps = f.snaps.slice(-26);
    f.last = Date.now();
    if (prev) delta = r.total - prev.total;
  });
  if (delta != null && Math.abs(delta) >= 10) {
    const up = delta > 0;
    winNotify(`${up ? '📈' : '📉'} Обрана ніша ${up ? 'росте' : 'падає'}`, `«${due.query}»: бал ${r.total} (${up ? '+' : ''}${delta} за тиждень)`);
    tgSend(`${up ? '📈' : '📉'} <b>Обрана ніша ${up ? 'росте' : 'падає'}</b>\n«${TG.esc(due.query)}»: бал ${r.total} (${up ? '+' : ''}${delta} за тиждень)`);
  }
  return true;
}

// ---------- Зберігати лише корисне ----------
const PREFS = { clean: true, minKeep: 45, keepDays: 60, view: 'short', lastPrune: 0 };
async function prune(force) {
  const d = await chrome.storage.local.get(['prefs', 'favs', 'history', 'auto']);
  const P = { ...PREFS, ...(d.prefs || {}) };
  if (!force && (!P.clean || Date.now() - P.lastPrune < 864e5)) return null;
  const size = o => JSON.stringify(o || '').length;
  const before = size(d.history) + size(d.auto);
  const fav = new Set((d.favs || []).map(f => f.k));
  const now = Date.now(), keepMs = P.keepDays * 864e5;
  const H = (d.history || []).filter(h => {
    const k = CORE.nkey(h.query, h.region, h.lang);
    if (fav.has(k) || now - h.date < 3 * 864e5) return true;     // обране і свіже — завжди
    if (h.total < P.minKeep) return false;                        // слабкі ніші — геть
    return now - h.date < keepMs;                                  // старі — геть
  }).map(h => {                                                    // прибрати важкі поля старих версій
    const L = h.lists || {};
    for (const k of Object.keys(L)) L[k] = (L[k] || []).slice(0, 10).map(v => { const { thumb, ...r } = v; return k === 'competitors' ? v : r; });
    if (h.questions) h.questions = h.questions.slice(0, 10);
    if (h.ideas) h.ideas = h.ideas.slice(0, 10);
    if (!h.brief && h.verdict && self.NA) h.brief = NA.brief(h);
    return h;
  });
  let removedAuto = 0;
  await mutate(A => {
    const n = A.results.length;
    A.results = A.results.filter(r => r.total >= Math.min(P.minKeep, A.threshold) || r.full || fav.has(r.k) || now - r.date < 864e5);
    removedAuto = n - A.results.length;          // ключі лишаються в done — повторно не перевірятимуться
  });
  await chrome.storage.local.set({ history: H, prefs: { ...P, lastPrune: now } });
  const after = size(H) + size((await chrome.storage.local.get('auto')).auto);
  return { ok: true, removedFull: (d.history || []).length - H.length, removedAuto, freedKb: Math.max(0, Math.round((before - after) / 1024)) };
}

// ---------- Головний цикл ----------
let busy = false;
async function tick() {
  if (busy) return;
  busy = true;
  try {
    await tgPoll();
    await tgWeekly();
    await maybePullCloud();
    await prune(false);
    const { key: k0, auto } = await chrome.storage.local.get(['key', 'auto']);
    const key = k0 || ''; // автопілот — тільки зі своїм ключем користувача
    if (!key) return;
    const A0 = { ...DEF, ...(auto || {}) };
    const left = await CORE.quotaLeft();
    if (left < A0.reserve + QUICK_COST) {
      if (A0.on) await mutate(A => { A.state = `Ліміт на сьогодні використано (лишаю ${A.reserve} тобі). Продовжу після оновлення ліміту (~10:00 за Києвом).`; });
      return;
    }
    // Обрані ніші перевіряються навіть із вимкненим автопілотом
    if (await watchFavs(key)) return;
    if (!A0.on) return;

    const item = await mutate(A => {
      if (A.day !== CORE.ptDate()) { A.day = CORE.ptDate(); A.scannedToday = 0; }
      if (!A.queue.length) return null;
      let bi = 0;
      for (let i = 1; i < A.queue.length; i++) if ((A.queue[i].prio ?? 0) < (A.queue[bi].prio ?? 0)) bi = i;
      return A.queue.splice(bi, 1)[0];
    });
    if (!item) {
      const grew = await refillFromBest();
      if (!grew) await mutate(A => { A.state = 'Черга порожня. Додай нові теми.'; });
      return;
    }
    await mutate(A => { A.state = `Перевіряю: «${item.q}»...`; });
    let res;
    try {
      res = await CORE.quickScan(key, item.q, item.region, item.lang);
    } catch (e) {
      await mutate(A => {
        if (e.reason === 'quotaExceeded' || /зʼєднання/.test(e.message)) A.queue.push(item);
        else A.done.push(item.k);
        A.state = e.message;
        if (/Ключ|не ввімкнено|заборонено|обмеження/.test(e.message)) A.on = false;
      });
      return;
    }
    res.k = item.k; res.depth = item.depth;

    let sugs = [];
    if (res.total >= A0.threshold - 10 && item.depth < 3) sugs = await CORE.suggestions(item.q, item.lang);
    let full = null;
    if (res.total >= A0.threshold && (await CORE.quotaLeft()) >= A0.reserve + FULL_COST) {
      try {
        full = await CORE.fullAnalysis(key, item.q, item.region, item.lang);
        full.auto = true;
        const { history = [] } = await chrome.storage.local.get('history');
        const h = history.filter(x => CORE.nkey(x.query, x.region, x.lang) !== item.k);
        h.unshift(full);
        await chrome.storage.local.set({ history: h.slice(0, 100) });
        res.full = true; res.fullScore = full.total;
      } catch (e) { /* повний аналіз можна зробити вручну */ }
    }
    const good = res.total >= A0.threshold;
    const badge = await mutate(A => {
      A.done.push(item.k);
      if (A.done.length > MAX_DONE) A.done = A.done.slice(-MAX_DONE);
      A.results = A.results.filter(r => r.k !== item.k);
      A.results.push(res);
      A.results.sort((a, b) => b.total - a.total);
      A.results = A.results.slice(0, MAX_RESULTS);
      A.scannedToday++;
      sugs.slice(0, 25).forEach((s, i) => enqueue(A, s, item.region, item.lang, item.depth + 1, i));
      if (good) A.newGood++;
      A.state = `Перевірено «${item.q}» — бал ${res.total}${res.full ? ' (+ повний аналіз)' : ''}. У черзі: ${A.queue.length}.`;
      return A.newGood;
    });
    if (good) { setBadge(badge); await notifyGood(res, full); }
  } finally {
    busy = false;
  }
}

async function refillFromBest() {
  const { auto } = await chrome.storage.local.get('auto');
  const best = ((auto && auto.results) || []).filter(r => !r.expanded && r.total >= 40).slice(0, 3);
  if (!best.length) return false;
  const found = {};
  for (const b of best) found[b.k] = await CORE.suggestions(b.query, b.lang);
  await mutate(A => {
    for (const b of best) {
      const r = A.results.find(x => x.k === b.k);
      if (r) r.expanded = true;
      found[b.k].forEach((s, i) => enqueue(A, s, b.region, b.lang, (b.depth || 0) + 1, i));
    }
    A.state = `Знайшов нові підніші. У черзі: ${A.queue.length}.`;
  });
  return true;
}

// ---------- Хмара (GitHub) ----------
async function pullCloud() {
  const { cloudUrl } = await chrome.storage.local.get('cloudUrl');
  if (!cloudUrl) return { ok: false, error: 'Посилання на хмару не вказане.' };
  let data;
  try {
    const r = await fetch(cloudUrl + (cloudUrl.includes('?') ? '&' : '?') + 't=' + Date.now(), { cache: 'no-store' });
    if (!r.ok) return { ok: false, error: `GitHub відповів ${r.status}. Перевір посилання і що репозиторій публічний.` };
    data = await r.json();
  } catch (e) { return { ok: false, error: 'Не вдалося прочитати results.json.' }; }
  const quick = Array.isArray(data.results) ? data.results : [];
  const full = Array.isArray(data.full) ? data.full : [];
  let added = 0, good = 0;
  const thr = await mutate(A => {
    for (const r of quick) {
      if (!r || !r.query) continue;
      r.k = r.k || CORE.nkey(r.query, r.region, r.lang);
      const old = A.results.find(x => x.k === r.k);
      if (old && old.date >= r.date) continue;
      A.results = A.results.filter(x => x.k !== r.k);
      A.results.push({ ...r, cloud: true });
      if (!A.done.includes(r.k)) A.done.push(r.k);
      A.queue = A.queue.filter(x => x.k !== r.k);
      added++;
      if (!old && r.total >= A.threshold) good++;
    }
    A.results.sort((a, b) => b.total - a.total);
    A.results = A.results.slice(0, MAX_RESULTS);
    A.newGood += good;
    A.lastCloud = Date.now();
    return A.newGood;
  });
  if (full.length) {
    const { history = [] } = await chrome.storage.local.get('history');
    for (const f of full) {
      const k = CORE.nkey(f.query, f.region, f.lang);
      const i = history.findIndex(x => CORE.nkey(x.query, x.region, x.lang) === k);
      if (i >= 0 && history[i].date >= f.date) continue;
      if (i >= 0) history.splice(i, 1);
      history.unshift({ ...f, cloud: true });
    }
    history.sort((a, b) => b.date - a.date);
    await chrome.storage.local.set({ history: history.slice(0, 100) });
  }
  if (good) setBadge(thr);
  return { ok: true, added };
}
async function maybePullCloud() {
  const { cloudUrl, auto } = await chrome.storage.local.get(['cloudUrl', 'auto']);
  if (cloudUrl && Date.now() - ((auto && auto.lastCloud) || 0) > 30 * 60000) await pullCloud();
}

// ---------- Команди від сторінки ----------
const handlers = {
  async addSeeds(m) { await addSeeds(m.seeds, m.region, m.lang); tick(); return { ok: true }; },
  async set(m) { await mutate(A => { Object.assign(A, m.data); if (m.data.on === false) A.state = 'Автопілот вимкнено.'; }); if (m.data.on) tick(); return { ok: true }; },
  async clear() { await mutate(A => { A.queue = []; A.done = []; A.results = []; A.seeds = []; A.skippedSimilar = 0; A.state = 'Очищено.'; }); return { ok: true }; },
  async seen() { await mutate(A => { A.newGood = 0; }); setBadge(0); return { ok: true }; },
  pullCloud,
  prune: () => prune(true),
  async favAdd(m) {
    await mutateFavs(F => {
      if (F.some(f => f.k === m.fav.k)) return;
      F.unshift({ ...m.fav, added: Date.now(), last: Date.now(), note: '', snaps: m.fav.snap ? [m.fav.snap] : [] });
    });
    return { ok: true };
  },
  async favRemove(m) { await mutateFavs(F => { const i = F.findIndex(f => f.k === m.k); if (i >= 0) F.splice(i, 1); }); return { ok: true }; },
  async favNote(m) { await mutateFavs(F => { const f = F.find(x => x.k === m.k); if (f) f.note = String(m.note || '').slice(0, 1000); }); return { ok: true }; },
  async tgSetToken(m) {
    const token = String(m.token || '').trim();
    if (!token) { await mutateTg(T => { T.token = ''; }); return { ok: true }; }
    try { const b = await TG.me(token); await mutateTg(T => { T.token = token; T.bot = b.username; }); return { ok: true, bot: b.username }; }
    catch (e) { return { ok: false, error: 'Токен бота не підходить: ' + e.message }; }
  },
  async tgLink() {
    const token = await tgToken();
    if (!token) return { ok: false, error: 'Спершу додай бота (токен) у налаштуваннях.' };
    let bot = (await chrome.storage.local.get('tg')).tg?.bot || CONFIG.BOT_NAME;
    try { if (!bot) bot = (await TG.me(token)).username; } catch (e) { return { ok: false, error: 'Бот недоступний: ' + e.message }; }
    const code = 'pc' + Math.random().toString(36).slice(2, 10);
    await mutateTg(T => { T.bot = bot; T.linking = { code, until: Date.now() + 10 * 60000 }; });
    return { ok: true, url: `https://t.me/${bot}?start=${code}` };
  },
  async tgPoll() { await tgPoll(); const { tg } = await chrome.storage.local.get('tg'); return { ok: true, chat: tg && tg.chat }; },
  async tgUnlink() {
    const token = await tgToken();
    const { tg } = await chrome.storage.local.get('tg');
    if (token && tg && tg.chat) { try { await TG.send(token, tg.chat.id, '🔕 Програму відключено від Telegram. Повідомлень більше не буде.'); } catch (e) {} }
    await mutateTg(T => { T.chat = null; T.linking = null; });
    return { ok: true };
  },
  async tgTest() {
    const { auto } = await chrome.storage.local.get('auto');
    const ok = await tgSend(TG.topMsg(((auto && auto.results) || []).slice(0, 5), '🔔 <b>Тест «Ніша Радар»</b> — ось твій поточний топ:'));
    return ok ? { ok: true } : { ok: false, error: 'Не вдалося надіслати. Перевір підключення.' };
  }
};
chrome.runtime.onMessage.addListener((msg, sender, reply) => {
  const h = handlers[msg.cmd];
  if (!h) { reply({ ok: false }); return false; }
  Promise.resolve(h(msg)).then(reply).catch(e => reply({ ok: false, error: e.message }));
  return true;
});
