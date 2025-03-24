import type { Invoice } from '@erechnung/einvoice';
import PDFDocument from 'pdfkit';
import { formatCents, formatDate, formatDecimal, type Locale } from './format';

const FONT_REGULAR = require.resolve('dejavu-fonts-ttf/ttf/DejaVuSans.ttf');
const FONT_BOLD = require.resolve('dejavu-fonts-ttf/ttf/DejaVuSans-Bold.ttf');

const COLORS = {
  text: '#1f2328',
  muted: '#5b6169',
  accent: '#1d4ed8',
  rule: '#d8dce1',
  band: '#f4f5f7',
};
const PAGE = { width: 595.28, height: 841.89, margin: 56 };

const UNIT_LABELS: Record<Locale, Record<string, string>> = {
  de: {
    C62: 'Stk.',
    HUR: 'Std.',
    DAY: 'Tag',
    MON: 'Monat',
    KGM: 'kg',
    MTR: 'm',
    LTR: 'l',
    KMT: 'km',
    SET: 'Satz',
    LS: 'pausch.',
  },
  en: {
    C62: 'pc',
    HUR: 'h',
    DAY: 'day',
    MON: 'month',
    KGM: 'kg',
    MTR: 'm',
    LTR: 'l',
    KMT: 'km',
    SET: 'set',
    LS: 'lump sum',
  },
};

const LABELS = {
  de: {
    invoice: 'Rechnung',
    creditNote: 'Gutschrift',
    number: 'Rechnungsnummer',
    creditNumber: 'Gutschriftnummer',
    date: 'Rechnungsdatum',
    deliveryDate: 'Leistungsdatum',
    servicePeriod: 'Leistungszeitraum',
    dueDate: 'Fällig am',
    buyerReference: 'Käuferreferenz / Leitweg-ID',
    order: 'Bestellnummer',
    precedingInvoice: 'Bezug auf Rechnung',
    position: 'Pos.',
    description: 'Beschreibung',
    quantity: 'Menge',
    unitPrice: 'Einzelpreis',
    vat: 'USt.',
    amount: 'Betrag',
    net: 'Nettobetrag',
    vatOn: (rate: string, base: string) => `Umsatzsteuer ${rate} % auf ${base}`,
    noVat: (category: string, base: string) => `${category} – ohne USt. auf ${base}`,
    gross: 'Gesamtbetrag',
    paid: 'Bereits gezahlt',
    due: 'Zahlbetrag',
    payment:
      'Bitte überweisen Sie den Zahlbetrag unter Angabe der Rechnungsnummer auf folgendes Konto:',
    paymentTerms: 'Zahlungsbedingungen',
    vatId: 'USt-IdNr.',
    taxNumber: 'Steuernummer',
    page: (current: number, total: number) => `Seite ${current} von ${total}`,
    eInvoiceNote:
      'Diese Rechnung enthält eingebettete strukturierte Rechnungsdaten (ZUGFeRD / XRechnung).',
  },
  en: {
    invoice: 'Invoice',
    creditNote: 'Credit note',
    number: 'Invoice number',
    creditNumber: 'Credit note number',
    date: 'Invoice date',
    deliveryDate: 'Delivery date',
    servicePeriod: 'Service period',
    dueDate: 'Due date',
    buyerReference: 'Buyer reference / Leitweg-ID',
    order: 'Order number',
    precedingInvoice: 'Refers to invoice',
    position: 'No.',
    description: 'Description',
    quantity: 'Qty',
    unitPrice: 'Unit price',
    vat: 'VAT',
    amount: 'Amount',
    net: 'Net amount',
    vatOn: (rate: string, base: string) => `VAT ${rate} % on ${base}`,
    noVat: (category: string, base: string) => `${category} – no VAT on ${base}`,
    gross: 'Total',
    paid: 'Already paid',
    due: 'Amount due',
    payment: 'Please transfer the amount due to the following account, quoting the invoice number:',
    paymentTerms: 'Payment terms',
    vatId: 'VAT ID',
    taxNumber: 'Tax number',
    page: (current: number, total: number) => `Page ${current} of ${total}`,
    eInvoiceNote: 'This invoice contains embedded structured invoice data (ZUGFeRD / XRechnung).',
  },
};

