import type { ProceduralSceneState } from '../procedural/state/sceneState.js';
import type { ExportQaReport } from '../procedural/export/mp4Exporter.js';

export interface ExportedVideoRecord {
  id: string;
  title: string;
  filename: string;
  orientation: '9:16' | '16:9';
  fps?: 24 | 30 | 60;
  mood: string;
  duration: number;
  sizeBytes: number;
  createdAt: number;
  blob: Blob;
  bytes?: ArrayBuffer;
  sceneState?: ProceduralSceneState;
  qaReport?: ExportQaReport;
}

const DB_NAME = 'studio_exported_gallery_v1';
const STORE_NAME = 'videos';

function openGalleryDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB is unavailable'));
      return;
    }
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME, { keyPath: 'id' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error || new Error('Failed to open Gallery DB'));
  });
}

export async function saveExportedVideo(
  input: Omit<ExportedVideoRecord, 'id' | 'createdAt'>
): Promise<ExportedVideoRecord> {
  const bytes = await input.blob.arrayBuffer();
  const record: ExportedVideoRecord = {
    ...input,
    bytes,
    id: `vid_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    createdAt: Date.now(),
  };
  const db = await openGalleryDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    tx.objectStore(STORE_NAME).put(record);
    tx.oncomplete = () => {
      db.close();
      resolve(record);
    };
    tx.onerror = () => {
      db.close();
      reject(tx.error || new Error('Failed to save exported video'));
    };
  });
}

export async function listExportedVideos(): Promise<ExportedVideoRecord[]> {
  const db = await openGalleryDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readonly');
    const req = tx.objectStore(STORE_NAME).getAll();
    req.onsuccess = () => {
      db.close();
      const items = (Array.isArray(req.result) ? req.result : []) as ExportedVideoRecord[];
      items.sort((a, b) => b.createdAt - a.createdAt);
      resolve(items);
    };
    req.onerror = () => {
      db.close();
      reject(req.error || new Error('Failed to list gallery videos'));
    };
  });
}

export async function deleteExportedVideo(id: string): Promise<void> {
  const db = await openGalleryDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    tx.objectStore(STORE_NAME).delete(id);
    tx.oncomplete = () => {
      db.close();
      resolve();
    };
    tx.onerror = () => {
      db.close();
      reject(tx.error || new Error('Failed to delete video'));
    };
  });
}

export async function clearExportedGallery(): Promise<void> {
  const db = await openGalleryDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    tx.objectStore(STORE_NAME).clear();
    tx.oncomplete = () => {
      db.close();
      resolve();
    };
    tx.onerror = () => {
      db.close();
      reject(tx.error || new Error('Failed to clear gallery folder'));
    };
  });
}
