import type { Invoice, VatCategoryCode } from '../model/invoice';
import { explainIssue } from './catalog';
import type { ValidationIssue } from './report';

/**
 * Checks done before finalizing, so that users see obvious problems in the editor
 * instead of as validator errors afterwards. Every check corresponds to a rule of
 * EN 16931 or XRechnung and reuses its rule id and catalog text. The KoSIT validator
 * stays the source of truth; this is only an early warning.
 */
export function prevalidate(invoice: Invoice): ValidationIssue[] {
  const issues: ValidationIssue[] = [];
  const add = (ruleId: string, field: string, technicalMessage: string): void => {
    const explanation = explainIssue(ruleId, technicalMessage);
    issues.push({
      ruleId,
      severity: 'ERROR',
      field,
      message: explanation.message,
      ...(explanation.hint !== undefined && { hint: explanation.hint }),
      technicalMessage,
    });
  };
  const blank = (value: string | undefined): boolean => value === undefined || value.trim() === '';
  const categories = new Set<VatCategoryCode>(invoice.lines.map((line) => line.vat.category));
  const { seller, buyer } = invoice;

  if (blank(invoice.buyerReference))
    add('BR-DE-15', 'buyerReference', 'Buyer reference (BT-10) is missing');

  if (blank(seller.name)) add('BR-06', 'seller.name', 'Seller name (BT-27) is missing');
  if (blank(seller.address.city))
    add('BR-DE-3', 'seller.address.city', 'Seller city (BT-37) is missing');
  if (blank(seller.address.postCode))
    add('BR-DE-4', 'seller.address.postCode', 'Seller post code (BT-38) is missing');
  if (blank(seller.contact?.name))
    add('BR-DE-5', 'seller.contact.name', 'Seller contact point (BT-41) is missing');
  if (blank(seller.contact?.phone))
    add('BR-DE-6', 'seller.contact.phone', 'Seller contact telephone (BT-42) is missing');
  if (blank(seller.contact?.email))
    add('BR-DE-7', 'seller.contact.email', 'Seller contact email (BT-43) is missing');
  if (blank(seller.vatId) && blank(seller.taxRegistrationId) && !invoice.taxRepresentative)
    add('BR-DE-16', 'seller.vatId', 'Seller VAT id (BT-31) or tax registration (BT-32) is missing');

  if (blank(buyer.name)) add('BR-07', 'buyer.name', 'Buyer name (BT-44) is missing');
  if (blank(buyer.address.city))
    add('BR-DE-8', 'buyer.address.city', 'Buyer city (BT-52) is missing');
  if (blank(buyer.address.postCode))
    add('BR-DE-9', 'buyer.address.postCode', 'Buyer post code (BT-53) is missing');
  if (blank(buyer.address.countryCode))
    add('BR-11', 'buyer.address.countryCode', 'Buyer country code (BT-55) is missing');

  if (!invoice.payment) {
    add('BR-DE-1', 'payment', 'Payment instructions (BG-16) are missing');
  } else if (
    ['30', '58'].includes(invoice.payment.meansCode) &&
    invoice.payment.creditTransfers.length === 0
  ) {
    add('BR-DE-23-a', 'payment.creditTransfers', 'Credit transfer (BG-17) is missing');
  }

  if (invoice.lines.length === 0) add('BR-16', 'lines', 'The invoice has no line (BG-25)');
  invoice.lines.forEach((line, index) => {
    if (blank(line.item.name))
      add('BR-25', `lines.${index}.item.name`, 'Item name (BT-153) is missing');
    if (line.price.netPrice.trim().startsWith('-'))
      add('BR-27', `lines.${index}.price.netPrice`, 'Item net price (BT-146) is negative');
  });

  if (categories.has('AE') && blank(buyer.vatId))
    add('BR-AE-02', 'buyer.vatId', 'Reverse charge requires the buyer VAT identifier (BT-48)');
  if (categories.has('K')) {
    if (blank(buyer.vatId))
      add(
        'BR-IC-02',
        'buyer.vatId',
        'Intra-community supply requires the buyer VAT identifier (BT-48)',
      );
    if (blank(seller.vatId))
      add(
        'BR-IC-02',
        'seller.vatId',
        'Intra-community supply requires the seller VAT identifier (BT-31)',
      );
    if (!invoice.delivery?.actualDeliveryDate && !invoice.invoicingPeriod)
      add(
        'BR-IC-11',
        'delivery.actualDeliveryDate',
        'Delivery date (BT-72) or invoicing period (BG-14) is missing',
      );
  }
  for (const entry of invoice.vatBreakdown) {
    const needsReason = ['AE', 'E', 'K'].includes(entry.category);
    if (needsReason && blank(entry.exemptionReason) && blank(entry.exemptionReasonCode)) {
      const rule =
        entry.category === 'AE' ? 'BR-AE-10' : entry.category === 'K' ? 'BR-IC-10' : 'BR-E-10';
      add(
        rule,
        'vatBreakdown.exemptionReason',
        `VAT exemption reason (BT-120) is missing for ${entry.category}`,
      );
    }
  }

  return issues;
}
