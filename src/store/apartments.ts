// Adapter — derives view-model from unified data store
import { useAppData, dataActions, getActiveTenantOfApartment, tenantDue } from "./data";
import type { AppData, Tenant } from "./data";
import { sourceBalance } from "../lib/annual-ledger";

export type ApartmentView = {
  id: string;
  floor: number;
  unit: number;
  status: "paid" | "unpaid" | "vacant";
  tenantFirst?: string;
  tenantLast?: string;
  tenantId?: string;
  monthlyRent: number;
  entryDate?: string;
  paidMonths?: number;
  remainingAmount: number;
  prepaidAmount: number;
  phone?: string;
};

// Prepaid balance from the tenant's actual current money: rent received minus
// tenant-side withdrawals, above the rent due up to today. Never total payments.
export function tenantPrepaidAmount(tenant: Tenant, data: AppData): number {
  const due = tenantDue(tenant, data.transactions);
  const actualPaid = sourceBalance(data, { kind: "tenant", id: tenant.id });
  return Math.max(0, actualPaid - due.totalDue);
}

export function useApartments(): ApartmentView[] {
  const data = useAppData();
  return data.apartments.map((apt) => {
    const tenant = getActiveTenantOfApartment(apt, data.tenants);
    if (!tenant) {
      return { id: apt.id, floor: apt.floor, unit: apt.unit, status: "vacant", monthlyRent: 0, remainingAmount: 0, prepaidAmount: 0 };
    }
    const due = tenantDue(tenant, data.transactions);
    const parts = tenant.fullName.trim().split(/\s+/);
    const first = parts[0] ?? "";
    const last = parts.slice(1).join(" ");
    return {
      id: apt.id,
      floor: apt.floor,
      unit: apt.unit,
      status: due.remaining > 0 ? "unpaid" : "paid",
      tenantFirst: first,
      tenantLast: last,
      tenantId: tenant.id,
      monthlyRent: tenant.monthlyRent,
      entryDate: tenant.entryDate,
      paidMonths: tenant.monthlyRent ? Math.floor(due.paid / tenant.monthlyRent) : 0,
      remainingAmount: due.remaining,
      prepaidAmount: tenantPrepaidAmount(tenant, data),
      phone: tenant.phone,
    };
  });
}

export function exitTenant(tenantId: string) {
  dataActions.exitTenant(tenantId);
}
