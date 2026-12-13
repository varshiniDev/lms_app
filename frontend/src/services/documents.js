// Printable PDFs: fee receipt and course certificate (generated in the browser from real records).
import { jsPDF } from "jspdf";
import { BRAND } from "../config/brand";
import { fmtDate, rs } from "../lib/format";

const NAVY = [15, 36, 69];
const ORANGE = [242, 106, 33];

async function logoData() {
  try {
    const blob = await (await fetch(BRAND.logo)).blob();
    return await new Promise((res) => { const r = new FileReader(); r.onload = () => res(r.result); r.onerror = () => res(null); r.readAsDataURL(blob); });
  } catch { return null; }
}

export async function receiptPDF(p) {
  const doc = new jsPDF({ unit: "mm", format: "a5" });
  const W = doc.internal.pageSize.getWidth();
  const logo = await logoData();
  const a = p.academy || {};
  doc.setFillColor(...NAVY); doc.rect(0, 0, W, 4, "F"); doc.setFillColor(...ORANGE); doc.rect(0, 4, W, 1, "F");
  if (logo) doc.addImage(logo, "PNG", 10, 9, 20, 21);
  doc.setFont("helvetica", "bold"); doc.setFontSize(14); doc.setTextColor(...NAVY); doc.text(a.name || BRAND.name, 34, 15);
  doc.setFont("helvetica", "normal"); doc.setFontSize(7.5); doc.setTextColor(90);
  const contact = [a.address, [a.phone, a.email].filter(Boolean).join("  |  "), a.website, a.gstin && `GSTIN: ${a.gstin}`].filter(Boolean);
  contact.forEach((l, i) => doc.text(doc.splitTextToSize(l, W - 46)[0], 34, 20 + i * 3.6));
  doc.setDrawColor(226); doc.line(10, 34, W - 10, 34);
  doc.setFont("helvetica", "bold"); doc.setFontSize(12); doc.setTextColor(...NAVY); doc.text("FEE RECEIPT", 10, 42);
  doc.setFontSize(9); doc.setTextColor(60); doc.text(`Receipt No: ${p.receiptNo}`, W - 10, 42, { align: "right" });
  const rows = [
    ["Date", fmtDate(p.paidOn)], ["Student", `${p.student.name} (${p.student.code})`], ["Phone", p.student.phone || "-"],
    ["Course", p.courseName], ["Batch", p.fee.batchName || "-"], ["Payment mode", p.mode], ["Reference", p.referenceNo || "-"],
  ];
  doc.setFontSize(9);
  rows.forEach(([k, v], i) => { const y = 51 + i * 6.5; doc.setFont("helvetica", "normal"); doc.setTextColor(110); doc.text(k, 10, y); doc.setTextColor(30); doc.setFont("helvetica", "bold"); doc.text(String(v), 45, y); });
  const y0 = 51 + rows.length * 6.5 + 3;
  doc.setFillColor(238, 244, 251); doc.roundedRect(10, y0, W - 20, 30, 2, 2, "F");
  doc.setFont("helvetica", "normal"); doc.setFontSize(9); doc.setTextColor(80);
  doc.text("Amount received", 14, y0 + 8); doc.text("Course fee", 14, y0 + 15); doc.text("Total paid so far", 14, y0 + 21); doc.text("Balance due", 14, y0 + 27);
  doc.setFont("helvetica", "bold"); doc.setTextColor(...NAVY);
  doc.setFontSize(12); doc.text(rs(p.amount), W - 14, y0 + 8, { align: "right" });
  doc.setFontSize(9); doc.setTextColor(40); doc.text(rs(p.fee.totalAmount), W - 14, y0 + 15, { align: "right" }); doc.text(rs(p.fee.paidAmount), W - 14, y0 + 21, { align: "right" });
  doc.setTextColor(...(p.fee.balance > 0 ? ORANGE : [16, 150, 90])); doc.text(rs(p.fee.balance), W - 14, y0 + 27, { align: "right" });
  doc.setFont("helvetica", "normal"); doc.setFontSize(8); doc.setTextColor(110);
  doc.text(`Received by: ${p.receivedByName || "-"}`, 10, y0 + 40);
  doc.text(doc.splitTextToSize(a.receiptFooter || "This is a computer-generated receipt.", W - 20), 10, y0 + 46);
  doc.save(`${p.receiptNo}.pdf`);
}

