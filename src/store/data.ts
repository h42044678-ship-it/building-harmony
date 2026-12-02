import { useSyncExternalStore } from "react";
import { annualReport, dateParts, ledgerTransactions, reportYears, sourceBalance, withdrawSourceOf } from "../lib/annual-ledger";

// ============ Types ============
export type ApartmentStatus = "occupied" | "vacant";

export interface Tenant {
  id: string;
  fullName: string;
  phone?: string;
  monthlyRent: number;
  entryDate: string; // ISO
  exitDate?: string; // ISO when exited
  apartmentId: string;
  active: boolean;
  extraCredit?: number; // credit balance (overpayment) for tenant
}

export interface Apartment {
  id: string;
  floor: number;
  unit: number;
  currentTenantId?: string;
}

export type TxType = "income" | "expense";

export interface Transaction {
  id: string;
  type: TxType;
  category: string; // service id or label
  categoryLabel: string;
  tenantId?: string;
  tenantName?: string;
  amount: number;
  date: string; // ISO
  year: number;
  month: number; // 0-11
  note?: string;
  correctionTargetCategory?: string; // for credit-withdraw: which service id it corrects
}

export interface ServiceDef {
  id: string;
  label: string;
  iconKey: string;
  kind: TxType;
  builtin?: boolean;
}

export interface YearArchive {
  year: number;
  data: AppData;
  archivedAt: string;
}

export interface AppData {
  apartments: Apartment[];
  tenants: Tenant[];
  transactions: Transaction[];
  services: ServiceDef[];
  previousBalance: number; // carry-over from prior years
  currentYear: number;
  archives: YearArchive[];
  transactionOverrides?: Transaction[];
  deletedTransactionIds?: string[];
}

// ============ Defaults ============
const DEFAULT_APARTMENTS: Apartment[] = [
  { id: "3A", floor: 3, unit: 1 },
  { id: "3B", floor: 3, unit: 2 },
  { id: "2A", floor: 2, unit: 1 },
  { id: "2B", floor: 2, unit: 2 },
  { id: "1A", floor: 1, unit: 1 },
  { id: "1B", floor: 1, unit: 2 },
];

export const DEFAULT_SERVICES: ServiceDef[] = [
  { id: "rent", label: "دفع الإيجار", iconKey: "HandCoins", kind: "income", builtin: true },
  { id: "sewage", label: "الصرف الصحي", iconKey: "Droplets", kind: "expense", builtin: true },
  { id: "plumb", label: "السباكة وإصلاحات", iconKey: "Wrench", kind: "expense", builtin: true },
  { id: "tax", label: "ضريبة العقار", iconKey: "Landmark", kind: "expense", builtin: true },
  { id: "broker", label: "أجر سمسار", iconKey: "UserSquare2", kind: "expense", builtin: true },
  { id: "hussein", label: "مسلم بيد حسين", iconKey: "UserCheck", kind: "expense", builtin: true },
];

const INITIAL_DATA: AppData = {
  apartments: DEFAULT_APARTMENTS,
  tenants: [],
  transactions: [],
  services: DEFAULT_SERVICES,
  previousBalance: 0,
  currentYear: new Date().getFullYear(),
  archives: [],
};

const STORAGE_KEY = "aqari-data-v1";

// ============ Persistence ============
function loadFromStorage(): AppData {
  if (typeof window === "undefined") return INITIAL_DATA;
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return INITIAL_DATA;
    const parsed = JSON.parse(raw) as Partial<AppData>;
    return {
      apartments: parsed.apartments?.length ? parsed.apartments : DEFAULT_APARTMENTS,
      tenants: parsed.tenants ?? [],
      transactions: parsed.transactions ?? [],
      services: parsed.services?.length ? parsed.services : DEFAULT_SERVICES,
      previousBalance: parsed.previousBalance ?? 0,
      currentYear: parsed.currentYear ?? new Date().getFullYear(),
      archives: parsed.archives ?? [],
      transactionOverrides: parsed.transactionOverrides ?? [],
      deletedTransactionIds: parsed.deletedTransactionIds ?? [],
    };
  } catch {
    return INITIAL_DATA;
  }
}

let state: AppData = typeof window !== "undefined" ? loadFromStorage() : INITIAL_DATA;
const listeners = new Set<() => void>();

function persist() {
  if (typeof window === "undefined") return;
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch (e) {
    console.error("persist failed", e);
  }
}

function emit(markPending = true) {
  persist();
  listeners.forEach((l) => l());
  if (typeof window !== "undefined") {
    try {
      if (markPending) localStorage.setItem("aqari-pending-sync", "1");
      window.dispatchEvent(new CustomEvent("aqari-data-changed"));
    } catch {}
  }
}