const CATEGORY_NAMES: Record<string, string> = {
  AE: 'Reverse Charge',
  K: 'Innergemeinschaftliche Lieferung',
  E: 'Steuerbefreit',
  Z: 'Nullsatz',
  O: 'Nicht steuerbar',
  G: 'Ausfuhr',
};

export interface RenderOptions {
  locale?: Locale;
  logo?: Buffer;
  /** Adds a note that structured data is embedded (for the ZUGFeRD variant). */
  embeddedData?: boolean;
}

/**
 * Renders the human-readable invoice as PDF/A-3b with embedded fonts. Everything shown
 * comes from the canonical invoice, so the visual and the structured data cannot differ.
 */
export function renderInvoicePdf(invoice: Invoice, options: RenderOptions = {}): Promise<Buffer> {
  const locale = options.locale ?? 'de';
  const t = LABELS[locale];
  const isCreditNote = invoice.typeCode === '381';
  const money = (amount: number) => formatCents(amount, invoice.currency, locale);
  const title = `${isCreditNote ? t.creditNote : t.invoice} ${invoice.number}`;

  const doc = new PDFDocument({
    size: 'A4',
    margins: { top: PAGE.margin, bottom: PAGE.margin + 40, left: PAGE.margin, right: PAGE.margin },
    pdfVersion: '1.7',
    subset: 'PDF/A-3b',
    tagged: true,
    displayTitle: true,
    lang: locale === 'de' ? 'de-DE' : 'en-GB',
    bufferPages: true,
    info: {
      Title: title,
      Author: invoice.seller.name,
      Subject: title,
      Creator: 'eRechnung Studio',
    },
  });
  doc.registerFont('Regular', FONT_REGULAR);
  doc.registerFont('Bold', FONT_BOLD);

  const chunks: Buffer[] = [];
  doc.on('data', (chunk: Buffer) => chunks.push(chunk));
  const done = new Promise<Buffer>((resolve, reject) => {
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);
  });

  const left = PAGE.margin;
  const right = PAGE.width - PAGE.margin;
  const width = right - left;
  const { seller, buyer } = invoice;

  // Letterhead
  if (options.logo) {
    try {
      doc.image(options.logo, right - 120, PAGE.margin - 8, { fit: [120, 48], align: 'right' });
    } catch {
      // An unreadable logo must not prevent the invoice from being issued.
    }
  }
  doc
    .font('Bold')
    .fontSize(15)
    .fillColor(COLORS.text)
    .text(seller.name, left, PAGE.margin, { width: width - 140 });
  doc.moveTo(left, 104).lineTo(right, 104).lineWidth(1.2).strokeColor(COLORS.accent).stroke();

  // Sender line and recipient (window position of DIN 5008)
  const senderLine = [
    seller.name,
    seller.address.line1,
    [seller.address.postCode, seller.address.city].filter(Boolean).join(' '),
  ]
    .filter(Boolean)
    .join(' · ');
  doc
    .font('Regular')
    .fontSize(7)
    .fillColor(COLORS.muted)
    .text(senderLine, left, 128, { width: 260 });
  const recipient = [
    buyer.name,
    buyer.contact?.name,
    buyer.address.line1,
    buyer.address.line2,
    [buyer.address.postCode, buyer.address.city].filter(Boolean).join(' '),
    buyer.address.countryCode !== seller.address.countryCode
      ? buyer.address.countryCode
      : undefined,
  ].filter((line): line is string => Boolean(line));
  doc
    .font('Regular')
    .fontSize(10)
    .fillColor(COLORS.text)
    .text(recipient.join('\n'), left, 144, { width: 260, lineGap: 2 });

  // Invoice details (right column)
  const details: Array<[string, string]> = [
    [isCreditNote ? t.creditNumber : t.number, invoice.number],
    [t.date, formatDate(invoice.issueDate, locale)],
  ];
  if (invoice.delivery?.actualDeliveryDate)
    details.push([t.deliveryDate, formatDate(invoice.delivery.actualDeliveryDate, locale)]);
  if (invoice.invoicingPeriod) {
    details.push([
      t.servicePeriod,
      `${formatDate(invoice.invoicingPeriod.startDate, locale)} – ${formatDate(invoice.invoicingPeriod.endDate, locale)}`,
    ]);
  }
  if (invoice.dueDate) details.push([t.dueDate, formatDate(invoice.dueDate, locale)]);
  if (invoice.buyerReference) details.push([t.buyerReference, invoice.buyerReference]);
  if (invoice.purchaseOrderReference) details.push([t.order, invoice.purchaseOrderReference]);
  for (const preceding of invoice.precedingInvoices) {
    details.push([
      t.precedingInvoice,
      `${preceding.number}${preceding.issueDate ? ` (${formatDate(preceding.issueDate, locale)})` : ''}`,
    ]);
  }
  if (buyer.vatId) details.push([t.vatId, buyer.vatId]);
  let detailY = 136;
  for (const [label, value] of details) {
    doc
      .font('Regular')
      .fontSize(8)
      .fillColor(COLORS.muted)
      .text(label, 330, detailY, { width: 112 });
    const labelHeight = doc.heightOfString(label, { width: 112 });
    doc
      .font('Regular')
      .fontSize(8.5)
      .fillColor(COLORS.text)
      .text(value, 444, detailY, { width: right - 444, align: 'right' });
    const valueHeight = doc.heightOfString(value, { width: right - 444 });
    detailY += Math.max(labelHeight, valueHeight, 11) + 3;
  }

  // Title and notes
  let y = Math.max(250, detailY + 20);
  doc
    .font('Bold')
    .fontSize(16)
    .fillColor(COLORS.text)
    .text(isCreditNote ? t.creditNote : t.invoice, left, y);
  y = doc.y + 6;
  for (const note of invoice.notes) {
    doc.font('Regular').fontSize(9).fillColor(COLORS.text).text(note.text, left, y, { width });
    y = doc.y + 4;
  }
  y += 10;

  // Line items
  const columns = [
    { key: 'pos', label: t.position, x: left, width: 28, align: 'left' as const },
    { key: 'desc', label: t.description, x: left + 30, width: 200, align: 'left' as const },
    { key: 'qty', label: t.quantity, x: left + 232, width: 70, align: 'right' as const },
    { key: 'price', label: t.unitPrice, x: left + 304, width: 72, align: 'right' as const },
    { key: 'vat', label: t.vat, x: left + 378, width: 36, align: 'right' as const },
    { key: 'amount', label: t.amount, x: left + 416, width: width - 416, align: 'right' as const },
  ];
  const drawHeader = (top: number): number => {
    doc.rect(left, top, width, 18).fill(COLORS.band);
    for (const column of columns) {
      doc
        .font('Bold')
        .fontSize(8)
        .fillColor(COLORS.muted)
        .text(column.label, column.x + 2, top + 5, {
          width: column.width - 4,
          align: column.align,
        });
    }
    return top + 22;
  };
  const bottomLimit = PAGE.height - PAGE.margin - 60;
  y = drawHeader(y);
  invoice.lines.forEach((line, index) => {
    const description = [line.item.name, line.item.description].filter(Boolean).join('\n');
    doc.font('Regular').fontSize(8.5);
    const rowHeight = Math.max(doc.heightOfString(description, { width: 196 }), 11) + 6;
    if (y + rowHeight > bottomLimit) {
      doc.addPage();
      y = drawHeader(PAGE.margin);
    }
    const unit = UNIT_LABELS[locale][line.unitCode] ?? line.unitCode;
    const cells: Record<string, string> = {
      pos: String(index + 1),
      desc: description,
      qty: `${formatDecimal(line.quantity, locale)} ${unit}`,
      price: formatCents(0, invoice.currency, locale).replace(
        /[\d.,]+/,
        formatDecimal(line.price.netPrice, locale),
      ),
      vat:
        line.vat.rate !== undefined && ['S', 'Z'].includes(line.vat.category)
          ? `${formatDecimal(line.vat.rate, locale)} %`
          : line.vat.category,
      amount: money(line.netAmount.amount),
    };
    for (const column of columns) {
      doc
        .font(column.key === 'desc' ? 'Regular' : 'Regular')
        .fontSize(8.5)
        .fillColor(COLORS.text)
        .text(cells[column.key] ?? '', column.x + 2, y, {
          width: column.width - 4,
          align: column.align,
        });
    }
    y += rowHeight;
    doc
      .moveTo(left, y - 3)
      .lineTo(right, y - 3)
      .lineWidth(0.5)
      .strokeColor(COLORS.rule)
      .stroke();
  });

  // Totals
  const totalsRows: Array<{ label: string; value: string; bold?: boolean }> = [
    { label: t.net, value: money(invoice.totals.totalWithoutVat.amount) },
  ];
  for (const entry of invoice.vatBreakdown) {
    const base = money(entry.taxableAmount.amount);
    totalsRows.push({
      label:
        ['S', 'Z'].includes(entry.category) && entry.rate !== undefined
          ? t.vatOn(formatDecimal(entry.rate, locale), base)
          : t.noVat(CATEGORY_NAMES[entry.category] ?? entry.category, base),
      value: money(entry.taxAmount.amount),
    });
  }
  totalsRows.push({ label: t.gross, value: money(invoice.totals.totalWithVat.amount), bold: true });
  if (invoice.totals.paidAmount && invoice.totals.paidAmount.amount !== 0) {
    totalsRows.push({ label: t.paid, value: money(-invoice.totals.paidAmount.amount) });
    totalsRows.push({ label: t.due, value: money(invoice.totals.amountDue.amount), bold: true });
  }
  if (y + totalsRows.length * 16 + 20 > bottomLimit) {
    doc.addPage();
    y = PAGE.margin;
  }
  y += 8;
  for (const row of totalsRows) {
    doc
      .font(row.bold ? 'Bold' : 'Regular')
      .fontSize(row.bold ? 10 : 8.5)
      .fillColor(COLORS.text);
    doc.text(row.label, left + 230, y, { width: 190, align: 'right' });
    doc.text(row.value, left + 416, y, { width: width - 416, align: 'right' });
    y += row.bold ? 18 : 14;
  }

  // Exemption reasons, payment terms and bank details
  y += 10;
  const blocks: string[] = [];
  for (const entry of invoice.vatBreakdown) {
    if (entry.exemptionReason) blocks.push(entry.exemptionReason);
  }
  if (invoice.paymentTerms) blocks.push(`${t.paymentTerms}: ${invoice.paymentTerms}`);
  const transfer = invoice.payment?.creditTransfers[0];
  if (transfer && invoice.totals.amountDue.amount > 0) {
    blocks.push(
      `${t.payment}\n${transfer.accountName ?? seller.name} · IBAN ${transfer.accountId.replace(/(.{4})/g, '$1 ').trim()}${transfer.serviceProviderId ? ` · BIC ${transfer.serviceProviderId}` : ''}`,
    );
  }
  if (options.embeddedData) blocks.push(t.eInvoiceNote);
  for (const block of blocks) {
    doc.font('Regular').fontSize(8.5);
    const height = doc.heightOfString(block, { width });
    if (y + height > bottomLimit) {
      doc.addPage();
      y = PAGE.margin;
    }
    doc.fillColor(COLORS.text).text(block, left, y, { width, lineGap: 1.5 });
    y = doc.y + 8;
  }

  // Footer on every page
  const footer = [
    [
      seller.name,
      seller.address.line1,
      [seller.address.postCode, seller.address.city].filter(Boolean).join(' '),
    ]
      .filter(Boolean)
      .join(' · '),
    [
      seller.vatId ? `${t.vatId} ${seller.vatId}` : undefined,
      seller.taxRegistrationId ? `${t.taxNumber} ${seller.taxRegistrationId}` : undefined,
      seller.legalRegistrationId?.value,
      seller.additionalLegalInfo,
    ]
      .filter(Boolean)
      .join(' · '),
    [seller.contact?.phone, seller.contact?.email].filter(Boolean).join(' · '),
  ].filter((line) => line.length > 0);
  const range = doc.bufferedPageRange();
  for (let page = range.start; page < range.start + range.count; page += 1) {
    doc.switchToPage(page);
    // Writing into the bottom margin would otherwise make PDFKit start a new page.
    const bottomMargin = doc.page.margins.bottom;
    doc.page.margins.bottom = 0;
    const footerTop = PAGE.height - PAGE.margin - 26;
    doc
      .moveTo(left, footerTop - 6)
      .lineTo(right, footerTop - 6)
      .lineWidth(0.5)
      .strokeColor(COLORS.rule)
      .stroke();
    doc
      .font('Regular')
      .fontSize(6.5)
      .fillColor(COLORS.muted)
      .text(footer.join('\n'), left, footerTop, {
        width: width - 70,
        lineGap: 1,
        height: 40,
      });
    doc.text(t.page(page - range.start + 1, range.count), right - 70, footerTop, {
      width: 70,
      align: 'right',
    });
    doc.page.margins.bottom = bottomMargin;
  }

  doc.end();
  return done;
}
