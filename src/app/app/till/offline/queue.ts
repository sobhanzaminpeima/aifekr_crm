import type { OfflineSale } from '@/lib/shop/offline-pricing';

// The key includes the tenant, membership and shift. Never persist customer data,
// authentication tokens or a price list. The browser generates the device identifier.
export type Queue = {
  device: string;
  id: string | null;
  next: number;
  sealed: boolean;
  pending: OfflineSale[];
  lastReceipt?: number;
};
function open() {
  return new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open('aifekr-till', 1);
    request.onupgradeneeded = () => request.result.createObjectStore('shifts');
    request.onsuccess = () => resolve(request.result);
    request.onerror = request.onblocked = () => reject(new Error());
  });
}

/** Allocate a position and persist the entire sale in the same transaction.
 * Concurrent tabs read the latest committed queue. Only completion means 'saved'. */
export async function change(key: string, edit: (state: Queue) => void) {
  const db = await open();
  try {
    return await new Promise<Queue>((resolve, reject) => {
      const tx = db.transaction('shifts', 'readwrite', { durability: 'strict' });
      const store = tx.objectStore('shifts');
      const read = store.get(key);
      tx.onabort = () => reject(new Error());
      read.onsuccess = () => {
        try {
          const state: Queue = read.result ?? {
            device: crypto.randomUUID(),
            id: null,
            next: 1,
            pending: [],
            sealed: false,
          };
          edit(state);
          store.put(state, key);
          tx.oncomplete = () => resolve(state);
        } catch {
          tx.abort();
        }
      };
    });
  } finally {
    db.close();
  }
}

export function requireOpen(q: Queue, id: string) {
  if (q.id !== id || q.sealed) throw new Error();
}
export function enqueue(key: string, id: string, sale: Omit<OfflineSale, 'position'>) {
  return change(key, (q) => {
    requireOpen(q, id);
    q.pending.push({ ...sale, position: q.next++ });
  });
}
export function acknowledge(key: string, ack: { id: string; position: number; number: number }) {
  return change(key, (q) => {
    requireOpen(q, ack.id);
    if (q.pending[0]?.position === ack.position && Number.isSafeInteger(ack.number)) {
      q.pending.shift();
      q.lastReceipt = ack.number;
    } else if (q.pending[0] && q.pending[0].position < ack.position) throw new Error();
  });
}
