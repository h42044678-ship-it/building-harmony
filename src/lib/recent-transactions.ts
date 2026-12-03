import type { AppData, Transaction } from "../store/data";

// Saved transaction arrays are newest-entry first; accounting dates may be backdated.
export function recentTransactions(transactions: Transaction[], data: AppData): Transaction[] {
  const ranks = new Map<string, number>();
  const visited = new Set<AppData>();
  function visit(snapshot: AppData) {
    if (visited.has(snapshot)) return;
    visited.add(snapshot);
    for (const tx of snapshot.transactions) {
      if (!ranks.has(tx.id)) ranks.set(tx.id, ranks.size);
    }
    for (const archive of [...snapshot.archives].sort((a, b) => b.year - a.year)) visit(archive.data);
  }
  visit(data);
  return [...transactions].sort((a, b) => (ranks.get(a.id) ?? Infinity) - (ranks.get(b.id) ?? Infinity));
}