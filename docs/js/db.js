/* DawaVani — IndexedDB Profile Store (Onboarding: Name, Language, Age, Note, City+State, Theme) */
(function (global) {
  const DB_NAME = "dawavani_db";
  const DB_VERSION = 1;
  const STORE_NAME = "profile";
  const PROFILE_KEY = "user";

  function openDb() {
    return new Promise((resolve, reject) => {
      if (!("indexedDB" in window)) {
        reject(new Error("IDB_UNSUPPORTED"));
        return;
      }
      const req = indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = (e) => {
        const db = e.target.result;
        if (!db.objectStoreNames.contains(STORE_NAME)) {
          db.createObjectStore(STORE_NAME);
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error || new Error("IDB_OPEN_FAILED"));
    });
  }

  async function getProfile() {
    try {
      const db = await openDb();
      return await new Promise((resolve) => {
        const tx = db.transaction(STORE_NAME, "readonly");
        const store = tx.objectStore(STORE_NAME);
        const req = store.get(PROFILE_KEY);
        req.onsuccess = () => resolve(req.result || null);
        req.onerror = () => resolve(null);
      });
    } catch {
      return null;
    }
  }

  async function saveProfile(profile) {
    const record = {
      name: (profile?.name || "").trim(),
      lang: profile?.lang || "hi",
      age: (profile?.age || "").toString().trim(),
      note: (profile?.note || "").trim(),
      city: (profile?.city || "").trim(),
      state: (profile?.state || "").trim(),
      theme: profile?.theme === "light" ? "light" : "dark",
      onboardedAt: profile?.onboardedAt || new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
    try {
      const db = await openDb();
      await new Promise((resolve, reject) => {
        const tx = db.transaction(STORE_NAME, "readwrite");
        const store = tx.objectStore(STORE_NAME);
        const req = store.put(record, PROFILE_KEY);
        req.onsuccess = () => resolve(true);
        req.onerror = () => reject(req.error);
      });
    } catch { /* ignore */ }
    return record;
  }

  async function clearProfile() {
    try {
      const db = await openDb();
      await new Promise((resolve) => {
        const tx = db.transaction(STORE_NAME, "readwrite");
        tx.objectStore(STORE_NAME).delete(PROFILE_KEY);
        tx.oncomplete = () => resolve(true);
        tx.onerror = () => resolve(false);
      });
    } catch { /* ignore */ }
  }

  global.DawaDB = {
    getProfile,
    saveProfile,
    clearProfile,
  };
})(window);
