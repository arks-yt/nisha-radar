// Хмарний автопілот «Ніша Радар» — запускається GitHub Actions щогодини.
const fs = require('fs');
const crypto = require('crypto');
const path = require('path');
const NA = require('./analysis.js');
global.NA = NA;
const TG = require('./tg.js');

const DIR = __dirname;
const KEY = process.env.YT_API_KEY;
const BUDGET = +process.env.DAILY_BUDGET || 4000;   // скільки ліміту на добу бере хмара
const RUN_MAX = +process.env.RUN_MAX || 700;        // скільки за один запуск (щоб розтягнути на добу)
const THR = +process.env.THRESHOLD || 60;
const TG_TOKEN = process.env.TG_TOKEN || '';
const API = 'https://www.googleapis.com/youtube/v3/';
const QUICK = 105, FULL = 310;

const ptDate = () => new Date().toLocaleDateString('en-CA', { timeZone: 'America/Los_Angeles' });
const nkey = (q, r, l) => `${q.trim().toLowerCase()}|${r || ''}|${l || ''}`;
const readJSON = (f, d) => { try { return JSON.parse(fs.readFileSync(path.join(DIR, f), 'utf8')); } catch (e) { return d; } };

const S = Object.assign({ day: '', used: 0, queue: [], done: [], results: [], full: [], seeds: [], skipped: 0, tg: { lastUpd: 0, subs: [], lastWeekly: '', sentDay: '', sent: 0 } }, readJSON('state.json', {}));
// Дані Telegram-підписників шифруються ключем від токена бота — репозиторій публічний.
const tgKey = () => crypto.createHash('sha256').update('nisha-radar:' + (process.env.TG_TOKEN || '')).digest();
if (S.tgEnc) {
  try {
    const [iv, tag, data] = S.tgEnc.split('.').map(x => Buffer.from(x, 'base64'));
    const d = crypto.createDecipheriv('aes-256-gcm', tgKey(), iv); d.setAuthTag(tag);
    S.tg = JSON.parse(Buffer.concat([d.update(data), d.final()]).toString('utf8'));
  } catch (e) { console.log('Telegram-дані не розшифрувались (змінився токен?) — підписки почнуться заново.'); }
  delete S.tgEnc;
}
if (S.day !== ptDate()) { S.day = ptDate(); S.used = 0; }
let runUsed = 0;

class QuotaError extends Error {}
async function yt(endpoint, params, cost) {
  const u = new URL(API + endpoint);
  for (const [k, v] of Object.entries({ ...params, key: KEY })) if (v !== '' && v != null) u.searchParams.set(k, v);
  const r = await fetch(u);
  const j = await r.json().catch(() => ({}));
  S.used += cost; runUsed += cost;
  if (!r.ok) {
    const e = j.error || {};
    const reason = (e.errors && e.errors[0] && e.errors[0].reason) || e.status;
    if (reason === 'quotaExceeded') { S.used = BUDGET; throw new QuotaError('quota'); }
    throw new Error(`${reason}: ${e.message}`);
  }
  return j;
}
const chunks = (a, n) => { const o = []; for (let i = 0; i < a.length; i += n) o.push(a.slice(i, i + n)); return o; };
const idsOf = x => (x.items || []).map(i => i.id && i.id.videoId).filter(Boolean);

