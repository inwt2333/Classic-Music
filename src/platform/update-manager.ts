export type UpdateManifest = { version: string; releaseDate?: string; minimumShellVersion?: string; webUrl?: string; notes?: string[] };

declare global {
  interface Window {
    classicMusicNative?: { platform?: string; onUpdateAvailable?: (callback: (manifest: UpdateManifest) => void) => (() => void) | void };
  }
}

const VERSION_KEY = 'classic-music.web-version';
const BASE_URL = import.meta.env.BASE_URL || '/';
const CURRENT_VERSION = import.meta.env.VITE_APP_VERSION || '1.0.0';

export function compareVersions(a: string, b: string) {
  const left = a.split('.').map(Number); const right = b.split('.').map(Number);
  for (let index = 0; index < Math.max(left.length, right.length); index += 1) { const diff = (left[index] || 0) - (right[index] || 0); if (diff) return diff; }
  return 0;
}

export function getCurrentWebVersion() { return CURRENT_VERSION; }

export async function checkForWebUpdate() {
  const url = new URL('update-manifest.json', new URL(BASE_URL, window.location.href));
  url.searchParams.set('t', String(Date.now()));
  const response = await fetch(url, { cache: 'no-store' });
  if (!response.ok) throw new Error('update manifest request failed');
  const manifest = await response.json() as UpdateManifest;
  if (!manifest || typeof manifest.version !== 'string' || !/^\d+\.\d+\.\d+$/.test(manifest.version)) return null;
  return compareVersions(manifest.version, getCurrentWebVersion()) > 0 ? manifest : null;
}

export async function applyWebUpdate(manifest: UpdateManifest) {
  try { localStorage.setItem(VERSION_KEY, manifest.version); } catch { /* private browsing */ }
  if ('serviceWorker' in navigator) { const registrations = await navigator.serviceWorker.getRegistrations(); await Promise.all(registrations.map((registration) => registration.update())); }
  if ('caches' in window) { const names = await caches.keys(); await Promise.all(names.filter((name) => name.startsWith('classic-music-')).map((name) => caches.delete(name))); }
  window.location.reload();
}

export function subscribeToNativeUpdate(callback: (manifest: UpdateManifest) => void) {
  return window.classicMusicNative?.onUpdateAvailable?.(callback) || (() => undefined);
}

export function markCurrentVersion(version: string) { try { localStorage.setItem(VERSION_KEY, version); } catch { /* private browsing */ } }
