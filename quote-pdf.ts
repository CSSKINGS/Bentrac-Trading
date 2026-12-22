export type QuotePdfInput = {
  reference: string;
  createdAt: string;
  fullName: string;
  organisation: string;
  email: string;
  phone: string;
  deliveryAddress: string;
  province: string;
  items: { name: string; code: string | null; quantity: number; unitPrice: number }[];
};

export function quoteTotal(items: { quantity: number; unitPrice: number }[]) {
  return Math.round(items.reduce((sum, item) => sum + item.quantity * item.unitPrice, 0) * 100) / 100;
}

const money = (value: number) => `R ${value.toLocaleString("en-ZA", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

/** Builds the quotation PDF in the browser from the prices an administrator approved. */
export async function downloadQuotePdf(quote: QuotePdfInput) {
  const { jsPDF } = await import("jspdf");
  const doc = new jsPDF({ unit: "mm", format: "a4" });
  const left = 18;
  const right = 192;
  let y = 22;
  const ensureSpace = (needed: number) => {
    if (y + needed > 280) {
      doc.addPage();
      y = 22;
    }
  };

  doc.setFillColor(18, 60, 122);
  doc.rect(0, 0, 210, 8, "F");
  doc.setFillColor(214, 40, 57);
  doc.rect(0, 8, 210, 1.2, "F");

  doc.setFont("helvetica", "bold").setFontSize(16).setTextColor(18, 60, 122);
  doc.text("BENTRAC TRADING ENTERPRISE", left, y);
  doc.setFont("helvetica", "normal").setFontSize(9).setTextColor(90, 90, 90);
  doc.text("Bushbuckridge, Mpumalanga, South Africa", left, y + 5.5);
  doc.setFont("helvetica", "bold").setFontSize(20).setTextColor(18, 18, 18);
  doc.text("QUOTATION", right, y, { align: "right" });
  doc.setFont("helvetica", "normal").setFontSize(9).setTextColor(90, 90, 90);
  doc.text(`Reference: ${quote.reference}`, right, y + 5.5, { align: "right" });
  doc.text(`Date: ${new Date().toLocaleDateString("en-ZA", { day: "2-digit", month: "long", year: "numeric" })}`, right, y + 10, { align: "right" });
  y += 22;

  doc.setDrawColor(220, 224, 232).line(left, y, right, y);
  y += 8;
  doc.setFont("helvetica", "bold").setFontSize(9).setTextColor(18, 60, 122);
  doc.text("PREPARED FOR", left, y);
  doc.text("DELIVER TO", 110, y);
  y += 5.5;
  doc.setFont("helvetica", "normal").setFontSize(10).setTextColor(18, 18, 18);
  const customer = [quote.organisation, quote.fullName, quote.email, quote.phone];
  const delivery = [...doc.splitTextToSize(quote.deliveryAddress, 80), quote.province];
  customer.forEach((line, index) => doc.text(line, left, y + index * 5));
  delivery.forEach((line: string, index: number) => doc.text(line, 110, y + index * 5));
  y += Math.max(customer.length, delivery.length) * 5 + 8;

  const columns = { item: left + 2, qty: 128, unit: 160, total: right - 2 };
  const header = () => {
    doc.setFillColor(18, 60, 122).rect(left, y, right - left, 8, "F");
    doc.setFont("helvetica", "bold").setFontSize(9).setTextColor(255, 255, 255);
    doc.text("Item", columns.item, y + 5.4);
    doc.text("Qty", columns.qty, y + 5.4, { align: "right" });
    doc.text("Unit price", columns.unit, y + 5.4, { align: "right" });
    doc.text("Amount", columns.total, y + 5.4, { align: "right" });
    y += 8;
  };
  header();
  doc.setFont("helvetica", "normal").setFontSize(9.5).setTextColor(18, 18, 18);
  for (const item of quote.items) {
    const label = item.code ? `${item.name} (${item.code})` : item.name;
    const lines: string[] = doc.splitTextToSize(label, 92);
    const height = lines.length * 4.6 + 4;
    if (y + height > 270) {
      doc.addPage();
      y = 22;
      header();
      doc.setFont("helvetica", "normal").setFontSize(9.5).setTextColor(18, 18, 18);
    }
    doc.text(lines, columns.item, y + 5.2);
    doc.text(String(item.quantity), columns.qty, y + 5.2, { align: "right" });
    doc.text(money(item.unitPrice), columns.unit, y + 5.2, { align: "right" });
    doc.text(money(item.quantity * item.unitPrice), columns.total, y + 5.2, { align: "right" });
    y += height;
    doc.setDrawColor(230, 233, 240).line(left, y, right, y);
  }

  ensureSpace(30);
  y += 8;
  doc.setFont("helvetica", "bold").setFontSize(11).setTextColor(18, 60, 122);
  doc.text("Total", columns.unit, y, { align: "right" });
  doc.text(money(quoteTotal(quote.items)), columns.total, y, { align: "right" });
  y += 14;
  doc.setFont("helvetica", "normal").setFontSize(8.5).setTextColor(110, 110, 110);
  doc.text(doc.splitTextToSize(`Prepared in response to enquiry ${quote.reference}, received ${new Date(quote.createdAt).toLocaleDateString("en-ZA")}. This quotation is not an invoice or a confirmation of order.`, right - left), left, y);

  doc.save(`Quotation-${quote.reference}.pdf`);
}
