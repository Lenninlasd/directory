import { useSyncExternalStore } from 'react';

// Whether the store page shows product photos. Kept in the browser, so a reload keeps the choice.
const STORAGE_KEY = 'playground.productPhotos';
const listeners = new Set<() => void>();

function readStored(): boolean {
  try {
    return localStorage.getItem(STORAGE_KEY) !== 'off';
  } catch {
    return true;
  }
}

let showsPhotos = readStored();

export function setShowsPhotos(next: boolean): void {
  showsPhotos = next;
  try {
    localStorage.setItem(STORAGE_KEY, next ? 'on' : 'off');
  } catch {
    // Storage can be unavailable (private mode); the switch still works until the page reloads.
  }
  listeners.forEach((listener) => listener());
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function useShowsPhotos(): boolean {
  return useSyncExternalStore(subscribe, () => showsPhotos);
}
