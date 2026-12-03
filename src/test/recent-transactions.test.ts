import { describe, expect, it } from "vitest";
import type { AppData, Transaction } from "../store/data";
import { recentTransactions } from "../lib/recent-transactions";

const tx = (id: string, date: string): Transaction => ({ id, date, type: "expense", category: "tax", categoryLabel: "ضريبة العقار", amount: 100, year: 2026, month: 0 });
const data = (transactions: Transaction[]): AppData => ({ transactions, apartments: [], tenants: [], services: [], archives: [], currentYear: 2026, previousBalance: 0 });

describe("report recent operations", () => {
  it("shows the last entered operation first even when backdated", () => {
    const latest = tx("latest", "2026-01-01"), earlier = tx("earlier", "2026-12-01");
    const input = [earlier, latest];
    expect(recentTransactions(input, data([latest, earlier])).map((entry) => entry.id)).toEqual(["latest", "earlier"]);
    expect(input.map((entry) => entry.id)).toEqual(["earlier", "latest"]);
  });
  it("preserves entry order after editing or filtering", () => {
    const latest = tx("latest", "2026-01-01"), middle = tx("middle", "2026-06-01"), oldest = tx("oldest", "2026-12-01");
    expect(recentTransactions([{ ...oldest, date: "2026-12-31" }, latest], data([latest, middle, oldest])).map((entry) => entry.id)).toEqual(["latest", "oldest"]);
  });
  it("uses the saved entry order for archived operations", () => {
    const latest = tx("latest", "2026-01-01"), oldest = tx("oldest", "2026-12-01");
    const live = data([]);
    live.archives = [{ year: 2026, archivedAt: "2027-01-01", data: data([latest, oldest]) }];
    expect(recentTransactions([oldest, latest], live).map((entry) => entry.id)).toEqual(["latest", "oldest"]);
  });
});