// Програма (ПК + телефон): та сама логіка, що й у розширенні, але замість API Chrome — браузерні аналоги.
// Дані зберігаються у вбудованій базі браузера (IndexedDB) — місця значно більше, ніж у localStorage.
(function () {
  window.__WEB__ = true;
  const DB = 'nisha-radar', STORE = 'kv';
  const mem = {};
  const listeners = [];
  let msgHandler = null;
  let db = null;

  function openDb() {
    return new Promise(res => {
      try {
        const rq = indexedDB.open(DB, 1);
        rq.onupgradeneeded = () => rq.result.createObjectStore(STORE);
        rq.onsuccess = () => res(rq.result);
        rq.onerror = () => res(null);
      } catch (e) { res(null); }
    });
  }
  // Завантажуємо все в памʼять один раз; далі читання миттєве, запис — у фоні.
  const ready = (async () => {
    db = await openDb();
    if (db) {
      await new Promise(res => {
        const tx = db.transaction(STORE, 'readonly'), st = tx.objectStore(STORE);
        const rq = st.openCursor();
        rq.onsuccess = () => { const c = rq.result; if (c) { mem[c.key] = c.value; c.continue(); } else res(); };
        rq.onerror = () => res();
      });
    } else { // запасний варіант
      for (let i = 0; i < localStorage.length; i++) {
        const k = localStorage.key(i);
        if (k.startsWith('nr_')) try { mem[k.slice(3)] = JSON.parse(localStorage.getItem(k)); } catch (e) {}
      }
    }
  })();
  window.__storeReady = ready;
  const clone = v => v === undefined ? undefined : JSON.parse(JSON.stringify(v));
  function persist(k, v) {
    if (db) { try { const tx = db.transaction(STORE, 'readwrite'); v === undefined ? tx.objectStore(STORE).delete(k) : tx.objectStore(STORE).put(v, k); } catch (e) {} }
    else { try { localStorage.setItem('nr_' + k, JSON.stringify(v)); } catch (e) {} }
  }
  const local = {
    async get(keys) {
      await ready;
      if (keys === null) return clone(mem);
      if (typeof keys === 'string') keys = [keys];
      const o = {};
      for (const k of keys) if (mem[k] !== undefined) o[k] = clone(mem[k]);
      return o;
    },
    async set(obj) {
      await ready;
      const ch = {};
      for (const [k, v] of Object.entries(obj)) { const old = mem[k]; mem[k] = clone(v); persist(k, mem[k]); ch[k] = { oldValue: old, newValue: clone(v) }; }
      listeners.forEach(f => { try { f(ch, 'local'); } catch (e) {} });
    }
  };
  const alarmL = [];
  let alarmT = null;

  window.chrome = {
    storage: { local, onChanged: { addListener: f => listeners.push(f) } },
    runtime: {
      id: null, getURL: p => p,
      onMessage: { addListener: f => { msgHandler = f; } },
      onInstalled: { addListener() {} }, onStartup: { addListener() {} },
      sendMessage: msg => new Promise(res => { if (!msgHandler) return res({ ok: false }); msgHandler(msg, {}, res); })
    },
    alarms: {
      get(n, cb) { cb(alarmT ? { name: n } : null); },
      create(n, o) {
        if (alarmT) return;
        const fire = () => alarmL.forEach(f => f({ name: n }));
        alarmT = setInterval(fire, ((o && o.periodInMinutes) || 1) * 60000);
        setTimeout(fire, 4000);
      },
      onAlarm: { addListener: f => alarmL.push(f) }
    },
    action: {
      onClicked: { addListener() {} },
      setBadgeText(o) { try { if (o.text) navigator.setAppBadge && navigator.setAppBadge(+o.text || undefined); else navigator.clearAppBadge && navigator.clearAppBadge(); } catch (e) {} },
      setBadgeBackgroundColor() {}
    },
    notifications: {
      create(id, o) {
        try {
          if (!('Notification' in window) || Notification.permission !== 'granted') return;
          const opt = { body: o.message, icon: 'icons/icon-192.png', badge: 'icons/icon-192.png' };
          if (navigator.serviceWorker) navigator.serviceWorker.ready.then(r => r.showNotification(o.title, opt)).catch(() => new Notification(o.title, opt));
          else new Notification(o.title, opt);
        } catch (e) {}
      },
      onClicked: { addListener() {} }
    },
    tabs: { create(o) { if (o && o.url) window.open(o.url, '_blank'); } }
  };
  window.importScripts = () => {};
  // Хмара лежить у тому ж репозиторії, що й програма — посилання підставляється саме.
  ready.then(() => { if (mem.cloudUrl === undefined) local.set({ cloudUrl: 'cloud/results.json' }); });
  if ('serviceWorker' in navigator && location.protocol !== 'file:') navigator.serviceWorker.register('sw.js').catch(() => {});
})();
