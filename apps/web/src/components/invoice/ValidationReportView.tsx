import clsx from 'clsx';
import { CircleAlert, CircleCheck, TriangleAlert } from 'lucide-react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';

export interface ReportIssue {
  ruleId: string;
  severity?: string;
  field?: string | null;
  message: string;
  hint?: string | null;
  technicalMessage?: string;
}

export interface Report {
  valid: boolean;
  scenario?: string | null;
  errors: ReportIssue[];
  warnings: ReportIssue[];
}

/** A validator report in plain language; technical texts on request. */
export function ValidationReportView({
  report,
  onSelectField,
}: {
  report: Report;
  onSelectField?: (field: string | null) => void;
}) {
  const { t } = useTranslation();
  const [technical, setTechnical] = useState(false);
  const all = [
    ...report.errors.map((issue) => ({ ...issue, kind: 'error' as const })),
    ...report.warnings.map((issue) => ({ ...issue, kind: 'warning' as const })),
  ];
  return (
    <div>
      <p
        className={clsx(
          'flex items-center gap-2 font-medium',
          report.valid ? 'text-valid' : 'text-invalid',
        )}
      >
        {report.valid ? (
          <CircleCheck className="h-5 w-5" aria-hidden />
        ) : (
          <CircleAlert className="h-5 w-5" aria-hidden />
        )}
        {report.valid ? t('report.valid') : t('report.invalid', { count: report.errors.length })}
      </p>
      {report.scenario && (
        <p className="mt-1 text-sm text-muted">
          {t('report.scenario', { scenario: report.scenario })}
        </p>
      )}
      {all.length > 0 && (
        <>
          <ul className="mt-4 divide-y divide-rule border-y border-rule">
            {all.map((issue, index) => (
              <li key={`${issue.ruleId}-${index}`} className="flex gap-3 py-3">
                {issue.kind === 'error' ? (
                  <CircleAlert
                    className="mt-0.5 h-4 w-4 shrink-0 text-invalid"
                    aria-label={t('report.error')}
                  />
                ) : (
                  <TriangleAlert
                    className="mt-0.5 h-4 w-4 shrink-0 text-pending"
                    aria-label={t('report.warning')}
                  />
                )}
                <div className="min-w-0 flex-1 text-sm">
                  <p>{issue.message}</p>
                  {issue.hint && <p className="mt-0.5 text-muted">{issue.hint}</p>}
                  <p className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted">
                    <span>{t('report.rule', { rule: issue.ruleId })}</span>
                    {issue.field && onSelectField && (
                      <button
                        className="text-accent hover:underline"
                        onClick={() => onSelectField(issue.field ?? null)}
                      >
                        {t('report.showInDocument')}
                      </button>
                    )}
                  </p>
                  {technical &&
                    issue.technicalMessage &&
                    issue.technicalMessage !== issue.message && (
                      <p className="mt-1 break-words rounded bg-sunken px-2 py-1 text-xs text-muted">
                        {issue.technicalMessage}
                      </p>
                    )}
                </div>
              </li>
            ))}
          </ul>
          <label className="mt-3 flex items-center gap-2 text-sm text-muted">
            <input
              type="checkbox"
              checked={technical}
              onChange={(event) => setTechnical(event.target.checked)}
              className="h-4 w-4"
            />
            {t('report.showTechnical')}
          </label>
        </>
      )}
    </div>
  );
}
