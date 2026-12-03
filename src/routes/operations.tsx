import { createFileRoute } from "@tanstack/react-router";
import { useRef, useState } from "react";
import { Archive, ChevronLeft, ChevronRight, FileSpreadsheet, FileText, Pencil, Search, Trash2, Undo2 } from "lucide-react";
import { MobileShell } from "@/components/MobileShell";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from "@/components/ui/dialog";
import { MONTHS_AR } from "@/data/building";
import { useAppData, dataActions, tenantMonthlyGrid, serviceMonthlyGrid, type Transaction } from "@/store/data";
import { availableYears, openYear, useOpenedYears } from "@/lib/year-options";
import { annualReport, cashEffect, dateParts, reportData, reportYears, tenantYearDue, balanceAfterWithdrawal, withdrawSourceOf } from "@/lib/annual-ledger";
import { exportAnnualExcel, exportReportPDF, transactionLabel } from "@/lib/report-export";
import { recentTransactions } from "@/lib/recent-transactions";

export const Route = createFileRoute("/operations")({
  head: () => ({ meta: [
    { title: "التقارير السنوية والأرصدة — عقاري" },
    { name: "description", content: "كشوف عقاري السنوية للإيجارات المحصلة والمصروفات والأرصدة المرحلة وتصدير PDF وExcel." },
    { property: "og:title", content: "التقارير السنوية والأرصدة — عقاري" },
    { property: "og:description", content: "تقارير مستقلة لكل سنة مع ترحيل الأرصدة وسجل العمليات المالية." },
    { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary" },
  ] }),
  component: ReportsPage,
});
const fmt = (n: number) => n.toLocaleString("en-US", { maximumFractionDigits: 2 });

function ReportsPage() {
  const live = useAppData();
  const [yearChoice, setYearChoice] = useState<number | null>(null);
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState("all");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [editing, setEditing] = useState<Transaction | null>(null);
  const [removing, setRemoving] = useState<Transaction | null>(null);
  const reportRef = useRef<HTMLDivElement>(null);
  const data = reportData(live);
  const year = yearChoice ?? live.currentYear;
  const report = annualReport(year, live);
  const openedYears = useOpenedYears();
  const years = [...new Set([...availableYears(live, openedYears), year])].sort((a, b) => b - a);
  const selectYear = (next: number) => { setYearChoice(next); openYear(next); setQuery(""); setFilter("all"); setError(""); };
  const transactions = recentTransactions(report.transactions, live).filter((tx) => {
    const kind = tx.category === "credit-withdraw" ? "correction" : tx.type;
    const matches = [tx.tenantName, tx.categoryLabel, transactionLabel(tx), tx.note, tx.date].some((value) => value?.toLocaleLowerCase().includes(query.trim().toLocaleLowerCase()));
    return (filter === "all" || kind === filter) && matches;
  });
  const tenants = data.tenants.filter((tenant) => {
    const entry = dateParts(tenant.entryDate), exit = dateParts(tenant.exitDate);
    return (entry && entry.year <= year && (!exit || exit.year >= year)) || report.transactions.some((tx) => tx.tenantId === tenant.id);
  });
  const tenantGrids = tenants.map((tenant) => ({ tenant, months: tenantMonthlyGrid(tenant.id, year, data) }));
  const categories = new Map<string, string>();
  for (const tx of report.transactions) {
    if (tx.type === "expense" && tx.category !== "credit-withdraw") categories.set(tx.category, tx.categoryLabel);
    if (tx.correctionTargetCategory && tx.correctionTargetCategory !== "rent") {
      const original = data.transactions.find((entry) => entry.category === tx.correctionTargetCategory);
      categories.set(tx.correctionTargetCategory, original?.categoryLabel ?? data.services.find((service) => service.id === tx.correctionTargetCategory)?.label ?? "مصروف سابق");
    }
  }
  const expenseGrids = [...categories].map(([id, label]) => ({ label, months: serviceMonthlyGrid(id, year, data) }));
  const tenantTotals = MONTHS_AR.map((_, i) => tenantGrids.reduce((sum, row) => {
    const amount = row.months[i];
    return sum + (typeof amount === "number" ? amount : 0);
  }, 0));
  const remaining = tenantTotals.map((amount, i) => amount - expenseGrids.reduce((sum, row) => sum + (row.months[i] ?? 0), 0));
  const grids = [
    ...tenantGrids.map(({ tenant, months }) => ({ label: tenant.fullName, months })),
    ...expenseGrids,
  ];
  const withdrawals = report.transactions.filter((tx) => tx.category === "credit-withdraw").map((tx) => {
    const src = withdrawSourceOf(tx);
    const name = src?.kind === "tenant" ? `مستأجر: ${data.tenants.find((t) => t.id === src.id)?.fullName ?? tx.tenantName ?? ""}` : `خدمة: ${categories.get(src?.id ?? "") ?? live.services.find((sv) => sv.id === src?.id)?.label ?? ""}`;
    return { tx, source: name, after: balanceAfterWithdrawal(live, tx) };
  });
  const exportFile = async (kind: "pdf" | "excel") => {
    setBusy(true); setError("");
    try {
      if (kind === "excel") await exportAnnualExcel(report, transactions, grids, MONTHS_AR);
      else if (reportRef.current) await exportReportPDF(reportRef.current, year);
    } catch { setError("تعذر تصدير التقرير. حاول مرة أخرى."); }
    finally { setBusy(false); }
  };
  return (
    <MobileShell>
      <header className="bg-gradient-navy text-navy-foreground header-curve px-5 pt-6 pb-8 shadow-elevated">
        <div className="flex items-center justify-between">
          <Button variant="ghost" size="icon" aria-label="السنة السابقة" title="السنة السابقة" disabled={year <= 1900} onClick={() => selectYear(year - 1)}><ChevronRight className="w-5 h-5" /></Button>
          <div className="text-center"><p className="text-xs opacity-75">التقارير</p><h1 className="text-lg font-extrabold">تقرير عام {year}</h1></div>
          <Button variant="ghost" size="icon" aria-label="السنة التالية" title="السنة التالية" disabled={year >= 9999} onClick={() => selectYear(year + 1)}><ChevronLeft className="w-5 h-5" /></Button>
        </div>
      </header>
      <section className="mx-4 -mt-4 relative pb-8 space-y-3">
        <div className="bg-card rounded-2xl shadow-card border border-border p-2 flex items-center gap-2">
          <Archive className="w-4 h-4 text-navy/60 shrink-0" />
          <label className="flex-1 min-w-0 text-center font-bold">
            <span className="sr-only">سنة التقرير</span>
            <select aria-label="سنة التقرير" value={year} onChange={(e) => selectYear(Number(e.target.value))} className="bg-secondary text-secondary-foreground rounded-xl border border-border px-3 py-1.5 w-full text-center text-xs">
              {years.map((option) => <option key={option} value={option}>{option}</option>)}
            </select>
          </label>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <Button variant="outline" className="bg-card rounded-2xl shadow-card h-auto p-3 font-bold text-navy active:scale-95" disabled={busy} onClick={() => exportFile("pdf")}><FileText className="text-crimson w-5 h-5" />تصدير PDF</Button>
          <Button variant="outline" className="bg-card rounded-2xl shadow-card h-auto p-3 font-bold text-navy active:scale-95" disabled={busy} onClick={() => exportFile("excel")}><FileSpreadsheet className="text-success w-5 h-5" />تصدير Excel</Button>
        </div>
        {busy && <p role="status" className="text-sm text-muted-foreground text-center">جاري تجهيز التقرير…</p>}
        {error && <p role="alert" className="text-sm text-crimson">{error}</p>}
        {report.invalid.length > 0 && <p role="alert" className="text-sm text-crimson">توجد {report.invalid.length} عملية بتاريخ أو مبلغ غير صالح؛ محفوظة دون احتسابها في الأرصدة.</p>}
        <div ref={reportRef} className="bg-background text-foreground space-y-4" dir="rtl">
          <h2 className="hidden" data-export-heading="true">تقرير عام {year}</h2>
          <section aria-label="كشف الإيجارات والمصروفات" className="bg-card rounded-2xl shadow-elevated p-2 overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-xs">
                <thead><tr><th className="sticky right-0 z-10 bg-navy text-navy-foreground min-w-[140px] px-3 py-2 text-right border border-navy-deep">الاسم</th>{MONTHS_AR.map((month) => <th key={month} className="bg-navy text-navy-foreground min-w-[78px] px-2 py-2 font-semibold border border-navy-deep">{month}</th>)}</tr></thead>
                <tbody>
                  {tenantGrids.map(({ tenant, months }) => <tr key={tenant.id} className={!tenant.active ? "bg-crimson/5" : ""}><th className={`sticky right-0 z-10 border border-border px-3 py-2 text-right font-semibold ${!tenant.active ? "bg-crimson/15 text-crimson" : "bg-secondary text-navy"}`}>{tenant.fullName}{!tenant.active && " · غادر"}</th>{months.map((amount, i) => <td key={i} className={`border border-border h-10 min-w-[78px] text-xs text-center tabular-nums ${amount === "vacated" ? "bg-crimson text-crimson-foreground font-bold" : typeof amount === "number" && amount !== 0 ? "bg-success-soft text-navy font-semibold" : "bg-card"}`}>{amount === "vacated" ? "غادر" : amount === null || amount === 0 ? "" : fmt(amount)}</td>)}</tr>)}
                  {tenantGrids.length > 0 && <tr><th className="sticky right-0 z-10 bg-navy/90 text-navy-foreground border border-navy-deep px-3 py-2 text-right font-bold">الإجمالي</th>{tenantTotals.map((amount, i) => <td key={i} className="border border-border bg-navy/10 text-navy font-bold text-center tabular-nums min-w-[78px]">{amount > 0 ? fmt(amount) : "-"}</td>)}</tr>}
                  {expenseGrids.map(({ label, months }) => <tr key={label}><th className="sticky right-0 z-10 bg-secondary/70 border border-border px-3 py-2 text-right text-navy font-normal">{label}</th>{months.map((amount, i) => <td key={i} className="border border-border h-10 text-center tabular-nums min-w-[78px]">{amount === null || amount === 0 ? "" : fmt(amount)}</td>)}</tr>)}
                  {tenantGrids.length > 0 && <tr><th className="sticky right-0 z-10 bg-success/90 text-success-foreground border border-success px-3 py-2 text-right font-bold">المتبقي</th>{remaining.map((amount, i) => <td key={i} className="border border-border bg-success-soft text-navy font-bold text-center tabular-nums min-w-[78px]">{amount !== 0 ? fmt(amount) : "-"}</td>)}</tr>}
                  {report.transactions.length === 0 && <tr><td colSpan={13} className="text-center py-6 text-muted-foreground">لا يحتوي تقرير عام {year} على عمليات بعد</td></tr>}
                </tbody>
              </table>
            </div>
          </section>
          <div className="space-y-2" aria-label="ملخص التقرير">
            <SummaryRow label="إجمالي الكشف" value={report.net} />
            <SummaryRow label="رصيد سابق" value={report.previousBalance} />
            {report.credits.length > 0 && <div className="bg-card rounded-2xl border border-border p-3 space-y-1 text-xs" aria-label="عمليات إضافة رصيد">{report.credits.map(({ tx, before, after }) => <p key={tx.id} className="flex flex-wrap justify-between gap-2"><span className="font-bold text-navy">إضافة رصيد · {tx.date.slice(0, 10)}</span><span className="tabular-nums text-muted-foreground">{fmt(before)} <span className="text-success font-bold">+{fmt(tx.amount)}</span> = {fmt(after)} ر.ي</span></p>)}</div>}
            <SummaryRow label="الإجمالي الشامل" value={report.currentBalance} highlight />
          </div>
          <details className="text-sm" data-html2canvas-ignore="true"><summary className="cursor-pointer text-navy font-bold">تفاصيل الحسابات</summary><dl className="mt-2 flex flex-wrap justify-between gap-3 text-xs"><div><dt>الإيرادات المحصلة</dt><dd className="text-success font-bold tabular-nums">{fmt(report.income)} ر.ي</dd></div><div><dt>المصروفات</dt><dd className="text-crimson font-bold tabular-nums">{fmt(report.expenses)} ر.ي</dd></div></dl></details>
          {withdrawals.length > 0 && <section aria-label="عمليات السحب" className="bg-card rounded-2xl shadow-card border border-border p-3 space-y-2">
            <h3 className="font-bold text-navy">عمليات السحب</h3>
            {withdrawals.map(({ tx, source, after }) => <div key={tx.id} className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-secondary/60 px-3 py-2 text-xs">
              <div className="min-w-0 text-right"><p className="font-bold text-navy break-words">{source}</p><p className="text-muted-foreground">{MONTHS_AR[tx.month]} {tx.year} · {tx.date.slice(0, 10)}</p></div>
              <div className="text-left tabular-nums"><p className="font-bold text-crimson">−{fmt(tx.amount)} ر.ي</p><p className="text-muted-foreground">الرصيد بعد السحب: {fmt(after ?? 0)} ر.ي</p></div>
            </div>)}
          </section>}
          <section className="space-y-3">
            <div className="flex items-center justify-between gap-2"><h3 className="font-extrabold text-navy text-sm flex items-center gap-2"><Undo2 className="w-4 h-4 text-crimson" />تراجع عن عملية</h3><span className="text-xs text-muted-foreground">{transactions.length} عملية</span></div>
            <div className="grid grid-cols-[minmax(0,1fr)_auto] gap-2" data-html2canvas-ignore="true">
              <div className="relative"><Search className="absolute right-3 top-3 w-4 h-4 text-muted-foreground" /><Input aria-label="البحث في العمليات" placeholder="البحث في العمليات" className="pr-9" value={query} onChange={(e) => setQuery(e.target.value)} /></div>
              <select aria-label="تصفية العمليات" className="bg-secondary text-secondary-foreground border border-border rounded-lg px-2 text-xs" value={filter} onChange={(e) => setFilter(e.target.value)}><option value="all">الكل</option><option value="income">دخل</option><option value="expense">مصروف</option><option value="correction">تصحيح</option></select>
            </div>
            <div className="space-y-2" aria-label="سجل العمليات">
              {transactions.map((tx) => <div key={tx.id} className="bg-card rounded-2xl border border-border p-3 flex items-center justify-between gap-2">
                <div className="text-right min-w-0 flex-1"><p className="text-sm font-bold text-navy break-words">{transactionLabel(tx)}{tx.tenantName && <span className="text-muted-foreground font-normal"> · {tx.tenantName}</span>}</p><p className="text-[11px] text-muted-foreground mt-1">{tx.date.slice(0, 10)} · {tx.category === "credit-withdraw" ? "تصحيح مبلغ" : tx.type === "income" ? "دخل" : "مصروف"} · <span className={`font-bold tabular-nums ${cashEffect(tx) >= 0 ? "text-success" : "text-crimson"}`}>{cashEffect(tx) >= 0 ? "+" : "−"}{fmt(tx.amount)} ر.ي</span> · مسجلة</p>{tx.note && <p className="text-xs text-muted-foreground mt-1 break-words">{tx.note}</p>}</div>
                <div className="flex gap-1 shrink-0" data-html2canvas-ignore="true"><Button variant="ghost" size="icon" aria-label={`تعديل عملية ${tx.categoryLabel}`} title="تعديل العملية" onClick={() => setEditing(tx)}><Pencil /></Button><Button variant="ghost" size="icon" className="text-crimson bg-crimson/10 rounded-xl" aria-label={`التراجع عن عملية ${tx.categoryLabel}`} title="التراجع عن العملية" onClick={() => setRemoving(tx)}><Trash2 /></Button></div>
              </div>)}
              {transactions.length === 0 && <p className="text-center py-6 text-muted-foreground text-xs">لا توجد عمليات مطابقة</p>}
            </div>
          </section>
        </div>
        {tenants.length > 0 && <section className="space-y-2"><h3 className="font-bold">كشف حساب فردي</h3>{tenants.map((tenant) => {
          const paid = report.transactions.filter((tx) => tx.tenantId === tenant.id && (tx.category === "rent" || tx.category === "credit-withdraw")).reduce((sum, tx) => sum + cashEffect(tx), 0);
          const due = tenantYearDue(tenant, year);
          return <TenantStatement key={tenant.id} name={tenant.fullName} year={year} paid={paid} due={due} transactions={report.transactions.filter((tx) => tx.tenantId === tenant.id)} onError={() => setError("تعذر تصدير كشف المستأجر")} />;
        })}</section>}
      </section>
      {editing && <EditTransaction key={editing.id} transaction={editing} onClose={() => setEditing(null)} />}
      <Dialog open={removing !== null} onOpenChange={(open) => { if (!open) setRemoving(null); }}><DialogContent className="max-w-sm"><DialogHeader><DialogTitle>تأكيد التراجع</DialogTitle><DialogDescription>حذف عملية {removing?.categoryLabel} بقيمة {fmt(removing?.amount ?? 0)} ر.ي من تقرير {year} وإعادة حساب الأرصدة اللاحقة.</DialogDescription></DialogHeader><DialogFooter><Button variant="outline" onClick={() => setRemoving(null)}>إلغاء</Button><Button variant="destructive" onClick={() => { try { if (removing) dataActions.removeTransaction(removing.id); setRemoving(null); } catch { setError("تعذر حفظ التغيير. تحقق من مساحة التخزين."); } }}>حذف العملية</Button></DialogFooter></DialogContent></Dialog>
    </MobileShell>
  );
}

function SummaryRow({ label, value, highlight }: { label: string; value: number; highlight?: boolean }) {
  return <div className={`flex flex-wrap items-center justify-between gap-2 rounded-2xl px-4 py-3 border ${highlight ? "bg-gradient-crimson text-crimson-foreground border-transparent shadow-crimson" : "bg-card border-border shadow-card"}`}>
    <span className={`font-bold ${highlight ? "" : "text-navy"}`}>{label}</span><span className="text-lg font-extrabold tabular-nums break-words">{fmt(value)} <span className="text-xs opacity-80">ر.ي</span></span>
  </div>;
}

function EditTransaction({ transaction, onClose }: { transaction: Transaction; onClose: () => void }) {
  const [amount, setAmount] = useState(String(transaction.amount));
  const [date, setDate] = useState(transaction.date.slice(0, 10));
  const [note, setNote] = useState(transaction.note ?? "");
  const [error, setError] = useState("");
  const save = () => {
    if (!dateParts(date) || Number(amount) <= 0 || !Number.isFinite(Number(amount))) { setError("أدخل تاريخاً صحيحاً ومبلغاً أكبر من صفر"); return; }
    if (dateParts(date)?.year !== transaction.year) { setError("يجب أن يبقى تاريخ العملية ضمن سنة التقرير المحددة"); return; }
    try { dataActions.updateTransaction(transaction.id, { amount: Number(amount), date, note }); onClose(); }
    catch { setError("تعذر حفظ التعديل. تحقق من البيانات ومساحة التخزين."); }
  };
  return <Dialog open onOpenChange={(open) => { if (!open) onClose(); }}><DialogContent className="max-w-sm"><DialogHeader><DialogTitle>تعديل العملية</DialogTitle><DialogDescription>{transaction.tenantName || transaction.categoryLabel} · عام {transaction.year}</DialogDescription></DialogHeader>
    <label className="text-sm space-y-1">المبلغ<Input aria-label="مبلغ العملية" type="number" min="0.01" step="0.01" value={amount} onChange={(e) => setAmount(e.target.value)} /></label>
    <label className="text-sm space-y-1">التاريخ<Input aria-label="تاريخ العملية" type="date" min={`${transaction.year}-01-01`} max={`${transaction.year}-12-31`} value={date} onChange={(e) => setDate(e.target.value)} /></label>
    <label className="text-sm space-y-1">الوصف<Input aria-label="وصف العملية" value={note} onChange={(e) => setNote(e.target.value)} /></label>
    {error && <p role="alert" className="text-sm text-crimson">{error}</p>}<DialogFooter><Button variant="outline" onClick={onClose}>إلغاء</Button><Button onClick={save}>حفظ التعديل</Button></DialogFooter>
  </DialogContent></Dialog>;
}

function TenantStatement({ name, year, paid, due, transactions, onError }: { name: string; year: number; paid: number; due: number; transactions: Transaction[]; onError: () => void }) {
  const ref = useRef<HTMLDivElement>(null);
  const [busy, setBusy] = useState(false);
  return <div className="border border-border rounded-2xl bg-card p-4 space-y-3">
    <div ref={ref} className="bg-card text-card-foreground p-2" dir="rtl"><h4 className="font-bold">{name} · {year}</h4><p className="text-xs mt-1">محصل: {fmt(paid)} · مستحق حتى الآن: {fmt(due)} · متبقي: {fmt(Math.max(0, due - paid))} ر.ي</p><div className="hidden" data-tenant-details="true">{transactions.map((tx) => <p key={tx.id}>{tx.date.slice(0, 10)} · {transactionLabel(tx)} · {fmt(cashEffect(tx))}</p>)}</div></div>
    <Button variant="secondary" size="sm" disabled={busy} onClick={async () => { if (!ref.current) return; setBusy(true); const details = ref.current.querySelector<HTMLElement>("[data-tenant-details]"); details?.classList.remove("hidden"); try { await exportReportPDF(ref.current, year, `tenant-${name}-${year}.pdf`); } catch { onError(); } finally { details?.classList.add("hidden"); setBusy(false); } }}><FileText />كشف PDF</Button>
  </div>;
}
