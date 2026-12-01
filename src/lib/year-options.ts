import { useSyncExternalStore } from "react";
import type { AppData } from "../store/data";
import { reportYears } from "./annual-ledger";

// Single source (shared with the report selector) for every year picker: ledger years + current year + years opened in the report.
// Opened years are UI-only (no financial records are created to show them).
const KEY = "aqari-opened-years";
const listeners = new Set<() => void>();
let opened: number[] = [];
if (typeof window !== "undefined") {
  try { opened = (JSON.parse(localStorage.getItem(KEY) || "[]") as unknown[]).filter((y): y is number => Number.isInteger(y) && (y as number) >= 1900 && (y as number) <= 9999); } catch { opened = []; }
}

export function openYear(year: number) {
  if (!Number.isInteger(year) || year < 1900 || year > 9999 || opened.includes(year)) return;
  opened = [...opened, year];
  try { localStorage.setItem(KEY, JSON.stringify(opened)); } catch {}
  listeners.forEach((l) => l());
}

export function availableYears(data: AppData, openedYears: number[] = opened, today = new Date()): number[] {
  return [...new Set([...reportYears(data), today.getFullYear(), today.getFullYear() + 1, ...openedYears])].sort((a, b) => b - a);
}

const EMPTY: number[] = [];
export function useOpenedYears(): number[] {
  return useSyncExternalStore((cb) => { listeners.add(cb); return () => listeners.delete(cb); }, () => opened, () => EMPTY);
}
