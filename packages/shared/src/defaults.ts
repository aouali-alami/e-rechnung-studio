/**
 * Default texts for VAT exemption reasons (BT-120). They are editable suggestions in
 * the organization settings. The software does not decide whether a tax treatment
 * applies; that remains the responsibility of the issuer and their tax advisor.
 */
export const DEFAULT_EXEMPTION_TEXTS = {
  reverseCharge: {
    de: 'Steuerschuldnerschaft des Leistungsempfängers',
    en: 'Reverse charge',
  },
  intraCommunity: {
    de: 'Steuerfreie innergemeinschaftliche Lieferung',
    en: 'Intra-community supply',
  },
  smallBusiness: {
    de: 'Kein Ausweis der Umsatzsteuer gemäß § 19 UStG',
    en: 'No VAT shown according to § 19 UStG',
  },
  exempt: {
    de: 'Steuerbefreit',
    en: 'Exempt from VAT',
  },
} as const;

/** Units offered in the editor (UN/ECE Recommendation 20 codes). */
export const UNIT_CODES = [
  'C62',
  'HUR',
  'DAY',
  'MON',
  'KGM',
  'MTR',
  'LTR',
  'KMT',
  'SET',
  'LS',
] as const;
