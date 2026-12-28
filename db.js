// CF Studio — IndexedDB wrapper owned by the extension's background context.
// Strictly separates irreplaceable user data from rebuildable API cache.
// All problem-scoped keys are namespaced as "<platform>:<problemId>", e.g. "codeforces:1850A".

(() => {
  const DB_NAME = 'cf-studio-db';
  const DB_VERSION = 3;

  const USER_STORES = ['notes', 'drafts', 'bookmarks', 'timeSpent', 'templates', 'themes', 'customTests'];
  const CACHE_STORES = ['problems', 'submissions', 'ratings'];

  let dbPromise = null;

  function openDB() {
    if (dbPromise) return dbPromise;

    dbPromise = new Promise((resolve, reject) => {
      const req = indexedDB.open(DB_NAME, DB_VERSION);

      req.onupgradeneeded = (event) => {
        const db = event.target.result;

        // --- User data stores (never cleared by cache reset) ---
        if (!db.objectStoreNames.contains('notes')) {
          const s = db.createObjectStore('notes', { keyPath: 'id' });
          s.createIndex('platform', 'platform', { unique: false });
          s.createIndex('updatedAt', 'updatedAt', { unique: false });
        }
        if (!db.objectStoreNames.contains('drafts')) {
          const s = db.createObjectStore('drafts', { keyPath: 'id' });
          s.createIndex('platform', 'platform', { unique: false });
          s.createIndex('updatedAt', 'updatedAt', { unique: false });
        }
        if (!db.objectStoreNames.contains('bookmarks')) {
          const s = db.createObjectStore('bookmarks', { keyPath: 'id' });
          s.createIndex('platform', 'platform', { unique: false });
          s.createIndex('status', 'status', { unique: false });
        }
        if (!db.objectStoreNames.contains('timeSpent')) {
          const s = db.createObjectStore('timeSpent', { keyPath: 'id' });
          s.createIndex('platform', 'platform', { unique: false });
        }
        if (!db.objectStoreNames.contains('templates')) {
          db.createObjectStore('templates', { keyPath: 'langKey' });
        }
        if (!db.objectStoreNames.contains('themes')) {
          db.createObjectStore('themes', { keyPath: 'id' });
        }
        if (!db.objectStoreNames.contains('customTests')) {
          const s = db.createObjectStore('customTests', { keyPath: 'id' });
          s.createIndex('platform', 'platform', { unique: false });
        }

        // --- Rebuildable API cache stores ---
        if (!db.objectStoreNames.contains('problems')) {
          const s = db.createObjectStore('problems', { keyPath: 'id' });
          s.createIndex('platform', 'platform', { unique: false });
          s.createIndex('rating', 'rating', { unique: false });
        }
        if (!db.objectStoreNames.contains('submissions')) {
          const s = db.createObjectStore('submissions', { keyPath: 'id' });
          s.createIndex('platform', 'platform', { unique: false });
          s.createIndex('problemKey', 'problemKey', { unique: false });
          s.createIndex('verdict', 'verdict', { unique: false });
          s.createIndex('creationTimeSeconds', 'creationTimeSeconds', { unique: false });
        }
        if (!db.objectStoreNames.contains('ratings')) {
          db.createObjectStore('ratings', { keyPath: 'id' });
        }
      };

      req.onsuccess = () => {
        const db = req.result;
        db.onclose = () => {
          dbPromise = null;
        };
        db.onversionchange = () => {
          db.close();
          dbPromise = null;
        };
        resolve(db);
      };

      req.onerror = () => {
        dbPromise = null;
        reject(req.error || new Error('Failed to open IndexedDB'));
      };
    });

    return dbPromise;
  }

  function reqToPromise(req) {
    return new Promise((resolve, reject) => {
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
  }

  function txDone(tx) {
    return new Promise((resolve, reject) => {
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error || new Error('IndexedDB transaction aborted'));
    });
  }

  async function get(storeName, key) {
    const db = await openDB();
    const tx = db.transaction(storeName, 'readonly');
    const result = await reqToPromise(tx.objectStore(storeName).get(key));
    return result || null;
  }

  async function getAll(storeName) {
    const db = await openDB();
    const tx = db.transaction(storeName, 'readonly');
    const result = await reqToPromise(tx.objectStore(storeName).getAll());
    return Array.isArray(result) ? result : [];
  }

  async function getAllByIndex(storeName, indexName, value) {
    const db = await openDB();
    const tx = db.transaction(storeName, 'readonly');
    const idx = tx.objectStore(storeName).index(indexName);
    const result = await reqToPromise(idx.getAll(value));
    return Array.isArray(result) ? result : [];
  }

  async function put(storeName, record) {
    const db = await openDB();
    const tx = db.transaction(storeName, 'readwrite');
    tx.objectStore(storeName).put(record);
    await txDone(tx);
    return record;
  }

  async function bulkPut(storeName, records) {
    if (!Array.isArray(records) || records.length === 0) return 0;
    const db = await openDB();
    const tx = db.transaction(storeName, 'readwrite');
    const store = tx.objectStore(storeName);
    for (const rec of records) {
      store.put(rec);
    }
    await txDone(tx);
    return records.length;
  }

  async function del(storeName, key) {
    const db = await openDB();
    const tx = db.transaction(storeName, 'readwrite');
    tx.objectStore(storeName).delete(key);
    await txDone(tx);
  }

  async function clearStore(storeName) {
    const db = await openDB();
    const tx = db.transaction(storeName, 'readwrite');
    tx.objectStore(storeName).clear();
    await txDone(tx);
  }

  async function count(storeName) {
    const db = await openDB();
    const tx = db.transaction(storeName, 'readonly');
    return reqToPromise(tx.objectStore(storeName).count());
  }

  async function clearCache() {
    const db = await openDB();
    const tx = db.transaction(CACHE_STORES, 'readwrite');
    for (const name of CACHE_STORES) {
      tx.objectStore(name).clear();
    }
    await txDone(tx);
  }

  async function exportUserData() {
    const data = {};
    for (const name of USER_STORES) {
      data[name] = await getAll(name);
    }
    return {
      schemaVersion: DB_VERSION,
      exportedAt: new Date().toISOString(),
      data
    };
  }

  async function importUserData(payload) {
    if (!payload || typeof payload !== 'object' || !payload.data) {
      throw new Error('Invalid backup file format.');
    }
    const counts = {};
    for (const name of USER_STORES) {
      const records = payload.data[name];
      if (Array.isArray(records)) {
        counts[name] = await bulkPut(name, records);
      } else {
        counts[name] = 0;
      }
    }
    return counts;
  }

  function makeProblemKey(platform, problemId) {
    const p = String(platform || 'codeforces').toLowerCase();
    const id = String(problemId || '').trim();
    return id.includes(':') ? id : `${p}:${id}`;
  }

  globalThis.CFStudioDB = {
    DB_NAME,
    DB_VERSION,
    USER_STORES,
    CACHE_STORES,
    openDB,
    get,
    getAll,
    getAllByIndex,
    put,
    bulkPut,
    del,
    clearStore,
    count,
    clearCache,
    exportUserData,
    importUserData,
    makeProblemKey
  };
})();
