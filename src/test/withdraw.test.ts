import { describe, it, expect } from "vitest";
import { annualReport, sourceBalance, balanceAfterWithdrawal } from "../lib/annual-ledger";
import { dataActions, tenantMonthlyGrid, serviceMonthlyGrid, WithdrawError, type AppData, type Transaction } from "../store/data";
const tx = (id: string, category: string, amount: number, date: string, extra: Partial<Transaction> = {}): Transaction => ({ id, type: category === "rent" ? "income" : "expense", category, categoryLabel: category, amount, date, year: +date.slice(0, 4), month: +date.slice(5, 7) - 1, ...extra });
const base = (): AppData => ({ apartments: [], services: [{ id: "plumb", label: "سباكة", iconKey: "Wrench", kind: "expense" }], previousBalance: 0, currentYear: 2026, archives: [], tenants: [{ id: "t", fullName: "علي", monthlyRent: 100000, entryDate: "2026-01-01", apartmentId: "1A", active: true }],
  transactions: [tx("r", "rent", 100000, "2026-12-01", { tenantId: "t" }), tx("p", "plumb", 80000, "2026-12-01")] });
const T = { kind: "tenant" as const, id: "t" }, S = { kind: "service" as const, id: "plumb" };
function load(d: AppData) { dataActions.importData(JSON.stringify(d), false); }
const state = (): AppData => JSON.parse(dataActions.exportData());
describe("withdrawals", () => {
  it("tenant Dec 2026: 100k - 30k = 70k, service untouched", () => {
    load(base()); dataActions.withdrawToTenant({ tenantId: "t", amount: 30000, date: "2026-12-10" });
    const d = state();
    expect(sourceBalance(d, T)).toBe(70000); expect(sourceBalance(d, S)).toBe(80000);
    expect(tenantMonthlyGrid("t", 2026, d)[11]).toBe(70000);
    expect(balanceAfterWithdrawal(d, d.transactions[0])).toBe(70000);
  });
  it("service Dec 2026: 80k - 20k = 60k, tenant untouched", () => {
    load(base()); dataActions.addTransaction({ type: "expense", category: "credit-withdraw", categoryLabel: "x", amount: 20000, date: "2026-12-10", correctionTargetCategory: "plumb" });
    const d = state();
    expect(sourceBalance(d, S)).toBe(60000); expect(sourceBalance(d, T)).toBe(100000);
    expect(serviceMonthlyGrid("plumb", 2026, d)[11]).toBe(60000);
  });
  it("Jan 2027 withdrawals land in 2027 only, once", () => {
    load(base());
    dataActions.withdrawToTenant({ tenantId: "t", amount: 10000, date: "2027-01-05" });
    dataActions.addTransaction({ type: "expense", category: "credit-withdraw", categoryLabel: "x", amount: 5000, date: "2027-01-05", correctionTargetCategory: "plumb" });
    const d = state();
    expect(annualReport(2026, d).transactions.filter((t) => t.category === "credit-withdraw")).toHaveLength(0);
    expect(annualReport(2027, d).transactions.filter((t) => t.category === "credit-withdraw")).toHaveLength(2);
    expect(sourceBalance(d, T, 2026, 11)).toBe(100000); expect(sourceBalance(d, T, 2027, 0)).toBe(90000);
    expect(sourceBalance(d, S, 2027, 0)).toBe(75000);
  });
  it("rejects more than the available balance", () => {
    load(base());
    expect(() => dataActions.withdrawToTenant({ tenantId: "t", amount: 100001, date: "2026-12-10" })).toThrow(WithdrawError);
    expect(() => dataActions.withdrawToTenant({ tenantId: "t", amount: 1000, date: "2026-11-10" })).toThrow(WithdrawError);
    expect(state().transactions).toHaveLength(2);
  });
});
