import type { Invoice as CanonicalInvoice, PostalAddress } from '@erechnung/einvoice';
import clsx from 'clsx';
import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { formatDate, formatDecimal, formatMoney } from '../../lib/format';
import { useLocale } from '../../lib/i18n';

const UNIT_KEYS = ['C62', 'HUR', 'DAY', 'MON', 'KGM', 'MTR', 'LTR', 'KMT', 'SET', 'LS'];

function addressLines(address: PostalAddress | undefined): string[] {
  if (!address) return [];
  return [
    address.line1,
    address.line2,
    address.line3,
    [address.postCode, address.city].filter(Boolean).join(' '),
    address.countryCode && address.countryCode !== 'DE' ? address.countryCode : undefined,
  ].filter((line): line is string => Boolean(line));
}

function Row({ label, children }: { label: ReactNode; children: ReactNode }) {
  return (
    <div className="flex justify-between gap-6 py-0.5">
      <dt className="text-muted">{label}</dt>
      <dd className="text-right">{children}</dd>
    </div>
  );
}

/**
 * A canonical EN 16931 invoice rendered as the paper document (DIN 5008-like layout).
 * Used for issued invoices, drafts and the "readable view" of received e-invoices.
 * `highlight` marks a canonical model path (from validation issues) in the document.
 */