export async function certificatePDF(c) {
  const doc = new jsPDF({ orientation: "landscape", unit: "mm", format: "a4" });
  const W = doc.internal.pageSize.getWidth(); const H = doc.internal.pageSize.getHeight();
  const logo = await logoData();
  const a = c.academy || {};
  doc.setFillColor(250, 251, 254); doc.rect(0, 0, W, H, "F");
  doc.setDrawColor(...NAVY); doc.setLineWidth(2.2); doc.rect(8, 8, W - 16, H - 16);
  doc.setDrawColor(...ORANGE); doc.setLineWidth(0.6); doc.rect(12, 12, W - 24, H - 24);
  doc.setFillColor(...NAVY); doc.triangle(12, 12, 52, 12, 12, 52, "F");
  doc.setFillColor(...ORANGE); doc.triangle(W - 12, H - 12, W - 52, H - 12, W - 12, H - 52, "F");
  if (logo) doc.addImage(logo, "PNG", W / 2 - 15, 18, 30, 31.5);
  doc.setFont("helvetica", "bold"); doc.setFontSize(30); doc.setTextColor(...NAVY); doc.text("CERTIFICATE", W / 2, 64, { align: "center" });
  doc.setFontSize(12); doc.setTextColor(...ORANGE); doc.text("OF  COMPLETION", W / 2, 72, { align: "center", charSpace: 1.5 });
  doc.setFont("helvetica", "normal"); doc.setFontSize(11); doc.setTextColor(90); doc.text("This is to certify that", W / 2, 86, { align: "center" });
  doc.setFont("times", "bolditalic"); doc.setFontSize(32); doc.setTextColor(25); doc.text(c.studentName, W / 2, 101, { align: "center" });
  doc.setDrawColor(200); doc.setLineWidth(0.3); doc.line(W / 2 - 70, 105, W / 2 + 70, 105);
  doc.setFont("helvetica", "normal"); doc.setFontSize(11); doc.setTextColor(90);
  doc.text(`(${c.studentCode}) has successfully completed the ${c.durationWeeks ? `${c.durationWeeks}-week ` : ""}programme`, W / 2, 115, { align: "center" });
  doc.setFont("helvetica", "bold"); doc.setFontSize(18); doc.setTextColor(...NAVY); doc.text(c.courseName, W / 2, 126, { align: "center" });
  doc.setFont("helvetica", "normal"); doc.setFontSize(10); doc.setTextColor(90);
  const period = c.batchStart ? `${fmtDate(c.batchStart)}${c.batchEnd ? ` to ${fmtDate(c.batchEnd)}` : ""}` : "";
  doc.text([c.batchName ? `Batch: ${c.batchName}${period ? `  (${period})` : ""}` : "", c.grade ? `Grade: ${c.grade}` : ""].filter(Boolean).join("     "), W / 2, 135, { align: "center" });
  const yS = H - 38;
  doc.setDrawColor(150); doc.line(30, yS, 95, yS); doc.line(W - 95, yS, W - 30, yS);
  doc.setFontSize(10); doc.setTextColor(60);
  doc.text(fmtDate(c.issuedOn), 62.5, yS - 3, { align: "center" }); doc.text("Date of issue", 62.5, yS + 5, { align: "center" });
  doc.text(a.certificateSignatory || "Director", W - 62.5, yS + 5, { align: "center" });
  doc.text(a.name || BRAND.name, W - 62.5, yS + 10, { align: "center" });
  doc.setFontSize(8); doc.setTextColor(120);
  doc.text(`Certificate No: ${c.certificateNo}   |   Verify at ${window.location.origin}/verify/${c.verificationCode}`, W / 2, H - 17, { align: "center" });
  doc.save(`${c.certificateNo}.pdf`);
}
