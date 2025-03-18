/**
 * Plain-language explanations for validator rule ids (EN 16931 BR-*, BR-CO-*,
 * XRechnung BR-DE-*). The meaning of each rule is taken from the official rule
 * texts in the pinned validator configuration; a test checks that every key below
 * exists there, so the catalog cannot describe a rule that does not exist.
 *
 * `field` is a path in the canonical invoice model (see docs/bt-mapping.md), used
 * by the UI to highlight the input that needs attention.
 */
export interface CatalogEntry {
  field?: string;
  en: string;
  de: string;
  hint?: { en: string; de: string };
}

const SELLER_SETTINGS = {
  en: 'Complete it under Settings → Organization.',
  de: 'Ergänzen Sie die Angabe unter Einstellungen → Organisation.',
};
const CUSTOMER_SETTINGS = {
  en: 'Complete it in the customer record.',
  de: 'Ergänzen Sie die Angabe beim Kunden.',
};

export const CATALOG: Readonly<Record<string, CatalogEntry>> = {
  // --- EN 16931 core rules -------------------------------------------------
  'BR-01': {
    field: 'process.specificationIdentifier',
    en: 'The invoice does not state which specification it follows (BT-24).',
    de: 'Die Rechnung gibt nicht an, nach welcher Spezifikation sie erstellt wurde (BT-24).',
  },
  'BR-02': {
    field: 'number',
    en: 'The invoice number is missing.',
    de: 'Die Rechnungsnummer fehlt.',
  },
  'BR-03': {
    field: 'issueDate',
    en: 'The invoice date is missing.',
    de: 'Das Rechnungsdatum fehlt.',
  },
  'BR-04': {
    field: 'typeCode',
    en: 'The invoice type code is missing.',
    de: 'Der Rechnungstyp fehlt.',
  },
  'BR-05': {
    field: 'currency',
    en: 'The invoice currency is missing.',
    de: 'Die Rechnungswährung fehlt.',
  },
  'BR-06': {
    field: 'seller.name',
    en: 'The seller name is missing.',
    de: 'Der Name des Verkäufers fehlt.',
    hint: SELLER_SETTINGS,
  },
  'BR-07': {
    field: 'buyer.name',
    en: 'The customer name is missing.',
    de: 'Der Name des Rechnungsempfängers fehlt.',
    hint: CUSTOMER_SETTINGS,
  },
  'BR-08': {
    field: 'seller.address',
    en: 'The seller address is missing.',
    de: 'Die Anschrift des Verkäufers fehlt.',
    hint: SELLER_SETTINGS,
  },
  'BR-09': {
    field: 'seller.address.countryCode',
    en: 'The seller country is missing.',
    de: 'Das Land des Verkäufers fehlt.',
    hint: SELLER_SETTINGS,
  },
  'BR-10': {
    field: 'buyer.address',
    en: 'The customer address is missing.',
    de: 'Die Anschrift des Rechnungsempfängers fehlt.',
    hint: CUSTOMER_SETTINGS,
  },
  'BR-11': {
    field: 'buyer.address.countryCode',
    en: 'The customer country is missing.',
    de: 'Das Land des Rechnungsempfängers fehlt.',
    hint: CUSTOMER_SETTINGS,
  },
  'BR-12': {
    field: 'totals.lineNetTotal',
    en: 'The sum of the line net amounts is missing.',
    de: 'Die Summe der Nettobeträge der Positionen fehlt.',
  },
  'BR-13': {
    field: 'totals.totalWithoutVat',
    en: 'The total amount without VAT is missing.',
    de: 'Der Gesamtbetrag ohne Umsatzsteuer fehlt.',
  },
  'BR-14': {
    field: 'totals.totalWithVat',
    en: 'The total amount including VAT is missing.',
    de: 'Der Gesamtbetrag einschließlich Umsatzsteuer fehlt.',
  },
  'BR-15': {
    field: 'totals.amountDue',
    en: 'The amount due for payment is missing.',
    de: 'Der fällige Zahlbetrag fehlt.',
  },
  'BR-16': {
    field: 'lines',
    en: 'The invoice needs at least one line item.',
    de: 'Die Rechnung braucht mindestens eine Position.',
    hint: { en: 'Add a line item.', de: 'Fügen Sie eine Position hinzu.' },
  },
  'BR-21': {
    field: 'lines.id',
    en: 'A line item has no line number.',
    de: 'Einer Position fehlt die Positionsnummer.',
  },
  'BR-22': {
    field: 'lines.quantity',
    en: 'A line item has no quantity.',
    de: 'Einer Position fehlt die Menge.',
  },
  'BR-23': {
    field: 'lines.unitCode',
    en: 'A line item has no unit of measure.',
    de: 'Einer Position fehlt die Mengeneinheit.',
  },
  'BR-24': {
    field: 'lines.netAmount',
    en: 'A line item has no net amount.',
    de: 'Einer Position fehlt der Nettobetrag.',
  },
  'BR-25': {
    field: 'lines.item.name',
    en: 'A line item has no description.',
    de: 'Einer Position fehlt die Bezeichnung.',
  },
  'BR-26': {
    field: 'lines.price.netPrice',
    en: 'A line item has no unit price.',
    de: 'Einer Position fehlt der Einzelpreis.',
  },
  'BR-27': {
    field: 'lines.price.netPrice',
    en: 'The unit price of a line item must not be negative.',
    de: 'Der Einzelpreis einer Position darf nicht negativ sein.',
    hint: {
      en: 'Use a negative quantity or an allowance instead.',
      de: 'Verwenden Sie stattdessen eine negative Menge oder einen Nachlass.',
    },
  },
  'BR-CO-04': {
    field: 'lines.vat.category',
    en: 'Every line item needs a VAT category.',
    de: 'Jede Position braucht eine Umsatzsteuerkategorie.',
  },
  'BR-CO-09': {
    field: 'buyer.vatId',
    en: 'A VAT ID must start with the two-letter country code, for example DE123456789.',
    de: 'Eine USt-IdNr. muss mit dem Ländercode beginnen, z. B. DE123456789.',
  },
  'BR-CO-10': {
    field: 'totals.lineNetTotal',
    en: 'The sum of the line net amounts does not match the line items.',
    de: 'Die Summe der Positionsnettobeträge stimmt nicht mit den Positionen überein.',
  },
  'BR-CO-13': {
    field: 'totals.totalWithoutVat',
    en: 'The total without VAT does not match lines, allowances and charges.',
    de: 'Der Nettogesamtbetrag stimmt nicht mit Positionen, Nachlässen und Zuschlägen überein.',
  },
  'BR-CO-14': {
    field: 'totals.vatTotal',
    en: 'The VAT total does not match the VAT breakdown.',
    de: 'Die Umsatzsteuersumme stimmt nicht mit der Aufschlüsselung überein.',
  },
  'BR-CO-15': {
    field: 'totals.totalWithVat',
    en: 'The gross total is not the net total plus VAT.',
    de: 'Der Bruttobetrag ist nicht die Summe aus Nettobetrag und Umsatzsteuer.',
  },
  'BR-CO-16': {
    field: 'totals.amountDue',
    en: 'The amount due does not match gross total, prepaid amount and rounding.',
    de: 'Der Zahlbetrag stimmt nicht mit Bruttobetrag, Anzahlung und Rundung überein.',
  },
  'BR-CO-17': {
    field: 'vatBreakdown',
    en: 'A VAT amount is not the taxable amount times the rate, rounded to two decimals.',
    de: 'Ein Steuerbetrag entspricht nicht Bemessungsgrundlage mal Steuersatz, auf zwei Stellen gerundet.',
  },
  'BR-CO-18': {
    field: 'vatBreakdown',
    en: 'The invoice needs a VAT breakdown.',
    de: 'Die Rechnung braucht eine Aufschlüsselung der Umsatzsteuer.',
  },
  'BR-CO-26': {
    field: 'seller.vatId',
    en: 'The seller needs a VAT ID, a registration number or another identifier.',
    de: 'Der Verkäufer braucht eine USt-IdNr., eine Registernummer oder eine andere Kennung.',
    hint: SELLER_SETTINGS,
  },
  'BR-S-02': {
    field: 'seller.vatId',
    en: 'Lines with standard VAT require the seller VAT ID or tax number.',
    de: 'Positionen mit Regelsteuersatz erfordern die USt-IdNr. oder Steuernummer des Verkäufers.',
    hint: SELLER_SETTINGS,
  },
  'BR-S-08': {
    field: 'vatBreakdown',
    en: 'The taxable amount for a standard VAT rate does not match the line items.',
    de: 'Die Bemessungsgrundlage eines Steuersatzes stimmt nicht mit den Positionen überein.',
  },
  'BR-AE-02': {
    field: 'buyer.vatId',
    en: 'Reverse charge requires the VAT ID of the customer.',
    de: 'Bei Steuerschuldnerschaft des Leistungsempfängers ist die USt-IdNr. des Kunden erforderlich.',
    hint: CUSTOMER_SETTINGS,
  },
  'BR-AE-10': {
    field: 'vatBreakdown.exemptionReason',
    en: 'Reverse charge requires an exemption reason text or code.',
    de: 'Bei Steuerschuldnerschaft des Leistungsempfängers ist ein Befreiungsgrund erforderlich.',
  },
  'BR-E-10': {
    field: 'vatBreakdown.exemptionReason',
    en: 'VAT-exempt amounts require an exemption reason text or code.',
    de: 'Steuerbefreite Beträge erfordern einen Befreiungsgrund.',
  },
  'BR-IC-02': {
    field: 'seller.vatId',
    en: 'An intra-community supply requires the seller VAT ID.',
    de: 'Eine innergemeinschaftliche Lieferung erfordert die USt-IdNr. des Verkäufers.',
    hint: SELLER_SETTINGS,
  },
  'BR-IC-10': {
    field: 'vatBreakdown.exemptionReason',
    en: 'An intra-community supply requires an exemption reason text or code.',
    de: 'Eine innergemeinschaftliche Lieferung erfordert einen Befreiungsgrund.',
  },
  'BR-IC-11': {
    field: 'delivery.actualDeliveryDate',
    en: 'An intra-community supply requires a delivery date or an invoicing period.',
    de: 'Eine innergemeinschaftliche Lieferung erfordert ein Lieferdatum oder einen Leistungszeitraum.',
  },
  'BR-IC-12': {
    field: 'delivery.address.countryCode',
    en: 'An intra-community supply requires the country of the delivery address.',
    de: 'Eine innergemeinschaftliche Lieferung erfordert das Land der Lieferanschrift.',
  },
  'BR-55': {
    field: 'precedingInvoices',
    en: 'A referenced earlier invoice has no number.',
    de: 'Einer referenzierten Vorrechnung fehlt die Nummer.',
  },
  'BR-61': {
    field: 'payment.creditTransfers',
    en: 'Payment by transfer requires the bank account (IBAN).',
    de: 'Bei Zahlung per Überweisung ist die Bankverbindung (IBAN) erforderlich.',
    hint: SELLER_SETTINGS,
  },

  // --- XRechnung (BR-DE) ----------------------------------------------------
  'BR-DE-1': {
    field: 'payment',
    en: 'XRechnung requires payment instructions.',
    de: 'Eine XRechnung erfordert Zahlungsinformationen.',
    hint: {
      en: 'Add your bank account under Settings → Organization.',
      de: 'Hinterlegen Sie Ihre Bankverbindung unter Einstellungen → Organisation.',
    },
  },
  'BR-DE-2': {
    field: 'seller.contact',
    en: 'XRechnung requires a seller contact.',
    de: 'Eine XRechnung erfordert einen Ansprechpartner des Verkäufers.',
    hint: SELLER_SETTINGS,
  },
  'BR-DE-3': {
    field: 'seller.address.city',
    en: 'The seller city is missing.',
    de: 'Der Ort des Verkäufers fehlt.',
    hint: SELLER_SETTINGS,
  },
  'BR-DE-4': {
    field: 'seller.address.postCode',
    en: 'The seller post code is missing.',
    de: 'Die Postleitzahl des Verkäufers fehlt.',
    hint: SELLER_SETTINGS,
  },
  'BR-DE-5': {
    field: 'seller.contact.name',
    en: 'The seller contact name is missing.',
    de: 'Der Name des Ansprechpartners fehlt.',
    hint: SELLER_SETTINGS,
  },
  'BR-DE-6': {
    field: 'seller.contact.phone',
    en: 'The seller contact phone number is missing.',
    de: 'Die Telefonnummer des Ansprechpartners fehlt.',
    hint: SELLER_SETTINGS,
  },
  'BR-DE-7': {
    field: 'seller.contact.email',
    en: 'The seller contact email address is missing.',
    de: 'Die E-Mail-Adresse des Ansprechpartners fehlt.',
    hint: SELLER_SETTINGS,
  },
  'BR-DE-8': {
    field: 'buyer.address.city',
    en: 'The customer city is missing.',
    de: 'Der Ort des Rechnungsempfängers fehlt.',
    hint: CUSTOMER_SETTINGS,
  },
  'BR-DE-9': {
    field: 'buyer.address.postCode',
    en: 'The customer post code is missing.',
    de: 'Die Postleitzahl des Rechnungsempfängers fehlt.',
    hint: CUSTOMER_SETTINGS,
  },
  'BR-DE-14': {
    field: 'vatBreakdown.rate',
    en: 'Every VAT breakdown needs a rate, also 0 %.',
    de: 'Jede Steueraufschlüsselung braucht einen Steuersatz, auch 0 %.',
  },
  'BR-DE-15': {
    field: 'buyerReference',
    en: 'The buyer reference (Leitweg-ID for public authorities) is missing.',
    de: 'Die Käuferreferenz (bei Behörden die Leitweg-ID) fehlt.',
    hint: {
      en: 'Add it under Customer → Invoicing, or on the invoice.',
      de: 'Tragen Sie sie beim Kunden unter Rechnungsstellung oder direkt in der Rechnung ein.',
    },
  },
  'BR-DE-16': {
    field: 'seller.vatId',
    en: 'The seller needs a VAT ID or a tax number.',
    de: 'Der Verkäufer braucht eine USt-IdNr. oder eine Steuernummer.',
    hint: SELLER_SETTINGS,
  },
  'BR-DE-17': {
    field: 'typeCode',
    en: 'This invoice type code is not intended for XRechnung.',
    de: 'Dieser Rechnungstyp ist für XRechnung nicht vorgesehen.',
  },
  'BR-DE-18': {
    field: 'paymentTerms',
    en: 'The cash discount lines in the payment terms do not follow the required format.',
    de: 'Die Skontozeilen in den Zahlungsbedingungen haben nicht das vorgeschriebene Format.',
  },
  'BR-DE-19': {
    field: 'payment.creditTransfers',
    en: 'The bank account should be a valid IBAN for SEPA transfers.',
    de: 'Die Bankverbindung sollte bei SEPA-Überweisung eine gültige IBAN sein.',
    hint: SELLER_SETTINGS,
  },
  'BR-DE-21': {
    field: 'process.specificationIdentifier',
    en: 'The specification identifier does not name XRechnung.',
    de: 'Die Spezifikationskennung entspricht nicht XRechnung.',
  },
  'BR-DE-23-a': {
    field: 'payment.creditTransfers',
    en: 'Payment by transfer requires bank account details.',
    de: 'Bei Zahlung per Überweisung ist eine Bankverbindung erforderlich.',
    hint: SELLER_SETTINGS,
  },
  'BR-DE-26': {
    field: 'precedingInvoices',
    en: 'A corrected invoice should reference the invoice it corrects.',
    de: 'Eine korrigierte Rechnung sollte die ursprüngliche Rechnung angeben.',
  },
  'BR-DE-27': {
    field: 'seller.contact.phone',
    en: 'The contact phone number should contain at least three digits.',
    de: 'Die Telefonnummer sollte mindestens drei Ziffern enthalten.',
    hint: SELLER_SETTINGS,
  },
  'BR-DE-28': {
    field: 'seller.contact.email',
    en: 'The contact email address does not look valid.',
    de: 'Die E-Mail-Adresse des Ansprechpartners scheint ungültig zu sein.',
    hint: SELLER_SETTINGS,
  },
  'BR-DE-TMP-32': {
    field: 'delivery.actualDeliveryDate',
    en: 'The invoice should state the delivery date or the service period.',
    de: 'Die Rechnung sollte das Liefer- bzw. Leistungsdatum oder den Leistungszeitraum angeben.',
    hint: {
      en: 'Set the delivery date or service period on the invoice.',
      de: 'Tragen Sie das Leistungsdatum oder den Leistungszeitraum in der Rechnung ein.',
    },
  },
};

const SCHEMA_ERROR = /^cvc-|^SAXParseException|^schema/i;

export interface Explanation {
  field?: string;
  message: { en: string; de: string };
  hint?: { en: string; de: string };
}

/** Looks up a rule; unknown rules fall back to the technical message of the validator. */
export function explainIssue(ruleId: string, technicalMessage: string): Explanation {
  const entry = CATALOG[ruleId];
  if (entry) {
    return {
      ...(entry.field !== undefined && { field: entry.field }),
      message: { en: entry.en, de: entry.de },
      ...(entry.hint !== undefined && { hint: entry.hint }),
    };
  }
  if (SCHEMA_ERROR.test(ruleId)) {
    return {
      message: {
        en: `The XML structure is not valid: ${technicalMessage}`,
        de: `Die XML-Struktur ist ungültig: ${technicalMessage}`,
      },
    };
  }
  return { message: { en: technicalMessage, de: technicalMessage } };
}