const subscribe = (cb: () => void) => {
  listeners.add(cb);
  return () => listeners.delete(cb);
};

const getSnapshot = () => state;

export function useAppData() {
  return useSyncExternalStore(subscribe, getSnapshot, () => INITIAL_DATA);
}

// ============ Helpers ============
function uid() {
  if (typeof crypto !== "undefined" && crypto.randomUUID) return crypto.randomUUID();
  return Math.random().toString(36).slice(2) + Date.now().toString(36);
}

export function getActiveTenantOfApartment(apt: Apartment, tenants: Tenant[]): Tenant | undefined {
  if (!apt.currentTenantId) return undefined;
  return tenants.find((t) => t.id === apt.currentTenantId && t.active);
}

export function monthsBetween(fromIso: string, toDate: Date = new Date()) {
  const d = new Date(fromIso);
  return Math.max(0, (toDate.getFullYear() - d.getFullYear()) * 12 + (toDate.getMonth() - d.getMonth()) + 1);
}

export function tenantPaidAmount(tenantId: string, txs: Transaction[]) {
  return txs
    .filter((t) => t.tenantId === tenantId && t.category === "rent")
    .reduce((s, t) => s + t.amount, 0);
}




export function tenantDue(tenant: Tenant, txs: Transaction[]) {
  const elapsedMonths = monthsBetween(tenant.entryDate);
  const totalDue = elapsedMonths * tenant.monthlyRent;
  const paid = tenantPaidAmount(tenant.id, txs);
  const remaining = Math.max(0, totalDue - paid);
  return { elapsedMonths, totalDue, paid, remaining };
}

// Preserve the previous complete JSON before every explicit financial change.
function safetyBackup() {
  if (typeof window === "undefined") return;
  const key = "aqari-financial-safety-backups";
  const backups = JSON.parse(localStorage.getItem(key) || "[]") as { at: string; data: AppData }[];
  localStorage.setItem(key, JSON.stringify([{ at: new Date().toISOString(), data: state }, ...backups].slice(0, 5)));
}

export class WithdrawError extends Error { constructor(public available: number) { super(`الرصيد المتاح ${available.toLocaleString("en-US")} ر.ي فقط`); } }
// A withdrawal may never exceed its own source's balance at the chosen month.
function assertWithdrawable(tx: { category: string; tenantId?: string; correctionTargetCategory?: string }, parts: { year: number; month: number }, amount: number, excludeId?: string) {
  const source = withdrawSourceOf(tx as Transaction);
  if (!source) throw new Error("اختر مستأجراً أو خدمة");
  const available = sourceBalance(state, source, parts.year, parts.month, excludeId);
  if (amount > available) throw new WithdrawError(Math.max(0, available));
}

