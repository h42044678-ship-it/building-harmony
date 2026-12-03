// Local app lock: a numeric PIN gate that hides the app content until it is entered.
// The PIN is stored only as a SHA-256 digest. The unlocked flag lives in memory only,
// so every fresh app open or page reload asks for the code again, while moving between
// screens inside the app does not.

import { useSyncExternalStore } from "react";

const PIN_KEY = "app-pin-hash";
const LEGACY_PIN_KEY = "app-pin";

export type LockStatus = "checking" | "locked" | "unlocked";

export interface LockState {
  status: LockStatus;
  hasPin: boolean;
}

const CHECKING: LockState = { status: "checking", hasPin: false };

let current: LockState = CHECKING;
let unlockedThisOpen = false;
const listeners = new Set<() => void>();

function read(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

function write(key: string, value: string): void {
  try {
    localStorage.setItem(key, value);
  } catch {
    /* storage blocked: the lock simply stays off */
  }
}

function remove(key: string): void {
  try {
    localStorage.removeItem(key);
  } catch {
    /* storage blocked */
  }
}

function pinStored(): boolean {
  return read(PIN_KEY) !== null || read(LEGACY_PIN_KEY) !== null;
}

function unlockedFlag(): boolean {
  return unlockedThisOpen;
}

function fallbackDigest(bytes: Uint8Array): string {
  // FNV-1a over four salted rounds: a stable 32-char digest when WebCrypto is missing.
  let out = "";
  for (let round = 0; round < 4; round++) {
    let h = (0x811c9dc5 ^ (round * 0x01000193)) >>> 0;
    for (const b of bytes) {
      h = (h ^ b) >>> 0;
      h = Math.imul(h, 0x01000193) >>> 0;
      h = (h ^ (h >>> 13)) >>> 0;
    }
    out += h.toString(16).padStart(8, "0");
  }
  return out;
}

async function digestPin(pin: string): Promise<string> {
  const bytes = new TextEncoder().encode(`aqari:${pin}`);
  const subtle = typeof globalThis.crypto !== "undefined" ? globalThis.crypto.subtle : undefined;
  if (subtle) {
    const buffer = await subtle.digest("SHA-256", bytes);
    return Array.from(new Uint8Array(buffer))
      .map((b) => b.toString(16).padStart(2, "0"))
      .join("");
  }
  return fallbackDigest(bytes);
}

/** Recomputes the visible lock state from storage and notifies subscribers. */
export function refreshAppLock(): LockState {
  const hasPin = pinStored();
  const next: LockState = { hasPin, status: !hasPin || unlockedFlag() ? "unlocked" : "locked" };
  if (next.status !== current.status || next.hasPin !== current.hasPin) {
    current = next;
    for (const listener of listeners) listener();
  }
  return current;
}

export function initAppLock(): LockState {
  return refreshAppLock();
}

export function hasAppPin(): boolean {
  return pinStored();
}

export async function setAppPin(pin: string): Promise<void> {
  write(PIN_KEY, await digestPin(pin));
  remove(LEGACY_PIN_KEY);
  refreshAppLock();
}

export function clearAppPin(): void {
  remove(PIN_KEY);
  remove(LEGACY_PIN_KEY);
  refreshAppLock();
}

/** Checks a typed PIN; on success the app is unlocked for this session. */
export async function verifyAppPin(input: string): Promise<boolean> {
  const stored = read(PIN_KEY);
  const legacy = read(LEGACY_PIN_KEY);
  if (!stored && !legacy) return false;

  if (stored) {
    const ok = (await digestPin(input)) === stored;
    if (ok) unlockApp();
    return ok;
  }

  // A raw PIN saved by an earlier build: accept it once, then store only its digest.
  const ok = input === legacy;
  if (ok) {
    await setAppPin(input);
    unlockApp();
  }
  return ok;
}

export function unlockApp(): void {
  unlockedThisOpen = true;
  refreshAppLock();
}

export function lockApp(): void {
  unlockedThisOpen = false;
  refreshAppLock();
}

export function subscribeAppLock(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function getAppLockSnapshot(): LockState {
  return current;
}

export function getAppLockServerSnapshot(): LockState {
  return CHECKING;
}

/** Reactive lock state for components. */
export function useAppLock(): LockState {
  return useSyncExternalStore(subscribeAppLock, getAppLockSnapshot, getAppLockServerSnapshot);
}
