import { useSyncExternalStore } from 'react';

// Stands in for the photo storage: photos picked in admin mode stay in this tab, and nothing is sent anywhere.
const STORAGE_KEY = 'playground.uploadedPhotos';
const UPLOAD_MS = 900;
const listeners = new Set<() => void>();

function readStored(): Record<string, string> {
  try {
    return JSON.parse(sessionStorage.getItem(STORAGE_KEY) ?? '{}') as Record<string, string>;
  } catch {
    return {};
  }
}

/** Photos as data addresses, by product id. */
let photos = readStored();

function toDataUrl(photo: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error ?? new Error('Unreadable photo'));
    reader.readAsDataURL(photo);
  });
}

/** Keeps one photo for every size of a product, after a wait like the one of a real upload. */
export async function savePhoto(productIds: readonly string[], photo: Blob): Promise<void> {
  const [address] = await Promise.all([toDataUrl(photo), new Promise((resolve) => setTimeout(resolve, UPLOAD_MS))]);
  photos = { ...photos, ...Object.fromEntries(productIds.map((id) => [id, address])) };
  try {
    sessionStorage.setItem(STORAGE_KEY, JSON.stringify(photos));
  } catch {
    // Over the browser's limit, after some 20 photos: they last until the page reloads.
  }
  listeners.forEach((listener) => listener());
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function useUploadedPhoto(productId: string | undefined): string | null {
  return useSyncExternalStore(subscribe, () => (productId === undefined ? null : (photos[productId] ?? null)));
}