// ============ Mutations ============
export const dataActions = {
  addTenant(input: { fullName: string; phone?: string; monthlyRent: number; entryDate: string; apartmentId: string }) {
    const id = uid();
    const tenant: Tenant = {
      id,
      fullName: input.fullName.trim(),
      phone: input.phone?.trim() || undefined,
      monthlyRent: input.monthlyRent,
      entryDate: input.entryDate,
      apartmentId: input.apartmentId,
      active: true,
      extraCredit: 0,
    };
    state = {
      ...state,
      tenants: [...state.tenants, tenant],
      apartments: state.apartments.map((a) => (a.id === input.apartmentId ? { ...a, currentTenantId: id } : a)),
    };
    emit();
    return tenant;
  },

  exitTenant(tenantId: string) {
    const t = state.tenants.find((x) => x.id === tenantId);
    if (!t) return;
    state = {
      ...state,
      tenants: state.tenants.map((x) => (x.id === tenantId ? { ...x, active: false, exitDate: new Date().toISOString() } : x)),
      apartments: state.apartments.map((a) => (a.id === t.apartmentId ? { ...a, currentTenantId: undefined } : a)),
    };
    emit();
  },

  updateTenant(tenantId: string, patch: { fullName?: string; phone?: string; monthlyRent?: number; entryDate?: string; apartmentId?: string }) {
    const t = state.tenants.find((x) => x.id === tenantId);
    if (!t) return;
    const nextApartmentId = patch.apartmentId ?? t.apartmentId;
    const changingApt = nextApartmentId !== t.apartmentId;
    if (changingApt) {
      const dest = state.apartments.find((a) => a.id === nextApartmentId);
      if (!dest || dest.currentTenantId) return;
    }
    const newName = patch.fullName?.trim();
    state = {
      ...state,
      tenants: state.tenants.map((x) => x.id === tenantId ? {
        ...x,
        fullName: newName || x.fullName,
        phone: patch.phone !== undefined ? (patch.phone.trim() || undefined) : x.phone,
        monthlyRent: patch.monthlyRent ?? x.monthlyRent,
        entryDate: patch.entryDate ?? x.entryDate,
        apartmentId: nextApartmentId,
      } : x),
      apartments: changingApt ? state.apartments.map((a) => {
        if (a.id === t.apartmentId) return { ...a, currentTenantId: undefined };
        if (a.id === nextApartmentId) return { ...a, currentTenantId: tenantId };
        return a;
      }) : state.apartments,
      transactions: newName ? state.transactions.map((tx) => tx.tenantId === tenantId ? { ...tx, tenantName: newName } : tx) : state.transactions,
    };
    emit();
  },



  addService(s: { label: string; iconKey: string; kind: TxType }) {
    const label = s.label.trim();
    // Re-linking: if previous transactions used this label, reuse the same category id
    const existingTx = state.transactions.find((t) => t.categoryLabel === label);
    const id = existingTx ? existingTx.category : uid();
    if (state.services.some((x) => x.id === id || x.label === label)) return;
    const svc: ServiceDef = { id, label, iconKey: s.iconKey, kind: s.kind };
    state = { ...state, services: [...state.services, svc] };
    emit();
    return svc;
  },

  removeService(id: string) {
    // Protect only the rent service. Credit-add isn't a service entry.
    if (id === "rent") return;
    state = { ...state, services: state.services.filter((s) => s.id !== id) };
    emit();
  },

  addTransaction(input: { type: TxType; category: string; categoryLabel: string; amount: number; date?: string; tenantId?: string; note?: string; correctionTargetCategory?: string }) {
    const date = input.date ?? new Date().toISOString();
    const parts = dateParts(date);
    if (!parts) throw new Error("تاريخ العملية غير صالح");
    if (!Number.isFinite(input.amount) || input.amount <= 0) throw new Error("المبلغ غير صالح");
    if (input.category === "credit-withdraw") assertWithdrawable(input, parts, input.amount);
    safetyBackup();
    const tenant = input.tenantId ? state.tenants.find((t) => t.id === input.tenantId) : undefined;
    const tx: Transaction = {
      id: uid(),
      type: input.type,
      category: input.category,
      categoryLabel: input.categoryLabel,
      tenantId: input.tenantId,
      tenantName: tenant?.fullName,
      amount: input.amount,
      date,
      year: parts.year,
      month: parts.month,
      note: input.note,
      correctionTargetCategory: input.correctionTargetCategory,
    };
    state = { ...state, transactions: [tx, ...state.transactions] };
    // handle overpayment credit when paying rent
    if (tx.category === "rent" && tenant) {
      const { totalDue, paid } = tenantDue(tenant, state.transactions);
      if (paid > totalDue) {
        const credit = paid - totalDue;
        state = {
          ...state,
          tenants: state.tenants.map((t) => (t.id === tenant.id ? { ...t, extraCredit: credit } : t)),
        };
      }
    }
    emit();
    return tx;
  },

  updateTransaction(id: string, patch: { amount: number; date: string; note?: string }) {
    const tx = ledgerTransactions(state).find((entry) => entry.id === id);
    const parts = dateParts(patch.date);
    if (!tx || !parts || !Number.isFinite(patch.amount) || patch.amount <= 0) throw new Error("بيانات العملية غير صالحة");
    if (tx.category === "credit-withdraw") assertWithdrawable(tx, parts, patch.amount, id);
    safetyBackup();
    const updated = { ...tx, ...patch, ...parts };
    state = { ...state, transactions: state.transactions.map((entry) => entry.id === id ? updated : entry), transactionOverrides: [...(state.transactionOverrides ?? []).filter((entry) => entry.id !== id), updated] };
    emit();
  },

  removeTransaction(id: string) {
    safetyBackup();
    state = { ...state, transactions: state.transactions.filter((t) => t.id !== id), transactionOverrides: (state.transactionOverrides ?? []).filter((t) => t.id !== id), deletedTransactionIds: [...new Set([...(state.deletedTransactionIds ?? []), id])] };
    emit();
  },

  // Add credit (income, no tenant) — feeds the "previous balance" line for the chosen year
  addCredit(amount: number, note?: string, year?: number) {
    const y = year ?? new Date().getFullYear();
    const date = `${y}-01-01`;
    return this.addTransaction({
      type: "income",
      category: "credit-add",
      categoryLabel: "إضافة رصيد",
      amount,
      note,
      date,
    });
  },

  // Withdraw credit to tenant (expense without showing as service)
  withdrawToTenant(input: { tenantId: string; amount: number; note?: string; date?: string }) {
    const tenant = state.tenants.find((t) => t.id === input.tenantId);
    return this.addTransaction({
      type: "expense",
      category: "credit-withdraw",
      categoryLabel: "سحب رصيد",
      amount: input.amount,
      tenantId: input.tenantId,
      date: input.date,
      note: input.note ?? (tenant ? `سحب لـ ${tenant.fullName}` : undefined),
    });
  },

  startNewYear() {
    safetyBackup();
    // Transactions and the opening anchor stay intact; carry is always derived.
    state = { ...state, currentYear: state.currentYear + 1 };
    emit();
  },

  importData(json: string, markPending = true) {
    const parsed = JSON.parse(json) as AppData;
    if (!parsed || !Array.isArray(parsed.apartments)) throw new Error("ملف غير صالح");
    if (markPending) safetyBackup();
    state = parsed;
    emit(markPending);
  },

  exportData(): string {
    return JSON.stringify(state, null, 2);
  },

  reset() {
    state = INITIAL_DATA;
    emit();
  },
};

