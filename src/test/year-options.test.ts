import { describe, expect, it } from "vitest";
import { availableYears } from "../lib/year-options";
import { annualReport } from "../lib/annual-ledger";
import type { AppData } from "../store/data";

const base: AppData = { apartments: [], tenants: [], services: [], previousBalance: 0, currentYear: 2026, archives: [], transactions: [
  { id: "a", type: "income", category: "rent", categoryLabel: "r", amount: 100, date: "2026-03-01", year: 2026, month: 2 },
  { id: "b", type: "expense", category: "tax", categoryLabel: "t", amount: 30, date: "2027-05-01", year: 2027, month: 4 },
] };
const today = new Date(2026, 11, 1);

describe("shared year options", () => {
  it("includes 2026 and 2027 from data and calendar", () => {
    expect(availableYears(base, [], today)).toEqual([2027, 2026]);
  });
  it("a year opened in the report (2028) appears without creating records", () => {
    expect(availableYears(base, [2028], today)).toEqual([2028, 2027, 2026]);
    expect(base.transactions).toHaveLength(2);
  });
  it("a 2028 entry does not change 2026 or 2027 figures", () => {
    const before = [annualReport(2026, base).net, annualReport(2027, base).net];
    const next = { ...base, transactions: [...base.transactions, { id: "c", type: "expense" as const, category: "tax", categoryLabel: "t", amount: 50, date: "2028-02-01", year: 2028, month: 1 }] };
    expect([annualReport(2026, next).net, annualReport(2027, next).net]).toEqual(before);
    expect(availableYears(next, [], today)).toContain(2028);
  });
});
