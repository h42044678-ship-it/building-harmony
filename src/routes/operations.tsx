import { createFileRoute } from "@tanstack/react-router";
import { useRef, useState } from "react";
import { ChevronLeft, ChevronRight, FileSpreadsheet, FileText, Pencil, Search, Trash2 } from "lucide-react";
import { MobileShell } from "@/components/MobileShell";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from "@/components/ui/dialog";
import { MONTHS_AR } from "@/data/building";
import { useAppData, dataActions, tenantMonthlyGrid, serviceMonthlyGrid, type Transaction } from "@/store/data";
import { annualReport, cashEffect, dateParts, reportData, reportYears, tenantYearDue } from "@/lib/annual-ledger";
import { exportAnnualExcel, exportReportPDF, transactionLabel } from "@/lib/report-export";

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
  const years = [...new Set([...reportYears(live), year])].sort((a, b) => b - a);
  const selectYear = (next: number) => { setYearChoice(next); setQuery(""); setFilter("all"); setError(""); };
  const transactions = report.transactions.filter((tx) => {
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
  const grids = [
    ...tenantGrids.map(({ tenant, months }) => ({ label: tenant.fullName, months })),
    ...expenseGrids,
  ];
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
      <header className="bg-gradient-navy text-navy-foreground header-curve px-5 pt-8 pb-8 text-center shadow-elevated">
        <p className="text-xs opacity-75">عقاري</p><h1 className="text-xl font-extrabold">التقارير السنوية</h1>
      </header>
      <section className="px-4 pt-5 pb-8 space-y-5">
        <div className="flex items-center justify-between gap-2">
          <Button variant="outline" size="icon" title="السنة السابقة" aria-label="السنة السابقة" disabled={year <= 1900} onClick={() => selectYear(year - 1)}><ChevronRight /></Button>
          <label className="flex-1 text-center font-bold">
            <span className="sr-only">سنة التقرير</span>
            <select aria-label="سنة التقرير" value={year} onChange={(e) => selectYear(Number(e.target.value))} className="bg-secondary text-secondary-foreground rounded-lg border border-border px-4 py-2 w-full text-center">
              {years.map((option) => <option key={option} value={option}>تقرير عام {option}</option>)}
            </select>
          </label>
          <Button variant="outline" size="icon" title="السنة التالية" aria-label="السنة التالية" disabled={year >= 9999} onClick={() => selectYear(year + 1)}><ChevronLeft /></Button>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <Button variant="outline" disabled={busy} onClick={() => exportFile("pdf")}><FileText className="text-crimson" />تصدير PDF</Button>
          <Button variant="outline" disabled={busy} onClick={() => exportFile("excel")}><FileSpreadsheet className="text-success" />تصدير Excel</Button>
        </div>
        {busy && <p role="status" className="text-sm text-muted-foreground text-center">جاري تجهيز التقرير…</p>}
        {error && <p role="alert" className="text-sm text-crimson">{error}</p>}
        {report.invalid.length > 0 && <p role="alert" className="text-sm text-crimson">توجد {report.invalid.length} عملية بتاريخ أو مبلغ غير صالح؛ محفوظة دون احتسابها في الأرصدة.</p>}
        <div ref={reportRef} className="bg-background text-foreground space-y-5 p-1" dir="rtl">
          <h2 className="font-extrabold text-center">تقرير عام {year}</h2>
          <div className="grid grid-cols-2 gap-3">
            <Statistic label="الرصيد السابق" value={report.previousBalance} />
            <Statistic label="الإيرادات المحصلة" value={report.income} tone="income" />
            <Statistic label="المصروفات" value={report.expenses} tone="expense" />
            <Statistic label="صافي الحركة المالية" value={report.net} />
            <div className="col-span-2"><Statistic label="الرصيد الحالي · الإجمالي الشامل" value={report.currentBalance} prominent /></div>
          </div>
          {report.transactions.length === 0 ? <p className="py-8 text-center text-muted-foreground">لا يحتوي تقرير عام {year} على عمليات بعد</p> : null}
          <section className="space-y-2">
            <h3 className="font-bold text-sm">كشف الإيجارات والمصروفات</h3>
            <div className="overflow-x-auto border border-border rounded-lg">
              <table className="w-full border-collapse text-xs">
                <thead><tr><th className="sticky right-0 bg-navy text-navy-foreground min-w-36 p-3">الاسم</th>{MONTHS_AR.map((month) => <th key={month} className="bg-navy text-navy-foreground min-w-20 p-2 border border-border">{month}</th>)}</tr></thead>
                <tbody>
                  {tenantGrids.map(({ tenant, months }) => <tr key={tenant.id}><th className="sticky right-0 bg-secondary border border-border p-3 text-right">{tenant.fullName}</th>{months.map((amount, i) => <td key={i} className={`border border-border p-2 text-center tabular-nums ${amount === "vacated" ? "bg-crimson text-crimson-foreground" : typeof amount === "number" ? "bg-success-soft text-foreground" : "bg-card"}`}>{amount === "vacated" ? "غادر" : amount === null ? "—" : fmt(amount)}</td>)}</tr>)}
                  {expenseGrids.map(({ label, months }) => <tr key={label}><th className="sticky right-0 bg-secondary border border-border p-3 text-right">{label}</th>{months.map((amount, i) => <td key={i} className="border border-border p-2 text-center tabular-nums text-crimson">{amount === null ? "—" : fmt(amount)}</td>)}</tr>)}
                  {grids.length === 0 && <tr><td colSpan={13} className="text-center py-6 text-muted-foreground">لا توجد بيانات لهذا العام</td></tr>}
                </tbody>
              </table>
            </div>
          </section>
          <section className="space-y-3">
            <div className="flex items-center justify-between gap-2"><h3 className="font-bold">سجل العمليات</h3><span className="text-xs text-muted-foreground">{transactions.length} عملية</span></div>
            <div className="grid grid-cols-[minmax(0,1fr)_auto] gap-2" data-html2canvas-ignore="true">
              <div className="relative"><Search className="absolute right-3 top-3 w-4 h-4 text-muted-foreground" /><Input aria-label="البحث في العمليات" placeholder="البحث في العمليات" className="pr-9" value={query} onChange={(e) => setQuery(e.target.value)} /></div>
              <select aria-label="تصفية العمليات" className="bg-secondary text-secondary-foreground border border-border rounded-lg px-2 text-xs" value={filter} onChange={(e) => setFilter(e.target.value)}><option value="all">الكل</option><option value="income">دخل</option><option value="expense">مصروف</option><option value="correction">تصحيح</option></select>
            </div>
            <div className="overflow-x-auto border border-border rounded-lg">
              <table className="w-full text-xs border-collapse">
                <thead><tr className="bg-navy text-navy-foreground">{["التاريخ", "المستأجر أو الجهة", "النوع", "الوصف", "المبلغ", "الحالة"].map((label) => <th key={label} className="p-3 text-right whitespace-nowrap">{label}</th>)}<th data-html2canvas-ignore="true" className="p-3">إجراءات</th></tr></thead>
                <tbody>{transactions.map((tx) => <tr key={tx.id} className="border-b border-border">
                  <td className="p-3 whitespace-nowrap tabular-nums">{tx.date.slice(0, 10)}</td>
                  <td className="p-3 min-w-32">{tx.tenantName || tx.categoryLabel.replace(/^سحب رصيد · /, "")}</td>
                  <td className="p-3 whitespace-nowrap">{tx.category === "credit-withdraw" ? "تصحيح مبلغ" : tx.type === "income" ? "دخل" : "مصروف"}</td>
                  <td className="p-3 min-w-36">{transactionLabel(tx)}{tx.note && <span className="block text-muted-foreground mt-1">{tx.note}</span>}</td>
                  <td className={`p-3 whitespace-nowrap font-bold tabular-nums ${cashEffect(tx) >= 0 ? "text-success" : "text-crimson"}`}>{cashEffect(tx) >= 0 ? "+" : "−"}{fmt(tx.amount)}</td>
                  <td className="p-3 whitespace-nowrap">مسجلة</td>
                  <td data-html2canvas-ignore="true"><div className="flex gap-1 px-2"><Button variant="ghost" size="icon" aria-label={`تعديل عملية ${tx.categoryLabel}`} title="تعديل العملية" onClick={() => setEditing(tx)}><Pencil /></Button><Button variant="ghost" size="icon" className="text-crimson" aria-label={`التراجع عن عملية ${tx.categoryLabel}`} title="التراجع عن العملية" onClick={() => setRemoving(tx)}><Trash2 /></Button></div></td>
                </tr>)}{transactions.length === 0 && <tr><td colSpan={7} className="text-center py-6 text-muted-foreground">لا توجد عمليات مطابقة</td></tr>}</tbody>
              </table>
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

function Statistic({ label, value, tone, prominent }: { label: string; value: number; tone?: "income" | "expense"; prominent?: boolean }) {
  return <div className={`rounded-2xl p-4 border border-border ${prominent ? "bg-navy text-navy-foreground" : "bg-card text-card-foreground"}`}>
    <p className="text-xs mb-2">{label}</p><p className={`font-extrabold text-xl tabular-nums break-words ${!prominent && tone === "income" ? "text-success" : !prominent && tone === "expense" ? "text-crimson" : ""}`}>{fmt(value)} <span className="text-xs font-normal">ر.ي</span></p>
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
