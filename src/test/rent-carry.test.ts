import { describe, it, expect } from "vitest";
import { tenantMonthlyGrid, tenantCarryOut, type AppData } from "../store/data";
const tx = (amount: number, year: number, month: number) => ({ id: `${year}-${month}-${amount}`, type: "income" as const, category: "rent", categoryLabel: "", tenantId: "t", amount, date: "", year, month });
const data = (txs: ReturnType<typeof tx>[]): AppData => ({ apartments: [], services: [], previousBalance: 0, currentYear: 2027, archives: [], tenants: [{ id: "t", fullName: "x", monthlyRent: 50000, entryDate: "2026-01-01", apartmentId: "1A", active: true }], transactions: txs });
const fullYear = (y: number) => Array.from({ length: 11 }, (_, m) => tx(50000, y, m));
describe("rent carry across years", () => {
  it("Dec surplus opens next January (spec example: 20k + 100k - 50k = 70k)", () => {
    const d = data([...fullYear(2026), tx(20000, 2026, 10), tx(100000, 2026, 11)]);
    expect(tenantCarryOut("t", 2026, d)).toBe(70000);
    const g = tenantMonthlyGrid("t", 2027, d);
    expect(g[0]).toBe(50000); expect(g[1]).toBe(20000); expect(g[2]).toBe(null);
  });
  it("no surplus or unpaid December carries nothing", () => {
    expect(tenantCarryOut("t", 2026, data(fullYear(2026)))).toBe(0);
    expect(tenantMonthlyGrid("t", 2027, data(fullYear(2026)))[0]).toBe(null);
  });
  it("carry plus a new January payment", () => {
    const d = data([...fullYear(2026), tx(80000, 2026, 11), tx(50000, 2027, 0)]);
    expect(tenantMonthlyGrid("t", 2027, d).slice(0, 3)).toEqual([50000, 30000, null]);
  });
  it("chains over several years without doubling, and is stable on revisit", () => {
    const d = data([...fullYear(2026), tx(200000, 2026, 11)]);
    const first = tenantMonthlyGrid("t", 2026, d);
    expect(tenantMonthlyGrid("t", 2027, d).slice(0, 4)).toEqual([50000, 50000, 50000, null]);
    expect(tenantMonthlyGrid("t", 2026, d)).toEqual(first);
    expect(tenantCarryOut("t", 2027, d)).toBe(0);
  });
});
