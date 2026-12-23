// 저장소: 이 휴대폰의 IndexedDB. 저장 방식을 바꿀 때는 이 파일만 교체한다.
let opening;

function open() {
  opening ??= new Promise((resolve, reject) => {
    const req = indexedDB.open('mood', 1);
    req.onupgradeneeded = () => {
      req.result.createObjectStore('records', { keyPath: 'id' });
      req.result.createObjectStore('settings');
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => { opening = undefined; reject(req.error); };
  });
  return opening;
}

async function run(store, mode, work) {
  const db = await open();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(store, mode);
    const req = work(tx.objectStore(store));
    tx.oncomplete = () => resolve(req?.result);
    tx.onerror = tx.onabort = () => reject(tx.error);
  });
}

export const allRecords = () => run('records', 'readonly', (s) => s.getAll());
export const putRecords = (list) =>
  run('records', 'readwrite', (s) => { list.forEach((r) => s.put(r)); });
export const deleteRecord = (id) => run('records', 'readwrite', (s) => s.delete(id));
export const getSetting = (key) => run('settings', 'readonly', (s) => s.get(key));
export const setSetting = (key, value) =>
  run('settings', 'readwrite', (s) => s.put(value, key));
