import { effect, untracked } from "nsh";
const listeners = new Set<(name: string) => void>();
export function listen(fn: (name: string) => void) {
  effect(() => {
    listeners.add(fn);
    return () => {
      listeners.delete(fn);
    };
  });
}
export function command(name: string) {
  for (const fn of [...listeners]) untracked(() => fn(name));
}

import type { Page } from "./domain";
type Navigation = { page?: Page; filter?: string; item?: string; action?: string };
let navigator: ((v: Navigation) => void) | undefined;
export function onNavigate(fn: (v: Navigation) => void) {
  effect(() => {
    navigator = fn;
    return () => {
      if (navigator === fn) navigator = undefined;
    };
  });
}
export function dispatchNavigation(v: Navigation) {
  navigator?.(v);
}