async function details(ids) {
  const videoItems = [], channelItems = [];
  for (const c of chunks(ids, 50)) videoItems.push(...((await yt('videos', { part: 'snippet,statistics,contentDetails', id: c.join(','), maxResults: 50 }, 1)).items || []));
  const ch = [...new Set(videoItems.map(v => v.snippet.channelId))];
  for (const c of chunks(ch, 50)) channelItems.push(...((await yt('channels', { part: 'snippet,statistics', id: c.join(','), maxResults: 50 }, 1)).items || []));
  return { videoItems, channelItems };
}
async function quickScan(q, region, lang) {
  const after = new Date(Date.now() - 365 * 86400000).toISOString();
  const s = await yt('search', { part: 'snippet', type: 'video', q, maxResults: 50, order: 'viewCount', publishedAfter: after, regionCode: region, relevanceLanguage: lang }, 100);
  const ids = idsOf(s);
  const d = ids.length ? await details(ids) : { videoItems: [], channelItems: [] };
  return Object.assign(NA.quickAnalyze({ query: q, ids, ...d }), { region, lang, date: Date.now() });
}
async function fullAnalysis(q, region, lang) {
  const base = { part: 'snippet', type: 'video', q, maxResults: 50, regionCode: region, relevanceLanguage: lang };
  const r = [];
  for (const order of ['relevance', 'viewCount', 'date']) r.push(await yt('search', { ...base, order }, 100));
  const idsRel = idsOf(r[0]), idsTop = idsOf(r[1]), idsFresh = idsOf(r[2]);
  const d = await details([...new Set([...idsRel, ...idsTop, ...idsFresh])]);
  const now = Date.now(), commentItems = [];
  const cand = d.videoItems.filter(v => (v.statistics || {}).commentCount > 0)
    .map(v => ({ id: v.id, age: Math.max(1, (now - Date.parse(v.snippet.publishedAt)) / 864e5), views: +(v.statistics.viewCount || 0) }))
    .filter(v => v.age <= 365).sort((a, b) => b.views / b.age - a.views / a.age).slice(0, 3);
  for (const c of cand) {
    try { commentItems.push(...((await yt('commentThreads', { part: 'snippet', videoId: c.id, maxResults: 50, order: 'relevance', textFormat: 'plainText' }, 1)).items || [])); }
    catch (e) { if (e instanceof QuotaError) throw e; }
  }
  return Object.assign(NA.analyzeData({ query: q, idsRel, idsTop, idsFresh, ...d, commentItems }), { region, lang, date: Date.now(), auto: true });
}
async function suggestions(q, hl) {
  const cyr = /[Ѐ-ӿ]/.test(q);
  hl = hl || (cyr ? 'uk' : 'en');
  const letters = cyr ? ['а', 'в', 'д', 'к', 'н', 'п', 'с', 'т'] : ['a', 'b', 'c', 'f', 'h', 'm', 's', 't'];
  const out = new Set();
  for (const qq of [q, ...letters.map(l => q + ' ' + l)]) {
    try {
      const j = await (await fetch(`https://suggestqueries.google.com/complete/search?client=firefox&ds=yt&ie=utf-8&oe=utf-8&hl=${hl}&q=${encodeURIComponent(qq)}`)).json();
      (j[1] || []).forEach(s => out.add(String(s).trim()));
    } catch (e) { /* пропускаємо */ }
  }
  out.delete(q); out.delete(q.toLowerCase());
  return [...out];
}

function enqueue(q, region, lang, depth, rank = 0, isSeed = false) {
  q = String(q).trim();
  if (!q || q.length > 100) return;
  const k = nkey(q, region, lang);
  if (S.done.includes(k) || S.queue.some(x => x.k === k)) return;
  const t = NA.toks(q);
  const same = x => x.region === region && x.lang === lang && NA.similar(t, NA.toks(x.q || x.query));
  if (!isSeed && (S.queue.some(same) || S.results.some(same))) { S.skipped++; return; }
  if (S.queue.length >= 600) return;
  S.queue.push({ k, q, region, lang, depth, prio: isSeed ? -100 : NA.priority(rank, depth, q) });
}

// ---------- Telegram: тільки ті, хто сам натиснув Start за посиланням ?start=cloud ----------
const T = S.tg;
async function tgSendAll(html) {
  if (!TG_TOKEN || !T.subs.length) return;
  if (T.sentDay !== S.day) { T.sentDay = S.day; T.sent = 0; }
  if (T.sent >= 20) return;
  T.sent++;
  for (const sub of [...T.subs]) {
    try { await TG.send(TG_TOKEN, sub.id, html); }
    catch (e) { if (e.code === 403) T.subs = T.subs.filter(x => x.id !== sub.id); } // заблокував бота = відкликав згоду
  }
}
async function tgCommands() {
  if (!TG_TOKEN) return;
  let ups = [];
  try { ups = await TG.updates(TG_TOKEN); } catch (e) { console.log('Telegram:', e.message); return; }
  for (const u of ups) {
    const p = TG.parse(u);
    if (!p || p.id <= T.lastUpd) continue;
    T.lastUpd = Math.max(T.lastUpd, p.id);
    const isSub = T.subs.some(x => x.id === p.chat);
    const reply = t => TG.send(TG_TOKEN, p.chat, t).catch(() => {});
    if (p.cmd === '/start' && p.arg === 'cloud') {
      if (!isSub) T.subs.push({ id: p.chat, name: p.name, since: Date.now() });
      await reply(`☁ <b>Хмара «Ніша Радар» підключена</b>. Сюди приходитимуть ніші, які знаходить хмара (навіть коли ПК вимкнений), і тижневий звіт.\n\n${TG.HELP}`);
    } else if (!isSub) continue;
    else if (p.cmd === '/stop') { T.subs = T.subs.filter(x => x.id !== p.chat); await reply('🔕 Відписано від хмари. Підключитися знову — посиланням із програми.'); }
    else if (p.cmd === '/top') await reply(TG.topMsg(S.results, '🏆 <b>Топ ніш (хмара)</b>'));
    else if (p.cmd === '/help' || p.cmd === '/start') await reply(TG.HELP);
  }
}
async function tgWeekly() {
  const d = new Date(Date.now() + 2 * 3600000);
  const t = Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate());
  const wk = String(Math.floor((t / 864e5 + 3) / 7));
  if (d.getUTCDay() !== 1 || d.getUTCHours() < 10 || T.lastWeekly === wk) return;
  T.lastWeekly = wk;
  await tgSendAll(TG.weeklyMsg(S.results, []));
}

