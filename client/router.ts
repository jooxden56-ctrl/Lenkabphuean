import { useSyncExternalStore } from 'react';

const listeners = new Set<() => void>();
const notify = () => listeners.forEach((l) => l());
addEventListener('popstate', notify);

export function go(path: string, replace = false) {
  if (path === location.pathname) return;
  history[replace ? 'replaceState' : 'pushState'](null, '', path);
  scrollTo(0, 0);
  notify();
}
export const usePath = () => useSyncExternalStore(
  (l) => { listeners.add(l); return () => { listeners.delete(l); }; }, () => location.pathname);