export function InvoiceDocument({
  invoice,
  seal,
  highlight,
}: {
  invoice: CanonicalInvoice;
  seal?: ReactNode;
  highlight?: string | null;
}) {
  const { t } = useTranslation();
  const locale = useLocale();
  const money = (cents: number) => formatMoney(cents, invoice.currency, locale);
  const isCreditNote = invoice.typeCode === '381';
  const mark = (path: string) =>
    highlight && (highlight === path || highlight.startsWith(`${path}.`))
      ? 'rounded bg-pending/15 outline outline-2 outline-offset-2 outline-pending'
      : undefined;
  const unit = (code: string) => (UNIT_KEYS.includes(code) ? t(`units.${code}`) : code);
  const transfer = invoice.payment?.creditTransfers[0];
  const number =
    invoice.number && invoice.number !== 'ENTWURF' ? invoice.number : t('invoice.noNumberYet');

  return (
    <article
      aria-label={t('invoice.documentLabel')}
      className="relative mx-auto w-full max-w-[52rem] rounded-sm border border-rule bg-white px-6 py-8 text-[0.875rem] leading-relaxed text-[#1d1f23] shadow-[0_1px_0_rgb(0_0_0/0.04),0_12px_32px_-18px_rgb(0_0_0/0.25)] sm:px-12 sm:py-12"
    >
      <header className="border-b-2 border-[#1f4fb8] pb-4">
        <p className={clsx('text-lg font-semibold', mark('seller'))}>{invoice.seller.name}</p>
      </header>

      <div className="mt-6 grid gap-8 sm:grid-cols-[1fr_auto]">
        <div>
          <p className="text-[0.6875rem] text-[#5e6168]">
            {[invoice.seller.name, ...addressLines(invoice.seller.address).slice(0, 2)].join(', ')}
          </p>
          <address className={clsx('mt-2 not-italic', mark('buyer'))}>
            <span className="block font-medium">{invoice.buyer.name}</span>
            {invoice.buyer.contact?.name && (
              <span className="block">{invoice.buyer.contact.name}</span>
            )}
            {addressLines(invoice.buyer.address).map((line) => (
              <span key={line} className="block">
                {line}
              </span>
            ))}
          </address>
        </div>
        <dl className="min-w-[15rem] text-[0.8125rem]">
          <Row label={isCreditNote ? t('invoice.creditNoteNumber') : t('invoice.number')}>
            <span className={clsx('font-medium', mark('number'))}>{number}</span>
          </Row>
          <Row label={t('invoice.issueDate')}>{formatDate(invoice.issueDate, locale)}</Row>
          {invoice.delivery?.actualDeliveryDate && (
            <Row label={t('invoice.deliveryDate')}>
              <span className={mark('delivery')}>
                {formatDate(invoice.delivery.actualDeliveryDate, locale)}
              </span>
            </Row>
          )}
          {invoice.invoicingPeriod && (
            <Row label={t('invoice.servicePeriod')}>
              {formatDate(invoice.invoicingPeriod.startDate, locale)} –{' '}
              {formatDate(invoice.invoicingPeriod.endDate, locale)}
            </Row>
          )}
          {invoice.dueDate && (
            <Row label={t('invoice.dueDate')}>
              <span className={mark('dueDate')}>{formatDate(invoice.dueDate, locale)}</span>
            </Row>
          )}
          <Row label={t('invoice.buyerReference')}>
            <span className={mark('buyerReference')}>{invoice.buyerReference ?? '–'}</span>
          </Row>
          {invoice.purchaseOrderReference && (
            <Row label={t('invoice.orderNumber')}>{invoice.purchaseOrderReference}</Row>
          )}
          {invoice.precedingInvoices.map((preceding) => (
            <Row key={preceding.number} label={t('invoice.refersTo')}>
              {preceding.number}
            </Row>
          ))}
          {invoice.buyer.vatId && <Row label={t('invoice.buyerVatId')}>{invoice.buyer.vatId}</Row>}
        </dl>
      </div>

      <div className="mt-10 flex items-center justify-between gap-6">
        <h2 className="text-2xl font-semibold tracking-tight">
          {isCreditNote ? t('invoice.creditNote') : t('invoice.invoice')}
        </h2>
        {seal && <div className="-my-6 shrink-0">{seal}</div>}
      </div>
      {invoice.notes.map((note, index) => (
        <p key={index} className="mt-2 max-w-prose whitespace-pre-line">
          {note.text}
        </p>
      ))}

      <div className={clsx('mt-6 overflow-x-auto', mark('lines'))}>
        <table className="w-full min-w-[34rem] border-collapse text-[0.8125rem]">
          <caption className="sr-only">{t('invoice.lineItems')}</caption>
          <thead>
            <tr className="bg-[#f4f5f7] text-left text-[#5e6168]">
              <th scope="col" className="w-10 px-2 py-2 font-semibold">
                {t('invoice.position')}
              </th>
              <th scope="col" className="px-2 py-2 font-semibold">
                {t('invoice.description')}
              </th>
              <th scope="col" className="px-2 py-2 text-right font-semibold">
                {t('invoice.quantity')}
              </th>
              <th scope="col" className="px-2 py-2 text-right font-semibold">
                {t('invoice.unitPrice')}
              </th>
              <th scope="col" className="px-2 py-2 text-right font-semibold">
                {t('invoice.vat')}
              </th>
              <th scope="col" className="px-2 py-2 text-right font-semibold">
                {t('invoice.amount')}
              </th>
            </tr>
          </thead>
          <tbody>
            {invoice.lines.map((line, index) => (
              <tr
                key={`${line.id}-${index}`}
                className={clsx('border-b border-[#e4e2de] align-top', mark(`lines.${index}`))}
              >
                <td className="px-2 py-2 num">{line.id}</td>
                <td className="px-2 py-2">
                  <span className="block">{line.item.name}</span>
                  {line.item.description && (
                    <span className="block text-[#5e6168]">{line.item.description}</span>
                  )}
                </td>
                <td className="whitespace-nowrap px-2 py-2 text-right num">
                  {formatDecimal(line.quantity, locale)} {unit(line.unitCode)}
                </td>
                <td className="whitespace-nowrap px-2 py-2 text-right num">
                  {formatDecimal(line.price.netPrice, locale, 2)}
                </td>
                <td className="whitespace-nowrap px-2 py-2 text-right num">
                  {['S', 'Z'].includes(line.vat.category) && line.vat.rate !== undefined
                    ? `${formatDecimal(line.vat.rate, locale)} %`
                    : t(`vatCategory.short.${line.vat.category}`, {
                        defaultValue: line.vat.category,
                      })}
                </td>
                <td className="whitespace-nowrap px-2 py-2 text-right num">
                  {money(line.netAmount.amount)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <dl className={clsx('ml-auto mt-5 max-w-sm text-[0.8125rem]', mark('totals'))}>
        <Row label={t('invoice.netTotal')}>
          <span className="num">{money(invoice.totals.totalWithoutVat.amount)}</span>
        </Row>
        {invoice.vatBreakdown.map((entry) => (
          <Row
            key={`${entry.category}-${entry.rate}`}
            label={
              ['S', 'Z'].includes(entry.category) && entry.rate !== undefined
                ? t('invoice.vatOn', {
                    rate: formatDecimal(entry.rate, locale),
                    base: money(entry.taxableAmount.amount),
                  })
                : t('invoice.noVatOn', {
                    category: t(`vatCategory.short.${entry.category}`, {
                      defaultValue: entry.category,
                    }),
                    base: money(entry.taxableAmount.amount),
                  })
            }
          >
            <span className="num">{money(entry.taxAmount.amount)}</span>
          </Row>
        ))}
        <div className="mt-2 flex justify-between border-t border-[#1d1f23] pt-2 text-base font-semibold">
          <dt>{t('invoice.grossTotal')}</dt>
          <dd className="num">{money(invoice.totals.totalWithVat.amount)}</dd>
        </div>
        {invoice.totals.paidAmount && invoice.totals.paidAmount.amount !== 0 && (
          <>
            <Row label={t('invoice.paid')}>
              <span className="num">{money(-invoice.totals.paidAmount.amount)}</span>
            </Row>
            <div className="flex justify-between font-semibold">
              <dt>{t('invoice.amountDue')}</dt>
              <dd className="num">{money(invoice.totals.amountDue.amount)}</dd>
            </div>
          </>
        )}
      </dl>

      <div className="mt-8 space-y-2 text-[0.8125rem]">
        {invoice.vatBreakdown
          .filter((entry) => entry.exemptionReason)
          .map((entry) => (
            <p key={entry.category} className={mark('vatBreakdown')}>
              {entry.exemptionReason}
            </p>
          ))}
        {invoice.paymentTerms && <p className="whitespace-pre-line">{invoice.paymentTerms}</p>}
        {transfer && (
          <p className={mark('payment')}>
            {t('invoice.payTo')}{' '}
            <span className="whitespace-nowrap font-medium">
              {transfer.accountId.replace(/(.{4})/g, '$1 ').trim()}
            </span>
            {transfer.serviceProviderId && <> ({transfer.serviceProviderId})</>}
            {transfer.accountName && <>, {transfer.accountName}</>}
          </p>
        )}
      </div>

      <footer className="mt-10 border-t border-[#e4e2de] pt-3 text-[0.6875rem] text-[#5e6168]">
        <p>{[invoice.seller.name, ...addressLines(invoice.seller.address)].join(', ')}</p>
        <p className={mark('seller.vatId')}>
          {[
            invoice.seller.vatId && `${t('invoice.vatId')} ${invoice.seller.vatId}`,
            invoice.seller.taxRegistrationId &&
              `${t('invoice.taxNumber')} ${invoice.seller.taxRegistrationId}`,
            invoice.seller.legalRegistrationId?.value,
          ]
            .filter(Boolean)
            .join(', ')}
        </p>
        <p className={mark('seller.contact')}>
          {[
            invoice.seller.contact?.name,
            invoice.seller.contact?.phone,
            invoice.seller.contact?.email,
          ]
            .filter(Boolean)
            .join(', ')}
        </p>
      </footer>
    </article>
  );
}
