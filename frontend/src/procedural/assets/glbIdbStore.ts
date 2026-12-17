const DB_NAME = 'studio_glb_assets_v1';
const STORE_NAME = 'glb_blobs';

function openGlbDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB unavailable'));
      return;
    }
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error || new Error('Failed to open IndexedDB'));
  });
}

export async function saveGlbBlobToIdb(assetId: string, blob: Blob): Promise<string> {
  const db = await openGlbDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    tx.objectStore(STORE_NAME).put(blob, assetId);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error || new Error('Failed to store GLB in IndexedDB'));
  });
  db.close();
  return `idb://${assetId}`;
}

export async function loadGlbBlobFromIdb(modelUrl: string): Promise<Blob | null> {
  if (!modelUrl.startsWith('idb://')) return null;
  const assetId = modelUrl.slice('idb://'.length);
  if (!assetId) return null;
  const db = await openGlbDb();
  const blob = await new Promise<Blob | null>((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readonly');
    const req = tx.objectStore(STORE_NAME).get(assetId);
    req.onsuccess = () => resolve((req.result as Blob) || null);
    req.onerror = () => reject(req.error || new Error('Failed to read GLB from IndexedDB'));
  });
  db.close();
  return blob;
}
