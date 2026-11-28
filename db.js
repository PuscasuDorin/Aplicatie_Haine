/**
 * Simple IndexedDB wrapper for storing wardrobe items (with images) and outfits locally.
 */
const DB_NAME = 'GarderobaMeaDB';
const DB_VERSION = 1;

const GarderobaDB = (() => {
  let dbPromise = null;

  function open() {
    if (dbPromise) return dbPromise;
    dbPromise = new Promise((resolve, reject) => {
      const request = indexedDB.open(DB_NAME, DB_VERSION);

      request.onupgradeneeded = (event) => {
        const db = event.target.result;
        if (!db.objectStoreNames.contains('clothes')) {
          db.createObjectStore('clothes', { keyPath: 'id' });
        }
        if (!db.objectStoreNames.contains('outfits')) {
          db.createObjectStore('outfits', { keyPath: 'id' });
        }
      };

      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    return dbPromise;
  }

  async function getAll(storeName) {
    const db = await open();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(storeName, 'readonly');
      const store = tx.objectStore(storeName);
      const req = store.getAll();
      req.onsuccess = () => {
        const items = req.result || [];
        items.sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
        resolve(items);
      };
      req.onerror = () => reject(req.error);
    });
  }

  async function put(storeName, item) {
    const db = await open();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(storeName, 'readwrite');
      const store = tx.objectStore(storeName);
      const req = store.put(item);
      req.onsuccess = () => resolve(item);
      req.onerror = () => reject(req.error);
    });
  }

  async function remove(storeName, id) {
    const db = await open();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(storeName, 'readwrite');
      const store = tx.objectStore(storeName);
      const req = store.delete(id);
      req.onsuccess = () => resolve();
      req.onerror = () => reject(req.error);
    });
  }

  return {
    getAllClothes: () => getAll('clothes'),
    saveClothing: (item) => put('clothes', item),
    deleteClothing: (id) => remove('clothes', id),
    getAllOutfits: () => getAll('outfits'),
    saveOutfit: (outfit) => put('outfits', outfit),
    deleteOutfit: (id) => remove('outfits', id),
  };
})();
