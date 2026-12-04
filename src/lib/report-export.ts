import { cashEffect, type annualReport } from "./annual-ledger";
import type { Transaction } from "../store/data";

type Report = ReturnType<typeof annualReport>;
export type ExportGrid = { label: string; months: (number | string | null)[] };

// Resolve theme tokens to sRGB for file formats that do not understand CSS colors.
function color(token: string) {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 1;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("تعذر تجهيز ألوان التقرير");
  ctx.fillStyle = getComputedStyle(document.documentElement).getPropertyValue(token).trim();
  ctx.fillRect(0, 0, 1, 1);
  return [...ctx.getImageData(0, 0, 1, 1).data].slice(0, 3).map((n) => n.toString(16).padStart(2, "0")).join("").toUpperCase();
}

export function transactionLabel(tx: Transaction): string {
  return tx.category === "credit-withdraw" ? "تصحيح مبلغ" : tx.categoryLabel;
}

export async function exportAnnualExcel(report: Report, transactions: Transaction[], grids: ExportGrid[], months: string[]) {
  const XLSX = await import("xlsx-js-style");
  const navy = color("--navy"), paper = color("--card"), ink = color("--foreground"), contrast = color("--navy-foreground"), success = color("--success-soft"), red = color("--crimson");
  const workbook = XLSX.utils.book_new();
  function sheet(name: string, rows: (string | number | null)[][], moneyColumns: number[] = []) {
    const ws = XLSX.utils.aoa_to_sheet(rows);
    rows.forEach((row, r) => row.forEach((value, c) => {
      const address = XLSX.utils.encode_cell({ r, c });
      if (value === null) return;
      const cell = ws[address];
      if (!cell) return;
      cell.s = {
        font: { name: "Cairo", sz: 11, bold: r === 0, color: { rgb: r === 0 ? contrast : typeof value === "number" && value < 0 ? red : ink } },
        fill: { fgColor: { rgb: r === 0 ? navy : typeof value === "number" && value > 0 ? success : paper }, patternType: "solid" },
        alignment: { horizontal: "right", vertical: "center", wrapText: true },
      };
      if (moneyColumns.includes(c) && typeof value === "number") cell.z = "#,##0.00;[Red]-#,##0.00";
    }));
    ws["!cols"] = rows[0]?.map((_, c) => ({ wch: c === 0 ? 28 : 18 })) ?? [];
    ws["!rows"] = rows.map(() => ({ hpt: 28 }));
    XLSX.utils.book_append_sheet(workbook, ws, name);
  }
  sheet(`ملخص ${report.year}`, [["البيان", "المبلغ"], ["الرصيد المرحّل", report.carriedBalance], ...report.credits.map((c) => [`إضافة رصيد ${c.tx.date.slice(0, 10)} (${c.before} ← ${c.after})`, c.tx.amount]), ["الرصيد السابق", report.previousBalance], ["الإيرادات المحصلة", report.income], ["المصروفات", report.expenses], ["صافي الحركة المالية", report.net], ["الرصيد الحالي", report.currentBalance]], [1]);
  sheet(`كشف ${report.year}`, [["الاسم", ...months], ...grids.map((grid) => [grid.label, ...grid.months])], Array.from({ length: 12 }, (_, i) => i + 1));
  sheet(`عمليات ${report.year}`, [["التاريخ", "المستأجر أو الجهة", "نوع العملية", "الوصف", "المبلغ", "الأثر على الرصيد", "الحالة"], ...transactions.map((tx) => [tx.date.slice(0, 10), tx.tenantName || tx.categoryLabel.replace(/^سحب رصيد · /, ""), transactionLabel(tx), tx.note || "—", tx.amount, cashEffect(tx), "مسجلة"])], [4, 5]);
  workbook.Workbook = { Views: [{ RTL: true }] };
  XLSX.writeFile(workbook, `aqari-report-${report.year}.xlsx`);
}

export async function exportReportPDF(node: HTMLElement, year: number, filename = `aqari-report-${year}.pdf`) {
  await document.fonts.ready;
  const [{ default: html2canvas }, { default: jsPDF }] = await Promise.all([import("html2canvas"), import("jspdf")]);
  const capture = node.cloneNode(true) as HTMLElement;
  // Sections marked as export-excluded (e.g. the recent operations log) must leave the page, not just its pixels.
  capture.querySelectorAll<HTMLElement>("[data-html2canvas-ignore]").forEach((element) => { element.style.display = "none"; });
  const originals = [node, ...node.querySelectorAll<HTMLElement>("*")];
  const copies = [capture, ...capture.querySelectorAll<HTMLElement>("*")];
  const canvas = document.createElement("canvas"), ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("تعذر تجهيز التقرير");
  const rgb = (value: string) => {
    ctx.clearRect(0, 0, 1, 1); ctx.fillStyle = value; ctx.fillRect(0, 0, 1, 1);
    const bytes = ctx.getImageData(0, 0, 1, 1).data;
    return `rgba(${bytes[0]},${bytes[1]},${bytes[2]},${(bytes[3] ?? 255) / 255})`;
  };
  originals.forEach((original, i) => {
    const copy = copies[i]; if (!copy) return;
    const style = getComputedStyle(original);
    for (const prop of ["color", "background-color", "border-top-color", "border-right-color", "border-bottom-color", "border-left-color"]) copy.style.setProperty(prop, rgb(style.getPropertyValue(prop)));
    copy.style.boxShadow = "none";
    copy.style.backgroundImage = "none";
    if (original.classList.contains("bg-gradient-crimson")) copy.style.backgroundColor = `#${color("--crimson")}`;
    if (style.position === "sticky") copy.style.position = "static";
    if (style.overflowX === "auto" || style.overflowX === "hidden") copy.style.overflow = "visible";
  });
  capture.style.width = "1280px";
  capture.style.maxWidth = "none";
  capture.style.position = "absolute";
  capture.style.left = "-10000px";
  capture.style.top = "0";
  document.body.append(capture);
  try {
    const image = await html2canvas(capture, {
      scale: 1.5, backgroundColor: `#${color("--card")}`, useCORS: true, windowWidth: 1440,
      onclone: (document) => {
        // html2canvas also parses the document backdrop outside the report.
        for (const root of [document.documentElement, document.body]) root.style.backgroundColor = `#${color("--card")}`;
        const heading = document.querySelector<HTMLElement>("[data-export-heading]");
        if (heading) heading.style.display = "block";
      },
    });
    const doc = new jsPDF({ orientation: "landscape", unit: "pt", format: "a4" });
    const width = doc.internal.pageSize.getWidth() - 40;
    const height = doc.internal.pageSize.getHeight() - 40;
    const ratio = image.width / width;
    const sliceHeight = Math.floor(height * ratio);
    for (let y = 0; y < image.height; y += sliceHeight) {
      if (y > 0) doc.addPage();
      const slice = document.createElement("canvas");
      slice.width = image.width; slice.height = Math.min(sliceHeight, image.height - y);
      const context = slice.getContext("2d"); if (!context) throw new Error("تعذر حفظ صفحة التقرير");
      context.drawImage(image, 0, y, image.width, slice.height, 0, 0, image.width, slice.height);
      doc.addImage(slice.toDataURL("image/png"), "PNG", 20, 20, width, slice.height / ratio);
    }
    doc.save(filename);
  } finally { capture.remove(); }
}