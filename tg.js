// Telegram-бот «Ніша Радар»: спільний код для програми на ПК і хмари.
// Згода користувача = він сам натиснув «Start» у боті (Telegram інакше не дає боту писати).
(function (root) {
  const esc = s => String(s ?? '').replace(/[&<>]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]));
  const fmt = n => { const N = (typeof NA !== 'undefined' && NA) || root.NA; return N ? N.fmt(n) : String(Math.round(n || 0)); };

  async function call(token, method, params = {}) {
    const r = await fetch(`https://api.telegram.org/bot${token}/${method}`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(params)
    });
    const j = await r.json().catch(() => ({}));
    if (!j.ok) {
      const e = new Error(j.description || ('Telegram ' + r.status));
      e.code = j.error_code; throw e;
    }
    return j.result;
  }
  const send = (token, chatId, html) =>
    call(token, 'sendMessage', { chat_id: chatId, text: html, parse_mode: 'HTML', disable_web_page_preview: true });
  // Оновлення читаються без підтвердження, щоб їх бачили і ПК, і хмара (Telegram тримає їх 24 год).
  const updates = (token, offset) => call(token, 'getUpdates', { offset: offset || undefined, timeout: 0, allowed_updates: ['message'] });
  const me = token => call(token, 'getMe');

  function parse(u) {
    const m = u && u.message;
    if (!m || !m.text || !m.chat) return null;
    const [cmd, arg] = m.text.trim().split(/\s+/, 2);
    return { id: u.update_id, chat: m.chat.id, name: m.chat.first_name || m.chat.title || '', cmd: cmd.toLowerCase().replace(/@.*/, ''), arg: arg || '' };
  }

  function nicheLine(r, i) {
    const sc = r.fullScore != null ? r.fullScore : r.total;
    const where = r.region || r.lang ? ` · ${esc([r.region, r.lang].filter(Boolean).join('/'))}` : '';
    return `${i != null ? (i + 1) + '. ' : ''}<b>${esc(r.query)}</b> — <b>${sc}</b>/100${where}` +
      `\n   ${fmt(r.medViews)} перегл. · малі канали ${Math.round((r.smallShare || 0) * 100)}%`;
  }
  // Коротко: ніша, бал і 2–3 рядки «чому / як / перше відео», якщо є повний аналіз
  function goodMsg(r, full) {
    let t = `🎯 ${nicheLine(r)}`;
    if (full && full.brief) t += '\n' + full.brief.filter(b => b[0] !== 'Вердикт').slice(0, 3).map(b => `<i>${esc(b[0])}:</i> ${esc(b[1])}`).join('\n');
    return t;
  }
  function topMsg(results, title = '🏆 Топ ніш') {
    const list = (results || []).slice(0, 10);
    return list.length ? `${title}\n\n${list.map((r, i) => nicheLine(r, i)).join('\n')}` : `${title}\n\nПоки що нічого не перевірено.`;
  }
  function weeklyMsg(results, favs) {
    const week = Date.now() - 7 * 864e5;
    const fresh = (results || []).filter(r => r.date >= week).sort((a, b) => b.total - a.total);
    let t = `📅 <b>Тижневий звіт «Ніша Радар»</b>\nПеревірено за тиждень: ${fresh.length}\n\n` +
      (fresh.length ? fresh.slice(0, 5).map((r, i) => nicheLine(r, i)).join('\n') : 'Нових ніш за тиждень немає.');
    const moves = (favs || []).filter(f => f.snaps && f.snaps.length >= 2).map(f => ({ f, d: f.snaps[f.snaps.length - 1].total - f.snaps[f.snaps.length - 2].total }))
      .filter(x => Math.abs(x.d) >= 5);
    if (moves.length) t += '\n\n⭐ <b>Обрані ніші</b>\n' + moves.map(x => `${x.d > 0 ? '📈' : '📉'} ${esc(x.f.query)}: ${x.d > 0 ? '+' : ''}${x.d}`).join('\n');
    return t;
  }
  const HELP = 'Команди:\n/top — топ знайдених ніш\n/stop — відписатися від повідомлень (відкликати згоду)';

  const api = { call, send, updates, me, parse, goodMsg, topMsg, weeklyMsg, nicheLine, HELP, esc };
  if (typeof module !== 'undefined') module.exports = api; else root.TG = api;
})(this);
