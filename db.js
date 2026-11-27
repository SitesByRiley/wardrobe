const open = new Promise((resolve, reject) => {
  const req = indexedDB.open('riley-wardrobe', 1);
  req.onupgradeneeded = () => req.result.createObjectStore('items', { keyPath: 'id' });
  req.onsuccess = () => resolve(req.result);
  req.onerror = () => reject(req.error);
});

// Resolves only once the transaction has committed, so "saved" really means saved.
async function run(mode, work) {
  const db = await open;
  return new Promise((resolve, reject) => {
    const tx = db.transaction('items', mode);
    const req = work(tx.objectStore('items'));
    tx.oncomplete = () => resolve(req?.result);
    tx.onabort = () => reject(tx.error);
  });
}

export const allItems = () => run('readonly', (s) => s.getAll());
export const saveItem = (item) => run('readwrite', (s) => { s.put(item); });
export const saveItems = (items) => run('readwrite', (s) => { items.forEach((i) => s.put(i)); });
export const deleteItem = (id) => run('readwrite', (s) => { s.delete(id); });
