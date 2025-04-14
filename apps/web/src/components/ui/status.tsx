import clsx from 'clsx';
import { useTranslation } from 'react-i18next';

const invoiceTone: Record<string, string> = {
  DRAFT: 'bg-muted',
  FINALIZED: 'bg-accent',
  SENT: 'bg-pending',
  PAID: 'bg-valid',
  CANCELLED: 'bg-invalid',
};

/** Invoice status as a colored dot with its name; color is never the only signal. */
export function InvoiceStatusBadge({ status }: { status: string }) {
  const { t } = useTranslation();
  return (
    <span className="inline-flex items-center gap-1.5 whitespace-nowrap text-sm">
      <span
        aria-hidden
        className={clsx('h-2 w-2 rounded-full', invoiceTone[status] ?? 'bg-muted')}
      />
      {t(`status.invoice.${status}`)}
    </span>
  );
}

const processingTone: Record<string, string> = {
  QUEUED: 'text-muted',
  PROCESSING: 'text-pending',
  VALID: 'text-valid',
  INVALID: 'text-invalid',
  FAILED: 'text-invalid',
};

export function ProcessingBadge({ status }: { status: string }) {
  const { t } = useTranslation();
  return (
    <span
      className={clsx(
        'inline-flex items-center gap-1.5 whitespace-nowrap text-sm font-medium',
        processingTone[status],
      )}
    >
      <span aria-hidden className="h-2 w-2 rounded-full bg-current" />
      {t(`status.processing.${status}`)}
    </span>
  );
}
