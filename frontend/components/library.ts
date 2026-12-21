import { useSyncExternalStore } from "react";
const key = "storywallah:saved:v1";
let snapshot: string[] = [];
const serverSnapshot: string[] = [];
let persistent = true;
function read() {
  if (persistent) {
    try {
      const value = JSON.parse(localStorage.getItem(key) ?? "[]");
      if (
        Array.isArray(value) &&
        value.every((id) => typeof id === "string") &&
        JSON.stringify(snapshot) !== JSON.stringify(value)
      )
        snapshot = value;
    } catch {
      persistent = false;
    }
  }
  return snapshot;
}
function subscribe(update: () => void) {
  window.addEventListener("storage", update);
  window.addEventListener(key, update);
  return () => {
    window.removeEventListener("storage", update);
    window.removeEventListener(key, update);
  };
}
function toggle(id: string) {
  const old = read();
  snapshot = old.includes(id)
    ? old.filter((item) => item !== id)
    : [...old, id];
  try {
    localStorage.setItem(key, JSON.stringify(snapshot));
  } catch {
    persistent = false;
  }
  window.dispatchEvent(new Event(key));
}
export function useLibrary() {
  const saved = useSyncExternalStore(subscribe, read, () => serverSnapshot);
  return {
    saved,
    toggle,
    persistent: useSyncExternalStore(
      subscribe,
      () => persistent,
      () => true,
    ),
  };
}
