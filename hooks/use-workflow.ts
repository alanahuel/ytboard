"use client";

import { useEffect, useSyncExternalStore } from "react";
import type { Workflow } from "@/lib/workflow";

// Caché compartida del flujo de trabajo: una sola petición para toda la app,
// y todos los componentes se actualizan cuando se guarda desde Ajustes.
let current: Workflow | null = null;
let loading: Promise<void> | null = null;
const listeners = new Set<() => void>();

function emit() {
  listeners.forEach((l) => l());
}

export function refreshWorkflow() {
  loading = fetch("/api/workflow", { cache: "no-store" })
    .then((r) => r.json())
    .then((wf: Workflow) => {
      current = wf;
      emit();
    })
    .finally(() => {
      loading = null;
    });
  return loading;
}

export function setWorkflowCache(wf: Workflow) {
  current = wf;
  emit();
}

export function useWorkflow() {
  const wf = useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => current,
    () => null,
  );
  useEffect(() => {
    if (!current && !loading) refreshWorkflow();
  }, []);
  return wf;
}
