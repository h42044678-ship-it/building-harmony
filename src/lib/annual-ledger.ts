import type { AppData, Transaction, Tenant } from "../store/data";

export function dateParts(value: unknown): { year: number; month: number } | null {
  if (typeof value !== "string") return null;
  const match = /^(\d{4})-(\d{2})-(\d{2})(?:T.*)?$/.exec(value);
  if (!match) return null;
  const year = Number(match[1]), month = Number(match[2]) - 1, day = Number(match[3]);
  if (year < 1900 || year > 9999 || month < 0 || month > 11 || day < 1) return null;
  const date = new Date(Date.UTC(year, month, day));
  if (date.getUTCFullYear() !== year || date.getUTCMonth() !== month || date.getUTCDate() !== day) return null;
  if (!Number.isFinite(Date.parse(value))) return null;
  return { year, month };
}

// Old archives contain nested copies of previous years. IDs identify an entry,
// not its location; newest live records and explicit overrides always win.
export function ledgerTransactions(data: AppData): Transaction[] {
  const entries = new Map<string, Transaction>();
  const visited = new Set<AppData>();
  function visit(snapshot: AppData) {
    if (visited.has(snapshot)) return;
    visited.add(snapshot);
    for (const archive of [...(snapshot.archives ?? [])].sort((a, b) => a.year - b.year)) visit(archive.data);
    for (const tx of snapshot.transactions ?? []) entries.set(tx.id, tx);
  }
  visit(data);
  for (const tx of data.transactionOverrides ?? []) entries.set(tx.id, tx);
  const deleted = new Set(data.deletedTransactionIds ?? []);
  return [...entries.values()].filter((tx) => !deleted.has(tx.id)).map((tx) => {
    const parts = dateParts(tx.date);
    return parts ? { ...tx, ...parts } : tx;
  });
}

export function cashEffect(tx: Transaction): number {
  if (tx.category === "credit-withdraw") {
    // Service corrections reverse an expense; tenant corrections reverse income.
    return tx.correctionTargetCategory && tx.correctionTargetCategory !== "rent" ? tx.amount : -tx.amount;
  }
  return tx.type === "income" ? tx.amount : -tx.amount;
}

export function reportYears(data: AppData): number[] {
  const years = new Set<number>([data.currentYear]);
  for (const tx of ledgerTransactions(data)) {
    const parts = dateParts(tx.date);
    if (parts) years.add(parts.year);
  }
  for (const archive of data.archives ?? []) if (Number.isInteger(archive.year) && archive.year >= 1900) years.add(archive.year);
  return [...years].filter((year) => Number.isInteger(year) && year >= 1900).sort((a, b) => a - b);
}

function openingAnchor(data: AppData): { year: number; amount: number } {
  let earliest = { year: data.currentYear, amount: data.previousBalance || 0 };
  const visited = new Set<AppData>();
  function visit(snapshot: AppData) {
    if (visited.has(snapshot)) return;
    visited.add(snapshot);
    for (const archive of snapshot.archives ?? []) {
      if (archive.year <= earliest.year) earliest = { year: archive.year, amount: archive.data.previousBalance || 0 };
      visit(archive.data);
    }
  }
  visit(data);
  const firstYear = reportYears(data)[0];
  return { ...earliest, year: Math.min(earliest.year, firstYear ?? earliest.year) };
}

