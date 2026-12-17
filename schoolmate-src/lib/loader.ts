"use client";

import { useSyncExternalStore } from "react";

/**
 * Real waits that show the loading screen (the boy running to school).
 * Anything slow calls `showLoader` and `hideLoader` (or `withLoader`). The screen itself
 * (components/LoadingScreen.tsx) keeps him on screen for at least ~1s so he never just flashes.
 */
export type LoaderKind = "signin" | "import";

interface Job {
  id: number;
  kind: LoaderKind;
}

let jobs: Job[] = [];
let nextId = 1;
const listeners = new Set<() => void>();
const EMPTY: Job[] = [];

function emit() {
  listeners.forEach((l) => l());
}

export function showLoader(kind: LoaderKind) {
  const id = nextId++;
  jobs = [...jobs, { id, kind }];
  emit();
  return id;
}

export function hideLoader(id: number) {
  jobs = jobs.filter((j) => j.id !== id);
  emit();
}

export async function withLoader<T>(kind: LoaderKind, fn: () => Promise<T>): Promise<T> {
  const id = showLoader(kind);
  try {
    return await fn();
  } finally {
    hideLoader(id);
  }
}

/** Listen for jobs starting or finishing. Returns the unsubscribe function. */
export function subscribeLoader(l: () => void) {
  listeners.add(l);
  return () => {
    listeners.delete(l);
  };
}

export function currentJobs() {
  return jobs;
}

export function useLoaderJobs() {
  return useSyncExternalStore(
    subscribeLoader,
    () => jobs,
    () => EMPTY
  );
}
