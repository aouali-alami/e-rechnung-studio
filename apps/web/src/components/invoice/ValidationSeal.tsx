import clsx from 'clsx';
import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';

export type SealState = 'pending' | 'valid' | 'invalid' | 'failed' | 'draft';

/**
 * The validation seal on the document. It is the app's one animated moment: when the
 * validator's result arrives, the seal is "stamped" onto the page.
 */
export function ValidationSeal({ state, detail }: { state: SealState; detail?: string }) {
  const { t } = useTranslation();
  const previous = useRef(state);
  const [arrived, setArrived] = useState(false);

  useEffect(() => {
    if (previous.current === 'pending' && state !== 'pending') setArrived(true);
    previous.current = state;
  }, [state]);

  const tone = {
    pending: 'border-pending text-pending',
    valid: 'border-valid text-valid',
    invalid: 'border-invalid text-invalid',
    failed: 'border-invalid text-invalid',
    draft: 'border-muted text-muted',
  }[state];

  return (
    <div
      role="status"
      aria-live="polite"
      className={clsx(
        'flex h-[6.5rem] w-[6.5rem] -rotate-6 flex-col items-center justify-center rounded-full border-[3px] border-double bg-white/85 text-center',
        tone,
        arrived && 'seal-arrive',
      )}
    >
      <span className="text-[0.95rem] font-bold leading-tight">{t(`seal.${state}`)}</span>
      <span className="mt-0.5 px-2 text-[0.625rem] leading-tight">
        {detail ?? t(`seal.${state}Detail`)}
      </span>
    </div>
  );
}