// ============ Derivations ============
export function computeYearTotals(year: number, data: AppData = state) {
  const report = annualReport(year, data);
  return { totalIncome: report.income, totalExpense: report.expenses, net: report.net };
}

export function computeOverallBalance(data: AppData = state) {
  const latest = Math.max(data.currentYear, ...reportYears(data));
  return annualReport(latest, data).currentBalance;
}

let carryOutCache = 0;
// Surplus left at the end of a year, which opens the next year's January.
export function tenantCarryOut(tenantId: string, year: number, data: AppData = state): number {
  const tenant = data.tenants.find((t) => t.id === tenantId);
  if (!tenant || new Date(tenant.entryDate).getFullYear() > year) return 0;
  if (tenant.exitDate && new Date(tenant.exitDate).getFullYear() <= year) return 0;
  tenantMonthlyGrid(tenantId, year, data);
  return carryOutCache;
}

// monthly grid for tenant — applies monthly rollforward of overpayments
// within the same year, capped at the agreed monthly rent.
export function tenantMonthlyGrid(tenantId: string, year: number, data: AppData = state): (number | "vacated" | null)[] {
  const tenant = data.tenants.find((t) => t.id === tenantId);
  if (!tenant) return Array(12).fill(null);
  const grid: (number | "vacated" | null)[] = Array(12).fill(null);
  const exitMonth = tenant.exitDate && new Date(tenant.exitDate).getFullYear() === year
    ? new Date(tenant.exitDate).getMonth()
    : null;

  // raw paid per month for this tenant/year (rent income minus credit-withdraw corrections)
  const paid: number[] = Array(12).fill(0);
  data.transactions
    .filter((t) => t.tenantId === tenantId && t.category === "rent" && t.year === year)
    .forEach((t) => { paid[t.month] += t.amount; });
  data.transactions
    .filter((t) => t.tenantId === tenantId && t.category === "credit-withdraw" && t.year === year)
    .forEach((t) => { paid[t.month] -= t.amount; });

  const entryYear = new Date(tenant.entryDate).getFullYear();
  const entryMonth = new Date(tenant.entryDate).getMonth();
  const startMonth = entryYear === year ? entryMonth : 0;
  const endMonth = exitMonth !== null ? exitMonth : 11;
  const rent = tenant.monthlyRent || 0;

  // Opening carry = previous year's end-of-December surplus (derived, never stored).
  let carry = year > entryYear ? tenantCarryOut(tenantId, year - 1, data) : 0;
  for (let m = startMonth; m <= endMonth; m++) {
    const available = carry + paid[m];
    if (rent > 0) {
      const applied = Math.min(available, rent);
      carry = available - applied;
      grid[m] = applied > 0 ? applied : null;
    } else {
      grid[m] = available > 0 ? available : null;
      carry = 0;
    }
  }

  carryOutCache = carry;
  if (exitMonth !== null) {
    for (let i = exitMonth + 1; i < 12; i++) grid[i] = "vacated";
    if (grid[exitMonth] === null) grid[exitMonth] = "vacated";
  }
  return grid;
}

// monthly grid for an expense service (net of credit-withdraw corrections targeting it)
export function serviceMonthlyGrid(serviceId: string, year: number, data: AppData = state): (number | null)[] {
  const totals: number[] = Array(12).fill(0);
  const touched: boolean[] = Array(12).fill(false);
  data.transactions
    .filter((t) => t.category === serviceId && t.year === year)
    .forEach((t) => { totals[t.month] += t.amount; touched[t.month] = true; });
  data.transactions
    .filter((t) => t.category === "credit-withdraw" && t.correctionTargetCategory === serviceId && t.year === year)
    .forEach((t) => { totals[t.month] -= t.amount; touched[t.month] = true; });
  return totals.map((v, i) => (touched[i] ? v : null));
}