function save() {
  S.done = S.done.slice(-5000);
  // лише корисне: слабкі ніші прибираються (ключі лишаються в done — повторно не скануються)
  const MIN = +process.env.MIN_KEEP || 45, now = Date.now();
  S.results = S.results.filter(r => r.total >= MIN || r.full || now - r.date < 864e5);
  S.results.sort((a, b) => b.total - a.total);
  S.results = S.results.slice(0, 500);
  S.full = S.full.filter(f => f.total >= MIN && now - f.date < 60 * 864e5).slice(0, 20);
  const iv = crypto.randomBytes(12), c = crypto.createCipheriv('aes-256-gcm', tgKey(), iv);
  const enc = Buffer.concat([c.update(JSON.stringify(S.tg), 'utf8'), c.final()]);
  const { tg, ...pub } = S;
  fs.writeFileSync(path.join(DIR, 'state.json'), JSON.stringify({ ...pub, tgEnc: [iv, c.getAuthTag(), enc].map(b => b.toString('base64')).join('.') }));
  fs.writeFileSync(path.join(DIR, 'results.json'), JSON.stringify({ updated: Date.now(), results: S.results, full: S.full }));
}

(async () => {
  if (!KEY) { console.log('Немає секрету YT_API_KEY — додай його в Settings → Secrets → Actions.'); process.exit(1); }
  // нові теми з seeds.txt
  const lines = fs.readFileSync(path.join(DIR, 'seeds.txt'), 'utf8').split('\n').map(s => s.trim()).filter(s => s && !s.startsWith('#'));
  for (const line of lines) {
    const [q, region = '', lang = ''] = line.split('|').map(s => s.trim());
    const sk = nkey(q, region, lang);
    if (!q || S.seeds.includes(sk)) continue;
    S.seeds.push(sk);
    enqueue(q, region, lang, 0, 0, true);
    (await suggestions(q, lang)).slice(0, 40).forEach((s, i) => enqueue(s, region, lang, 1, i));
    console.log('Нова тема:', q);
  }
  await tgCommands();
  let n = 0;
  const good = [];
  try {
    while (S.used + QUICK <= BUDGET && runUsed + QUICK <= RUN_MAX) {
      if (!S.queue.length) {
        const best = S.results.filter(r => !r.expanded && r.total >= 40).slice(0, 3);
        if (!best.length) break;
        for (const b of best) { b.expanded = true; (await suggestions(b.query, b.lang)).forEach((s, i) => enqueue(s, b.region, b.lang, (b.depth || 0) + 1, i)); }
        if (!S.queue.length) break;
      }
      let bi = 0;
      for (let i = 1; i < S.queue.length; i++) if (S.queue[i].prio < S.queue[bi].prio) bi = i;
      const item = S.queue.splice(bi, 1)[0];
      let res;
      try { res = await quickScan(item.q, item.region, item.lang); }
      catch (e) { if (e instanceof QuotaError) { S.queue.push(item); throw e; } console.log('Помилка:', item.q, e.message); S.done.push(item.k); continue; }
      res.k = item.k; res.depth = item.depth;
      if (res.total >= THR - 10 && item.depth < 3) (await suggestions(item.q, item.lang)).slice(0, 25).forEach((s, i) => enqueue(s, item.region, item.lang, item.depth + 1, i));
      let fullRes = null;
      if (res.total >= THR && S.used + FULL <= BUDGET) {
        try { const f = await fullAnalysis(item.q, item.region, item.lang); fullRes = f; S.full = S.full.filter(x => nkey(x.query, x.region, x.lang) !== item.k); S.full.unshift(f); res.full = true; res.fullScore = f.total; }
        catch (e) { if (e instanceof QuotaError) throw e; }
      }
      S.done.push(item.k);
      S.results = S.results.filter(r => r.k !== item.k);
      S.results.push(res);
      if (res.total >= THR) good.push([res, fullRes]);
      n++;
      console.log(`${res.total}\t${item.q}${res.full ? '  (+ повний: ' + res.fullScore + ')' : ''}`);
    }
  } catch (e) {
    console.log('Ліміт YouTube на сьогодні закінчився.');
  }
  for (const [r, f] of good.slice(0, 5)) await tgSendAll(TG.goodMsg(r, f));
  await tgWeekly();
  save();
  console.log(`Перевірено: ${n}. Використано сьогодні: ${S.used}/${BUDGET}. У черзі: ${S.queue.length}. Схожих пропущено: ${S.skipped}.`);
})();
