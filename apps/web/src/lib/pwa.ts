import { useEffect, useState } from "react";

type ApplyFn = (reloadPage?: boolean) => Promise<void> | void;

let available = false;
let applyFn: ApplyFn | null = null;
const listeners = new Set<() => void>();

function emit() {
  for (const l of listeners) l();
}

export function markSwUpdateAvailable(): void {
  if (available) return;
  available = true;
  emit();
}

export function setApplySwUpdate(fn: ApplyFn): void {
  applyFn = fn;
}

export async function applySwUpdate(): Promise<void> {
  if (applyFn) {
    await applyFn(true);
    return;
  }
  window.location.reload();
}

export function useSwUpdate(): boolean {
  const [ready, setReady] = useState(available);
  useEffect(() => {
    const sync = () => setReady(available);
    sync();
    listeners.add(sync);
    return () => {
      listeners.delete(sync);
    };
  }, []);
  return ready;
}
