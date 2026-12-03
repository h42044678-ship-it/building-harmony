import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  clearAppPin,
  getAppLockSnapshot,
  lockApp,
  refreshAppLock,
  setAppPin,
  verifyAppPin,
} from "../lib/app-lock";

function memoryStorage() {
  const map = new Map<string, string>();
  return {
    getItem: (key: string) => (map.has(key) ? (map.get(key) as string) : null),
    setItem: (key: string, value: string) => {
      map.set(key, String(value));
    },
    removeItem: (key: string) => {
      map.delete(key);
    },
  };
}

let local: ReturnType<typeof memoryStorage>;
let session: ReturnType<typeof memoryStorage>;

beforeEach(() => {
  local = memoryStorage();
  session = memoryStorage();
  vi.stubGlobal("localStorage", local);
  vi.stubGlobal("sessionStorage", session);
  lockApp();
  refreshAppLock();
});

describe("app code lock", () => {
  it("opens straight through when no code is set", () => {
    expect(getAppLockSnapshot()).toEqual({ status: "unlocked", hasPin: false });
  });

  it("locks the app when a code is set, and never stores the code itself", async () => {
    await setAppPin("1234");
    expect(getAppLockSnapshot()).toEqual({ status: "locked", hasPin: true });

    const stored = local.getItem("app-pin-hash");
    expect(stored).toMatch(/^[0-9a-f]{64}$/);
    expect(stored).not.toContain("1234");
    expect(local.getItem("app-pin")).toBeNull();
  });

  it("opens only for the right code", async () => {
    await setAppPin("1234");
    expect(await verifyAppPin("9999")).toBe(false);
    expect(getAppLockSnapshot().status).toBe("locked");

    expect(await verifyAppPin("1234")).toBe(true);
    expect(getAppLockSnapshot().status).toBe("unlocked");
    // nothing persistent keeps the app open, so a reload asks for the code again
    expect(local.getItem("app-unlocked")).toBeNull();
    expect(session.getItem("app-unlocked")).toBeNull();
  });

  it("asks again once the app is locked or reopened", async () => {
    await setAppPin("1234");
    await verifyAppPin("1234");
    expect(refreshAppLock().status).toBe("unlocked");

    lockApp();
    expect(getAppLockSnapshot().status).toBe("locked");
  });

  it("asks again on a fresh app open (page reload)", async () => {
    await setAppPin("1234");
    await verifyAppPin("1234");
    expect(getAppLockSnapshot().status).toBe("unlocked");

    vi.resetModules();
    const freshOpen = await import("../lib/app-lock");
    expect(freshOpen.refreshAppLock().status).toBe("locked");
  });

  it("removes the gate when the code is turned off", async () => {
    await setAppPin("1234");
    clearAppPin();
    expect(getAppLockSnapshot()).toEqual({ status: "unlocked", hasPin: false });
    expect(await verifyAppPin("1234")).toBe(false);
  });

  it("still opens for a code saved by an earlier build, then stores only its digest", async () => {
    local.setItem("app-pin", "4321");
    expect(refreshAppLock().status).toBe("locked");

    expect(await verifyAppPin("4321")).toBe(true);
    expect(getAppLockSnapshot().status).toBe("unlocked");
    expect(local.getItem("app-pin")).toBeNull();
    expect(local.getItem("app-pin-hash")).toMatch(/^[0-9a-f]{64}$/);
  });
});
