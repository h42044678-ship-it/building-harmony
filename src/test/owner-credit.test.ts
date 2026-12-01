import { describe, it, expect } from "vitest";
import { annualReport } from "../lib/annual-ledger";
import { tenantMonthlyGrid, computeOverallBalance, type AppData } from "../store/data";
const credit = (id: string, amount: number, date: string) => ({ id, type: "income" as const, category: "credit-add", categoryLabel: "إضافة رصيد", amount, date, year: 0, month: 0 });
const base = (txs: ReturnType<typeof credit>[]): AppData => ({ apartments: [], services: [], previousBalance: 30000, currentYear: 2026, archives: [], tenants: [{ id: "t", fullName: "x", monthlyRent: 50000, entryDate: "2026-01-01", apartmentId: "1A", active: true }], transactions: txs });
describe("owner add-credit", () => {
  it("accumulates onto previous balance: 30k + 20k + 10k", () => {
    const r = annualReport(2026, base([credit("a", 20000, "2026-03-01"), credit("b", 10000, "2026-05-01")]));
    expect(r.previousBalance).toBe(60000);
    expect(r.net).toBe(0);
    expect(r.currentBalance).toBe(60000);
    expect(r.credits.map((c) => [c.before, c.after])).toEqual([[30000, 50000], [50000, 60000]]);
  });
  it("carries into next year once, and home balance matches", () => {
    const d = { ...base([credit("a", 20000, "2026-03-01")]), currentYear: 2027 };
    expect(annualReport(2027, d).previousBalance).toBe(50000);
    expect(annualReport(2027, d).credits).toEqual([]);
    expect(computeOverallBalance(d)).toBe(50000);
  });
  it("never touches tenant rent", () => {
    expect(tenantMonthlyGrid("t", 2026, base([credit("a", 20000, "2026-01-01")])).every((v) => v === null)).toBe(true);
  });
});
