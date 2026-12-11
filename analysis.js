// Чиста логіка аналізу ніші (без браузера) — щоб можна було тестувати окремо.
(function (root) {
  const DAY = 86400000;

  const CATS = {
    1: 'Фільми й анімація', 2: 'Авто', 10: 'Музика', 15: 'Тварини', 17: 'Спорт',
    19: 'Подорожі', 20: 'Ігри', 22: 'Блоги / люди', 23: 'Гумор', 24: 'Розваги',
    25: 'Новини', 26: 'Поради / стиль', 27: 'Освіта', 28: 'Наука й техніка', 29: 'Соціальне'
  };
  // Дуже приблизний дохід на 1000 переглядів (USD) для змішаної аудиторії.
  const RPM = {
    1: [0.7, 3], 2: [2, 6], 10: [0.3, 1.5], 15: [0.7, 3], 17: [1, 3], 19: [1, 4],
    20: [0.5, 2], 22: [1, 4], 23: [0.5, 2], 24: [0.7, 3], 25: [1, 4], 26: [1.5, 5],
    27: [2, 6], 28: [2, 7], 29: [1, 3]
  };

  const STOP = new Set(('this that with from your what when have will they them then than were been into how about ' +
    'best video videos youtube shorts часть part як для що цей ця це його її вони коли який яка яке так ' +
    'есть этот эта как для что когда very just like make made new нове новий').split(' '));

  function median(a) {
    if (!a.length) return 0;
    const s = [...a].sort((x, y) => x - y), m = s.length >> 1;
    return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
  }
  const clamp = (x, a = 0, b = 1) => Math.max(a, Math.min(b, isFinite(x) ? x : 0));
  function logScale(x, a, b) {
    if (!(x > 0)) return 0;
    return clamp((Math.log10(x) - Math.log10(a)) / (Math.log10(b) - Math.log10(a)));
  }
  function parseDur(s) {
    const m = /^P(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?)?$/.exec(s || '');
    if (!m) return 0;
    return (+m[1] || 0) * 86400 + (+m[2] || 0) * 3600 + (+m[3] || 0) * 60 + (+m[4] || 0);
  }
  function words(t) {
    return [...new Set(String(t || '').toLowerCase().split(/[^\p{L}\p{N}]+/u)
      .filter(w => w.length >= 4 && !STOP.has(w) && !/^\d+$/.test(w)))];
  }
  function fmt(n) {
    n = Number(n) || 0;
    if (n >= 1e9) return (n / 1e9).toFixed(1).replace('.0', '') + ' млрд';
    if (n >= 1e6) return (n / 1e6).toFixed(1).replace('.0', '') + ' млн';
    if (n >= 1e3) return (n / 1e3).toFixed(n >= 1e4 ? 0 : 1).replace('.0', '') + ' тис.';
    return String(Math.round(n));
  }
  const pct = x => Math.round((x || 0) * 100) + '%';

  function buildVideos(videoItems, channelItems, now) {
    const ch = {};
    for (const c of channelItems || []) {
      const st = c.statistics || {};
      ch[c.id] = {
        subs: st.hiddenSubscriberCount ? null : +(st.subscriberCount || 0),
        videoCount: +(st.videoCount || 0),
        created: Date.parse((c.snippet || {}).publishedAt || '') || null
      };
    }
    const out = {};
    for (const v of videoItems || []) {
      const sn = v.snippet || {}, st = v.statistics || {};
      const pub = Date.parse(sn.publishedAt) || now;
      const age = Math.max(0.05, (now - pub) / DAY);
      const c = ch[sn.channelId] || {};
      const views = +(st.viewCount || 0);
      const th = sn.thumbnails || {};
      out[v.id] = {
        id: v.id, title: sn.title || '', channelId: sn.channelId, channelTitle: sn.channelTitle || '',
        thumb: (th.medium || th.default || {}).url || '',
        published: pub, ageDays: age, views,
        likes: +(st.likeCount || 0), comments: +(st.commentCount || 0),
        dur: parseDur((v.contentDetails || {}).duration), vpd: views / age,
        subs: c.subs === undefined ? null : c.subs,
        chAgeDays: c.created ? (now - c.created) / DAY : null,
        category: sn.categoryId, live: sn.liveBroadcastContent
      };
    }
    return out;
  }

  function analyzeData({ query, idsRel = [], idsTop = [], idsFresh = [], videoItems, channelItems, commentItems = [], now = Date.now() }) {
    const V = buildVideos(videoItems, channelItems, now);
    const pick = ids => [...new Set(ids)].map(id => V[id]).filter(Boolean);
    const rel = pick(idsRel), top = pick(idsTop), fresh = pick(idsFresh);
    const pool = Object.values(V).filter(v => v.live !== 'upcoming');

    // ---- Попит
    const recent = pool.filter(v => v.ageDays <= 365 && v.ageDays >= 3);
    const medRecent = median(recent.map(v => v.views));
    const medTop = median(top.map(v => v.views));
    const medRel = median(rel.map(v => v.views));
    const demandBase = recent.length >= 5 ? medRecent : medRel * 0.5;

    // ---- Вік / тренд
    const recentShareTop = top.length ? top.filter(v => v.ageDays <= 365).length / top.length : 0;
    const medTopAge = median(top.map(v => v.ageDays)) / 365;

    // ---- Скільки нових відео виходить
    let uploadsPerDay = 0;
    if (fresh.length) {
      const span = Math.max(...fresh.map(v => v.ageDays));
      uploadsPerDay = fresh.length / Math.max(span, 0.1);
    }

    // ---- Конкуренція
    const chViews = {};
    for (const v of top) chViews[v.channelId] = (chViews[v.channelId] || 0) + v.views;
    const uniqTop = Object.keys(chViews).length;
    const totalTop = top.reduce((s, v) => s + v.views, 0) || 1;
    const top3Share = Object.values(chViews).sort((a, b) => b - a).slice(0, 3).reduce((s, x) => s + x, 0) / totalTop;
    const known = top.filter(v => v.subs != null);
    const bigShare = known.length ? known.filter(v => v.subs >= 1e6).length / known.length : 0;

    // ---- Шанс новачка
    const winThr = Math.max(10000, medRecent);
    const winners = recent.filter(v => v.views >= winThr && v.subs != null);
    const smallWinShare = winners.length ? winners.filter(v => v.subs < 20000).length / winners.length : 0;
    const outliers = pool.filter(v => v.subs && v.views >= 10000 && v.views / v.subs >= 3)
      .map(v => ({ ...v, ratio: v.views / v.subs })).sort((a, b) => b.ratio - a.ratio);
    const smallOutliers = outliers.filter(o => o.subs < 100000);
    const newChMap = {};
    for (const v of pool) {
      if (v.chAgeDays != null && v.chAgeDays <= 365 && v.views >= 10000) {
        if (!newChMap[v.channelId] || newChMap[v.channelId].views < v.views) newChMap[v.channelId] = v;
      }
    }
    const newChannels = Object.values(newChMap).sort((a, b) => b.views - a.views);

    // ---- Старі хіти для переробки
    const qWords = new Set(words(query));
    const recentWords = recent.map(v => words(v.title).filter(w => !qWords.has(w)));
    const remake = pool.filter(v => v.ageDays >= 730 && v.views >= Math.max(50000, medTop * 0.3))
      .map(v => {
        const w = words(v.title).filter(x => !qWords.has(x));
        const need = Math.min(2, w.length);
        const freshSimilar = need ? recentWords.filter(rw => rw.filter(x => w.includes(x)).length >= need).length : 0;
        return { ...v, freshSimilar };
      })
      .sort((a, b) => b.views / (1 + b.freshSimilar) - a.views / (1 + a.freshSimilar))
      .slice(0, 15);
    const remakeOpen = remake.filter(r => r.freshSimilar <= 1).length;

    // ---- Формат
    const withDur = pool.filter(v => v.dur > 0);
    const shortsShare = withDur.length ? withDur.filter(v => v.dur <= 60).length / withDur.length : 0;
    const medDur = median(withDur.map(v => v.dur));
    const engagement = median(recent.filter(v => v.views >= 500).map(v => (v.likes + v.comments) / v.views));
    const cc = {};
    for (const v of pool) if (v.category) cc[v.category] = (cc[v.category] || 0) + 1;
    const cat = (Object.entries(cc).sort((a, b) => b[1] - a[1])[0] || [])[0];

    // ---- Shorts чи довгі
    const fmtStats = arr => {
      const h = arr.filter(v => v.views >= 10000 && v.subs != null);
      return { n: arr.length, med: median(arr.map(v => v.views)), small: h.length ? h.filter(v => v.subs < 20000).length / h.length : 0 };
    };
    const formats = { shorts: fmtStats(recent.filter(v => v.dur > 0 && v.dur <= 60)), long: fmtStats(recent.filter(v => v.dur > 60)) };
    const fs_ = formats.shorts, fl = formats.long;
    formats.best = (fl.n < 5 && fs_.n >= 5) ? 'long' : (fs_.n < 5 && fl.n >= 5) ? 'shorts' : (fs_.med > fl.med * 3 ? 'shorts' : 'long');
    if (fl.n < 5 && fs_.n >= 5) formats.tip = 'Довгих відео майже немає — можна зайняти нішу довгими відео (вони приносять у рази більше грошей).';
    else if (fs_.n < 5 && fl.n >= 5) formats.tip = 'Shorts у ніші майже немає — можна швидко набрати глядачів через Shorts.';
    else if (fs_.med > fl.med * 3) formats.tip = 'Shorts тут набирають набагато більше — починай із Shorts, а довгі додай, коли зʼявляться підписники.';
    else formats.tip = 'Довгі відео тут працюють не гірше — роби довгі: вони приносять у рази більше грошей.';

    // ---- Конкуренти
    const chInfo = {};
    for (const c of channelItems || []) chInfo[c.id] = c;
    const agg = {};
    for (const v of pool) {
      const a = agg[v.channelId] = agg[v.channelId] || { id: v.channelId, title: v.channelTitle, views: 0, n: 0, best: v };
      a.views += v.views; a.n++;
      if (v.views > a.best.views) a.best = v;
    }
    const competitors = Object.values(agg).sort((a, b) => b.views - a.views).slice(0, 12).map(a => {
      const c = chInfo[a.id] || {}, st = c.statistics || {}, sn = c.snippet || {};
      const age = sn.publishedAt ? Math.max(30, (now - Date.parse(sn.publishedAt)) / DAY) : null;
      const subs = st.hiddenSubscriberCount ? null : (st.subscriberCount != null ? +st.subscriberCount : null);
      const vc = +(st.videoCount || 0);
      return { id: a.id, title: sn.title || a.title, thumb: ((sn.thumbnails || {}).default || {}).url || '', subs, ageDays: age,
        videoCount: vc, subsPerMonth: age && subs != null ? subs / (age / 30) : null, perWeek: age ? vc / (age / 7) : null,
        nicheViews: a.views, nicheVideos: a.n, best: { id: a.best.id, title: a.best.title, views: a.best.views } };
    });

    // ---- Питання глядачів
    const questions = extractQuestions(commentItems);

    // ---- Бали
    const sDemand = logScale(demandBase, 1000, 200000) * 25;
    const sComp = (1 - logScale(uploadsPerDay, 0.5, 100)) * 12 + (1 - bigShare) * 7 +
      (1 - clamp((top3Share - 0.2) / 0.6)) * 6;
    const sChance = smallWinShare * 15 + clamp(smallOutliers.length / 8) * 8 + clamp(newChannels.length / 4) * 7;
    const remakeOpp = clamp(remakeOpen / 8) * 12 + clamp((medTopAge - 1) / 4) * 8;
    const growthOpp = clamp(recentShareTop / 0.5) * 20;
    const sOpp = Math.max(remakeOpp, growthOpp);
    let total = sDemand + sComp + sChance + sOpp;
    if (demandBase < 1000) total = Math.min(total, 35);
    if (pool.length < 15) total = Math.min(total, 40);
    total = Math.round(clamp(total, 0, 100));

    let type;
    if (recentShareTop >= 0.4) type = { key: 'new', label: '🌱 Нова / зростає' };
    else if (medTopAge >= 3 && recentShareTop < 0.2) type = { key: 'old', label: '🏚 Стара — можна переробляти' };
    else type = { key: 'stable', label: '⚖️ Стабільна' };

    let verdict;
    if (total >= 65) verdict = { key: 'good', label: 'Варто починати' };
    else if (total >= 45) verdict = { key: 'mid', label: 'Можна, але потрібна своя фішка' };
    else verdict = { key: 'bad', label: 'Краще шукати іншу нішу' };

    // ---- Пояснення
    const R = [];
    if (demandBase >= 50000) R.push(['+', `Високий попит: свіжі відео (за рік) мають медіану ${fmt(demandBase)} переглядів.`]);
    else if (demandBase >= 10000) R.push(['+', `Нормальний попит: медіана свіжих відео — ${fmt(demandBase)} переглядів.`]);
    else if (demandBase >= 1000) R.push(['-', `Слабкий попит: медіана свіжих відео лише ${fmt(demandBase)} переглядів.`]);
    else R.push(['-', 'Свіжі відео майже не дивляться — ніша схожа на мертву.']);

    if (uploadsPerDay >= 30) R.push(['-', `Дуже багато нових відео: ~${Math.round(uploadsPerDay)} на день — важко пробитись.`]);
    else if (uploadsPerDay <= 2) R.push(['+', uploadsPerDay < 0.15
      ? `Нових відео дуже мало (~${Math.max(1, Math.round(uploadsPerDay * 30))} на місяць) — конкуренція низька.`
      : `Мало нових відео (~${uploadsPerDay.toFixed(1)} на день) — конкуренція низька.`]);
    else R.push(['i', `Виходить ~${uploadsPerDay.toFixed(1)} нових відео на день.`]);

    if (winners.length >= 3 && smallWinShare >= 0.3) R.push(['+', `${pct(smallWinShare)} популярних свіжих відео — з малих каналів (до 20 тис.). Новачки тут вистрілюють.`]);
    else if (winners.length >= 3 && smallWinShare <= 0.1) R.push(['-', 'Популярні свіжі відео майже всі у великих каналів.']);

    if (bigShare >= 0.5) R.push(['-', `${pct(bigShare)} топу — канали-мільйонники.`]);
    if (top3Share >= 0.6) R.push(['-', `3 канали забирають ${pct(top3Share)} переглядів топу — ніша монополізована.`]);
    else if (uniqTop >= 30) R.push(['+', `Топ розподілений між ${uniqTop} різними каналами — нема монополії.`]);

    if (newChannels.length >= 2) R.push(['+', `${newChannels.length} каналів, створених за останній рік, уже мають відео 10 тис.+.`]);
    if (smallOutliers.length >= 3) R.push(['+', `${smallOutliers.length} відео набрали в 3+ рази більше переглядів, ніж у каналу підписників.`]);

    if (type.key === 'new') R.push(['+', `${pct(recentShareTop)} топових відео вийшли за останній рік — ніша росте.`]);
    if (type.key === 'old') R.push(['+', `Топ відео старі (медіана ${medTopAge.toFixed(1)} р.), свіжих мало — можна переробити старі хіти по-новому.`]);
    if (remakeOpen >= 3) R.push(['+', `Знайдено ${remakeOpen} старих хітів, яким майже немає свіжої заміни.`]);
    if (shortsShare >= 0.6) R.push(['i', `Ніша переважно на Shorts (${pct(shortsShare)}) — монетизація нижча, ніж у довгих відео.`]);
    if (pool.length < 15) R.push(['i', 'Замало даних — спробуй ширший запит або іншу мову/країну.']);

    // ---- Гроші (дуже приблизно)
    const rpm = RPM[cat] || [0.5, 3];
    const monthViews = demandBase * 8;
    const income = [monthViews / 1000 * rpm[0], monthViews / 1000 * rpm[1]];

    const slim = v => ({ id: v.id, title: v.title, channelTitle: v.channelTitle, views: v.views,
      subs: v.subs, ageDays: v.ageDays, vpd: v.vpd, ratio: v.ratio, freshSimilar: v.freshSimilar, chAgeDays: v.chAgeDays });

    const out = {
      query, total, verdict, type,
      scores: { demand: sDemand, comp: sComp, chance: sChance, opp: sOpp },
      metrics: {
        videos: pool.length, medRecent, medTop, demandBase, uploadsPerDay, uniqTop, top3Share, bigShare,
        smallWinShare, winners: winners.length, newChannels: newChannels.length, recentShareTop, medTopAge,
        shortsShare, medDur, engagement, category: CATS[cat] || '—', rpm, income
      },
      reasons: R,
      insights: insights(recent, qWords),
      formats, questions,
      lists: {
        remake: remake.slice(0, 10).map(slim),
        outliers: smallOutliers.slice(0, 10).map(slim),
        newChannels: newChannels.slice(0, 8).map(slim),
        top: [...top].sort((a, b) => b.views - a.views).slice(0, 10).map(slim),
        competitors
      }
    };
    out.questions = questions.slice(0, 10);
    out.lists.competitors = competitors.slice(0, 8);
    out.ideas = makeIdeas(query, out.lists.remake, out.lists.outliers, out.insights ? out.insights.keywords : [], questions).slice(0, 10);
    out.brief = brief(out);
    return out;
  }

  // ---- Що працює: слова, довжина, день, час, назви
  const DAYS = ['Нд', 'Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб'];
  function kyivParts(ts) {
    const d = new Date(ts + 2 * 3600000); // ~Київ (UTC+2/+3), достатньо для порад
    return { day: d.getUTCDay(), hour: d.getUTCHours() };
  }
  function bestGroup(items, keyFn, minN = 3) {
    const g = {};
    for (const v of items) { const k = keyFn(v); if (k == null) continue; (g[k] = g[k] || []).push(v.vpd); }
    const all = median(items.map(v => v.vpd)) || 1;
    return Object.entries(g).filter(([, a]) => a.length >= minN)
      .map(([k, a]) => ({ k, n: a.length, lift: median(a) / all })).sort((a, b) => b.lift - a.lift);
  }
  function insights(recent, qWords) {
    if (recent.length < 10) return null;
    const sorted = [...recent].sort((a, b) => b.vpd - a.vpd);
    const win = sorted.slice(0, Math.max(5, Math.round(sorted.length * 0.25)));
    const cnt = (arr) => { const c = {}; for (const v of arr) for (const w of words(v.title)) if (!qWords.has(w)) c[w] = (c[w] || 0) + 1; return c; };
    const cw = cnt(win), ca = cnt(recent);
    const keywords = Object.entries(cw).filter(([, n]) => n >= 2)
      .map(([w, n]) => ({ w, n, lift: (n / win.length) / ((ca[w] + 1) / (recent.length + 1)) }))
      .filter(x => x.lift >= 1.3).sort((a, b) => b.lift - a.lift).slice(0, 12);
    const lenB = v => !v.dur ? null : v.dur <= 60 ? 'Shorts (до 1 хв)' : v.dur <= 300 ? '1–5 хв' : v.dur <= 600 ? '5–10 хв' : v.dur <= 1200 ? '10–20 хв' : '20+ хв';
    const lengths = bestGroup(recent, lenB);
    const days = bestGroup(recent, v => DAYS[kyivParts(v.published).day]);
    const hours = bestGroup(recent, v => { const h = kyivParts(v.published).hour; const s = Math.floor(h / 3) * 3; return `${String(s).padStart(2, '0')}:00–${String(s + 3).padStart(2, '0')}:00`; });
    const share = (arr, f) => arr.length ? arr.filter(f).length / arr.length : 0;
    const pats = [
      ['Число в назві', v => /\d/.test(v.title)],
      ['Питання в назві', v => /\?/.test(v.title)],
      ['Слово КАПСОМ', v => /\b[A-ZА-ЯІЇЄҐ]{4,}\b/u.test(v.title)],
      ['Емодзі', v => /\p{Extended_Pictographic}/u.test(v.title)],
      ['Дужки ( ) або [ ]', v => /[([]/.test(v.title)]
    ].map(([t, f]) => ({ t, win: share(win, f), all: share(recent, f) }));
    const titleLen = { win: Math.round(median(win.map(v => v.title.length))), all: Math.round(median(recent.map(v => v.title.length))) };
    return { keywords, lengths, days, hours, pats, titleLen, n: recent.length };
  }

  // Швидка оцінка: лише найпопулярніші відео за останній рік (1 пошук).
  function quickAnalyze({ query, ids = [], videoItems, channelItems, now = Date.now() }) {
    const V = buildVideos(videoItems, channelItems, now);
    const vids = [...new Set(ids)].map(id => V[id]).filter(v => v && v.live !== 'upcoming');
    const base = { query, quick: true, count: vids.length };
    if (vids.length < 5) return { ...base, total: 0, medViews: 0, smallShare: 0, newChannels: 0, bigShare: 0, top3Share: 0,
      note: 'Майже немає відео за рік' };
    const medViews = median(vids.map(v => v.views));
    const hits = vids.filter(v => v.views >= 10000 && v.subs != null);
    const smallShare = hits.length ? hits.filter(v => v.subs < 20000).length / hits.length : 0;
    const smallOut = vids.filter(v => v.subs && v.subs < 100000 && v.views >= 10000 && v.views / v.subs >= 3).length;
    const newCh = new Set(vids.filter(v => v.chAgeDays != null && v.chAgeDays <= 365 && v.views >= 10000).map(v => v.channelId)).size;
    const known = vids.filter(v => v.subs != null);
    const bigShare = known.length ? known.filter(v => v.subs >= 1e6).length / known.length : 0;
    const chV = {};
    for (const v of vids) chV[v.channelId] = (chV[v.channelId] || 0) + v.views;
    const tot = vids.reduce((s, v) => s + v.views, 0) || 1;
    const top3Share = Object.values(chV).sort((a, b) => b - a).slice(0, 3).reduce((s, x) => s + x, 0) / tot;

    let total = logScale(medViews, 5000, 1000000) * 35 +
      smallShare * 25 + clamp(newCh / 4) * 10 + clamp(smallOut / 8) * 10 +
      (1 - bigShare) * 10 + (1 - clamp((top3Share - 0.2) / 0.6)) * 10;
    if (medViews < 2000) total = Math.min(total, 35);
    if (vids.length < 20) total = Math.min(total, 50);
    return { ...base, total: Math.round(clamp(total, 0, 100)), medViews, smallShare, newChannels: newCh, bigShare, top3Share };
  }

  // ---- Коротко, без води: 4–5 рядків, що робити
  function brief(res) {
    const R = res.reasons || [], m = res.metrics || {}, I = res.insights, F = res.formats;
    const cut = t => t.replace(/\s*\(.*?\)/g, '').replace(/\.$/, '');
    const out = [];
    out.push(['Вердикт', `${res.verdict.label} — ${res.total}/100, ${res.type.label.replace(/^\S+\s/, '').toLowerCase()}`]);
    const pos = R.filter(r => r[0] === '+').slice(0, 2).map(r => cut(r[1]));
    if (pos.length) out.push(['Чому', pos.map((p, i) => i ? p.charAt(0).toLowerCase() + p.slice(1) : p).join('; ')]);
    const neg = R.find(r => r[0] === '-');
    if (neg) out.push(['Ризик', cut(neg[1])]);
    const how = [];
    if (F) how.push(F.best === 'shorts' ? 'Shorts' : 'довгі відео');
    if (I) {
      const len = (I.lengths || []).find(l => F && F.best === 'long' ? !/Shorts/.test(l.k) : true);
      if (len && !(F && F.best === 'shorts' && /Shorts/.test(len.k))) how.push(len.k);
      if (I.days && I.days[0]) how.push('публікуй у ' + I.days[0].k + (I.hours && I.hours[0] ? ' о ' + I.hours[0].k.split('–')[0] : ''));
      if (I.keywords && I.keywords.length) how.push('слова: ' + I.keywords.slice(0, 3).map(k => k.w).join(', '));
    }
    if (how.length && res.total >= 45) out.push(['Як', how.join(' · ')]);
    if (res.ideas && res.ideas[0] && res.total >= 45) out.push(['Перше відео', res.ideas[0].text]);
    if (res.total < 45) out.push(['Що робити', 'шукай вужчу підтему (кнопка «Підніші») або іншу мову (🌍)']);
    return out;
  }

  // ---- Питання з коментарів
  const QW = /^(how|what|why|can|where|which|when|is|are|do|does|will|could|should|як|що|чому|де|коли|можна|чи|скільки|який|яка|яке|как|что|почему|где|когда|можно|сколько|jak|co|dlaczego|czy|wie|was|warum|kann|cómo|qué|por qué|puedo|como|o que|por que|posso)(?=[\s,.!?:]|$)/iu;
  function extractQuestions(items) {
    const out = [];
    for (const it of items || []) {
      const sn = ((it.snippet || {}).topLevelComment || {}).snippet || {};
      const text = String(sn.textOriginal || sn.textDisplay || '').replace(/\s+/g, ' ').trim();
      if (text.length < 15 || text.length > 220 || /https?:/.test(text)) continue;
      if (!/\?/.test(text) && !QW.test(text)) continue;
      const t = toks(text);
      if (out.some(o => { const B = new Set(o.t); let n = 0; for (const w of t) if (B.has(w)) n++; return n / (t.length + o.t.length - n || 1) >= 0.6; })) continue;
      out.push({ text, likes: +(sn.likeCount || 0), videoId: sn.videoId || (it.snippet || {}).videoId, t });
    }
    return out.sort((a, b) => b.likes - a.likes).slice(0, 15).map(({ t, ...r }) => r);
  }

  // ---- Генератор ідей для відео
  function makeIdeas(query, remake, outliers, keywords, questions) {
    const ideas = [], yr = new Date().getFullYear();
    (remake || []).filter(r => r.freshSimilar <= 1).slice(0, 5).forEach(r => ideas.push({ t: '♻️ Нова версія хіта', text: `${r.title.replace(/\b20[12]\d\b/g, '').trim()} (${yr})`,
      why: `оригінал: ${fmt(r.views)} переглядів, ${Math.max(2, Math.floor(r.ageDays / 365))} р. тому, свіжих схожих: ${r.freshSimilar}`, id: r.id }));
    (outliers || []).slice(0, 4).forEach(o => ideas.push({ t: '🚀 Повтори формат', text: o.title, why: `малий канал зібрав ×${(o.ratio || 0).toFixed(1)} від підписників`, id: o.id }));
    (questions || []).slice(0, 4).forEach(q => ideas.push({ t: '💬 Відповідь глядачам', text: q.text.length > 100 ? q.text.slice(0, 97) + '…' : q.text, why: `питання з коментарів (${q.likes} 👍)`, id: q.videoId }));
    (keywords || []).slice(0, 4).forEach(k => ideas.push({ t: '🔑 Слово-хіт', text: `${query} — ${k.w}`, why: `слово «${k.w}» частіше в назвах хітів (×${k.lift.toFixed(1)})` }));
    return ideas;
  }

  // ---- Схожість запитів (щоб не витрачати ліміт на майже однакові підніші)
  const NOISE = new Set('the a an in on of for to with and or my me is new best top на в у і й та и з із за для по до як що 2023 2024 2025 2026 2027'.split(' '));
  function toks(q) {
    return [...new Set(String(q || '').toLowerCase().split(/[^\p{L}\p{N}]+/u)
      .filter(w => w.length >= 2 && !NOISE.has(w) && !/^\d+$/.test(w))
      .map(w => /^[a-z]{4,}s$/.test(w) ? w.slice(0, -1) : w)
      .map(w => w.length > 6 ? w.slice(0, w.length - 2) : w))].sort(); // грубе відкидання закінчень
  }
  function similar(a, b) {
    if (!a.length || !b.length) return false;
    const B = new Set(b); let inter = 0;
    for (const w of a) if (B.has(w)) inter++;
    return inter / (a.length + b.length - inter) >= 0.75;
  }
  // Безкоштовний пріоритет: вище в підказках і 3–5 слів (довгий хвіст) — перевіряємо першими.
  function priority(rank, depth, q) {
    const n = toks(q).length;
    return depth * 25 + rank * 2 + (n >= 3 && n <= 5 ? -6 : n <= 1 ? 8 : 0);
  }

  const api = { analyzeData, quickAnalyze, brief, toks, similar, priority, fmt, pct, median, parseDur, words };
  if (typeof module !== 'undefined') module.exports = api; else root.NA = api;
})(this);
