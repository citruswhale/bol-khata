// Offline queue. When the network is down the shopkeeper still speaks the
// entry; we keep the audio (and transcript, if the recogniser produced one)
// in IndexedDB and replay it to the server when the connection returns.
// Entries created this way are marked "pending" until the shopkeeper checks them.

const DB_NAME = 'bolkhata';
const STORE = 'queue';

function open() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE, { keyPath: 'id' });
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function tx(mode, fn) {
  const db = await open();
  return new Promise((resolve, reject) => {
    const t = db.transaction(STORE, mode);
    const store = t.objectStore(STORE);
    const out = fn(store);
    t.oncomplete = () => resolve(out?.result ?? out);
    t.onerror = () => reject(t.error);
  });
}

export async function enqueue(item) {
  const rec = { id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`, status: 'queued', ...item };
  await tx('readwrite', (s) => s.put(rec));
  return rec;
}

export async function listQueue() {
  try {
    return (await tx('readonly', (s) => s.getAll())) || [];
  } catch {
    return [];
  }
}

export async function updateQueued(id, patch) {
  const all = await listQueue();
  const cur = all.find((x) => x.id === id);
  if (!cur) return;
  await tx('readwrite', (s) => s.put({ ...cur, ...patch }));
}

export async function removeQueued(id) {
  await tx('readwrite', (s) => s.delete(id));
}
