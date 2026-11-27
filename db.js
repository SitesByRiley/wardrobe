const open = new Promise((resolve, reject) => {
  const req = indexedDB.open('riley-wardrobe', 2);
  req.onupgradeneeded = () => {
    const db = req.result;
    for (const name of ['items', 'outfits']) {
      if (!db.objectStoreNames.contains(name)) db.createObjectStore(name, { keyPath: 'id' });
    }
  };
  req.onsuccess = () => {
    req.result.onversionchange = () => req.result.close();
    resolve(req.result);
  };
  req.onerror = () => reject(req.error);
  req.onblocked = () => reject(new Error('Close other copies of the app, then reopen it.'));
});

// Resolves only once the transaction has committed, so "saved" really means saved.
async function run(stores, mode, work) {
  const db = await open;
  return new Promise((resolve, reject) => {
    const tx = db.transaction(stores, mode);
    const req = work((name) => tx.objectStore(name));
    tx.oncomplete = () => resolve(req?.result);
    tx.onabort = () => reject(tx.error);
  });
}

export const allItems = () => run('items', 'readonly', (s) => s('items').getAll());
export const saveItem = (item) => run('items', 'readwrite', (s) => { s('items').put(item); });
export const allOutfits = () => run('outfits', 'readonly', (s) => s('outfits').getAll());
export const saveOutfit = (outfit) => run('outfits', 'readwrite', (s) => { s('outfits').put(outfit); });
export const deleteOutfit = (id) => run('outfits', 'readwrite', (s) => { s('outfits').delete(id); });

export const importAll = (items, outfits) => run(['items', 'outfits'], 'readwrite', (s) => {
  items.forEach((i) => s('items').put(i));
  outfits.forEach((o) => s('outfits').put(o));
});

// Also removes saved outfits that used the item, in the same transaction.
export const deleteItem = (id) => run(['items', 'outfits'], 'readwrite', (s) => {
  s('items').delete(id);
  const req = s('outfits').getAll();
  req.onsuccess = () => req.result
    .filter((o) => [o.top, o.bottom, o.shoes].includes(id))
    .forEach((o) => s('outfits').delete(o.id));
});