export function annualReport(year: number, data: AppData) {
  const all = ledgerTransactions(data);
  const invalid = all.filter((tx) => !dateParts(tx.date) || !Number.isFinite(tx.amount) || tx.amount < 0);
  const valid = all.filter((tx) => dateParts(tx.date) && Number.isFinite(tx.amount) && tx.amount >= 0);
  const anchor = openingAnchor(data);
  const transactions = valid.filter((tx) => tx.year === year).sort((a, b) => b.date.localeCompare(a.date));
  const carriedBalance = year < anchor.year ? 0 : anchor.amount + valid.filter((tx) => tx.year >= anchor.year && tx.year < year).reduce((sum, tx) => sum + cashEffect(tx), 0);
  // Corrections reduce their original accounting class, never a second expense.
  const cashIncome = transactions.reduce((sum, tx) => sum + (tx.category === "credit-withdraw" ? (tx.correctionTargetCategory && tx.correctionTargetCategory !== "rent" ? 0 : -tx.amount) : tx.type === "income" ? tx.amount : 0), 0);
  const expenses = transactions.reduce((sum, tx) => sum + (tx.category === "credit-withdraw" ? (tx.correctionTargetCategory && tx.correctionTargetCategory !== "rent" ? -tx.amount : 0) : tx.type === "expense" ? tx.amount : 0), 0);
  // Owner "إضافة رصيد" top-ups belong to the owner's previous balance, not the statement or any tenant.
  let running = carriedBalance;
  const credits = transactions.filter((tx) => tx.category === "credit-add").sort((a, b) => a.date.localeCompare(b.date)).map((tx) => {
    const before = running; running += tx.amount;
    return { tx, before, after: running };
  });
  const creditTotal = running - carriedBalance;
  const previousBalance = carriedBalance + creditTotal;
  const income = cashIncome - creditTotal;
  const net = income - expenses;
  return { year, transactions, carriedBalance, credits, previousBalance, income, expenses, net, currentBalance: previousBalance + net, invalid };
}

export function reportData(data: AppData): AppData {
  const tenants = new Map<string, Tenant>();
  function visit(snapshot: AppData) {
    for (const archive of snapshot.archives ?? []) visit(archive.data);
    for (const tenant of snapshot.tenants ?? []) tenants.set(tenant.id, tenant);
  }
  visit(data);
  return { ...data, tenants: [...tenants.values()], transactions: ledgerTransactions(data).filter((tx) => dateParts(tx.date)) };
}

export function tenantYearDue(tenant: Tenant, year: number, today = new Date()): number {
  const entry = dateParts(tenant.entryDate), exit = dateParts(tenant.exitDate);
  if (!entry || entry.year > year || year > today.getFullYear() || (exit && exit.year < year)) return 0;
  const start = entry.year === year ? entry.month : 0;
  const end = Math.min(year === today.getFullYear() ? today.getMonth() : 11, exit?.year === year ? exit.month : 11);
  return Math.max(0, end - start + 1) * tenant.monthlyRent;
}
export type WithdrawSource = { kind: "tenant" | "service"; id: string };
// A withdrawal source's balance: tenant = rent received minus tenant withdrawals;
// service = amounts recorded for it minus service withdrawals. Cumulative to the end of (year, month).
export function sourceBalance(data: AppData, source: WithdrawSource, year = 9999, month = 11, excludeId?: string): number {
  return ledgerTransactions(data).reduce((sum, tx) => {
    if (tx.id === excludeId || !dateParts(tx.date) || tx.year * 12 + tx.month > year * 12 + month) return sum;
    if (source.kind === "tenant") {
      if (tx.tenantId !== source.id) return sum;
      if (tx.category === "rent") return sum + tx.amount;
      if (tx.category === "credit-withdraw" && (!tx.correctionTargetCategory || tx.correctionTargetCategory === "rent")) return sum - tx.amount;
      return sum;
    }
    if (tx.category === source.id && tx.category !== "credit-withdraw") return sum + tx.amount;
    if (tx.category === "credit-withdraw" && tx.correctionTargetCategory === source.id) return sum - tx.amount;
    return sum;
  }, 0);
}

export function withdrawSourceOf(tx: Transaction): WithdrawSource | null {
  if (tx.category !== "credit-withdraw") return null;
  if (tx.correctionTargetCategory && tx.correctionTargetCategory !== "rent") return { kind: "service", id: tx.correctionTargetCategory };
  return tx.tenantId ? { kind: "tenant", id: tx.tenantId } : null;
}

// Balance of the withdrawal's own source right after it (date order, id as tiebreak).
export function balanceAfterWithdrawal(data: AppData, tx: Transaction): number | null {
  const source = withdrawSourceOf(tx);
  if (!source) return null;
  const all = ledgerTransactions(data).filter((t) => dateParts(t.date) && (t.date < tx.date || (t.date === tx.date && t.id <= tx.id)));
  return sourceBalance({ ...data, archives: [], transactionOverrides: [], deletedTransactionIds: [], transactions: all }, source);
}
