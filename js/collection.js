/* ============================================================
 * collection.js — 국보 도감 저장/불러오기 (IndexedDB)
 * - 촬영한 사진은 이 기기의 브라우저에만 저장합니다(서버로 보내지 않음).
 * - 시연 모드는 다른 데이터베이스 이름을 써서 실제 기록과 완전히 분리합니다.
 * - IndexedDB를 쓸 수 없는 환경(일부 시크릿 창)에서도 앱이 멈추지 않게, 메모리에만 저장하는 대체 경로가 있습니다.
 * ============================================================ */
(function (GO) {
  'use strict';

  var db = null;
  var items = {};      // 국보 id → { id, method, date, photo(Blob|null), prob }
  var badges = {};     // 배지 id('m-…' 미션, 'mapae-…' 마패) → { id, date }
  var urls = {};       // 사진 id → objectURL 캐시
  var persistent = false;

  function dbName(demo) { return demo ? 'gukbomon-go-demo' : 'gukbomon-go'; }

  function openDB(name) {
    return new Promise(function (resolve, reject) {
      if (!('indexedDB' in window)) return reject(new Error('indexedDB 없음'));
      var req;
      try { req = indexedDB.open(name, 1); } catch (e) { return reject(e); }
      req.onupgradeneeded = function () {
        var d = req.result;
        if (!d.objectStoreNames.contains('items')) d.createObjectStore('items', { keyPath: 'id' });
        if (!d.objectStoreNames.contains('badges')) d.createObjectStore('badges', { keyPath: 'id' });
      };
      req.onsuccess = function () { resolve(req.result); };
      req.onerror = function () { reject(req.error); };
      req.onblocked = function () { reject(new Error('blocked')); };
    });
  }

  function readAll(store) {
    return new Promise(function (resolve, reject) {
      var out = [];
      var tx = db.transaction(store, 'readonly');
      var cur = tx.objectStore(store).openCursor();
      cur.onsuccess = function () {
        var c = cur.result;
        if (c) { out.push(c.value); c.continue(); } else resolve(out);
      };
      cur.onerror = function () { reject(cur.error); };
    });
  }

  function putRecord(store, rec) {
    return new Promise(function (resolve) {
      if (!db) return resolve(false);
      try {
        var tx = db.transaction(store, 'readwrite');
        tx.objectStore(store).put(rec);
        tx.oncomplete = function () { resolve(true); };
        tx.onerror = function () { resolve(false); };
        tx.onabort = function () { resolve(false); };
      } catch (e) { resolve(false); }
    });
  }

  function clearStores() {
    return new Promise(function (resolve) {
      if (!db) return resolve();
      try {
        var tx = db.transaction(['items', 'badges'], 'readwrite');
        tx.objectStore('items').clear();
        tx.objectStore('badges').clear();
        tx.oncomplete = function () { resolve(); };
        tx.onerror = function () { resolve(); };
        tx.onabort = function () { resolve(); };
      } catch (e) { resolve(); }
    });
  }

  function revokeUrls() {
    Object.keys(urls).forEach(function (k) { try { URL.revokeObjectURL(urls[k]); } catch (e) { } });
    urls = {};
  }

  var col = {
    /** demo=true면 시연용 저장소를 연다. 기존 연결은 닫고 메모리 목록을 새로 채운다. */
    open: function (demo) {
      revokeUrls();
      if (db) { try { db.close(); } catch (e) { } db = null; }
      items = {}; badges = {};
      return openDB(dbName(demo)).then(function (d) {
        db = d; persistent = true;
        return Promise.all([readAll('items'), readAll('badges')]);
      }).then(function (r) {
        r[0].forEach(function (x) { items[x.id] = x; });
        r[1].forEach(function (x) { badges[x.id] = x; });
      }).catch(function (e) {
        // 저장소를 못 쓰면 메모리에서만 동작 (새로고침하면 사라진다는 점을 화면에 안내)
        console.warn('[collection] IndexedDB 사용 불가 → 메모리 저장으로 대체', e);
        db = null; persistent = false;
      });
    },
    isPersistent: function () { return persistent; },
    list: function () { return Object.keys(items).map(function (k) { return items[k]; }); },
    ids: function () { return Object.keys(items); },
    has: function (id) { return !!items[id]; },
    get: function (id) { return items[id] || null; },
    count: function () { return Object.keys(items).length; },

    /** 수집 기록 추가. rec = { id, method:'photo'|'location', photo:Blob|null, prob } */
    add: function (rec) {
      rec.date = rec.date || new Date().toISOString();
      items[rec.id] = rec;
      if (urls[rec.id]) { try { URL.revokeObjectURL(urls[rec.id]); } catch (e) { } delete urls[rec.id]; }
      return putRecord('items', rec);
    },
    photoUrl: function (id) {
      var r = items[id];
      if (!r || !r.photo) return '';
      if (!urls[id]) { try { urls[id] = URL.createObjectURL(r.photo); } catch (e) { return ''; } }
      return urls[id];
    },

    badgeList: function () { return Object.keys(badges).map(function (k) { return badges[k]; }); },
    hasBadge: function (id) { return !!badges[id]; },
    getBadge: function (id) { return badges[id] || null; },
    addBadge: function (id) {
      var b = { id: id, date: new Date().toISOString() };
      badges[id] = b;
      return putRecord('badges', b);
    },

    /** 현재 저장소(실제 또는 시연)의 기록을 모두 지운다 */
    clear: function () {
      revokeUrls();
      items = {}; badges = {};
      return clearStores();
    }
  };

  GO.collection = col;
})(globalThis.GO = globalThis.GO || {});
