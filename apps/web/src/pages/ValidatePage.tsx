import { CircleAlert, CircleCheck } from 'lucide-react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { FileDrop } from '../components/FileDrop';
import { ValidationReportView, type Report } from '../components/invoice/ValidationReportView';
import { ErrorNotice, PageHeader, Panel } from '../components/ui/primitives';
import { useLocale } from '../lib/i18n';
import { apiFetch, problemOf } from '../lib/session';

interface ApiIssue {
  ruleId: string;
  severity: string;
  field?: string;
  message: { en: string; de: string };
  hint?: { en: string; de: string };
  technicalMessage: string;
}

interface FileValidation {
  syntax: string;
  valid: boolean;
  missingEmbeddedXml: boolean;
  xml: { valid: boolean; scenario?: string; errors: ApiIssue[]; warnings: ApiIssue[] } | null;
  pdfA: { compliant: boolean; failedRules: Array<{ clause: string; description: string }> } | null;
}

/** Checks any file with the official validator; nothing is stored. */
export function ValidatePage() {
  const { t } = useTranslation();
  const locale = useLocale();
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<{ name: string; data: FileValidation } | null>(null);
  const [error, setError] = useState<string | null>(null);

  const check = async ([file]: File[]) => {
    if (!file) return;
    setBusy(true);
    setError(null);
    setResult(null);
    const body = new FormData();
    body.append('file', file);
    const response = await apiFetch('/v1/validate', { method: 'POST', body });
    setBusy(false);
    if (!response.ok) {
      setError((await problemOf(response)).message);
      return;
    }
    setResult({ name: file.name, data: (await response.json()) as FileValidation });
  };

  const localize = (issue: ApiIssue) => ({
    ruleId: issue.ruleId,
    field: issue.field,
    message: issue.message[locale],
    hint: issue.hint?.[locale],
    technicalMessage: issue.technicalMessage,
  });
  const report: Report | null = result?.data.xml
    ? {
        valid: result.data.xml.valid,
        scenario: result.data.xml.scenario,
        errors: result.data.xml.errors.map(localize),
        warnings: result.data.xml.warnings.map(localize),
      }
    : null;

  return (
    <div className="max-w-4xl">
      <PageHeader title={t('validate.title')} description={t('validate.intro')} />
      <FileDrop
        multiple={false}
        busy={busy}
        onFiles={(files) => void check(files)}
        label={t('validate.drop')}
      />
      <p className="mt-2 text-sm text-muted">{t('validate.privacy')}</p>
      {error && (
        <div className="mt-6">
          <ErrorNotice title={t('validate.failed')} text={error} />
        </div>
      )}
      {result && (
        <div className="mt-6 space-y-6">
          <div
            className={`flex items-start gap-3 rounded-md border px-5 py-4 ${result.data.valid ? 'border-valid/40 bg-valid/5' : 'border-invalid/40 bg-invalid/5'}`}
          >
            {result.data.valid ? (
              <CircleCheck className="mt-0.5 h-6 w-6 text-valid" aria-hidden />
            ) : (
              <CircleAlert className="mt-0.5 h-6 w-6 text-invalid" aria-hidden />
            )}
            <div>
              <p className="text-lg font-semibold">
                {result.data.valid ? t('validate.valid') : t('validate.invalid')}
              </p>
              <p className="text-sm text-muted">
                {t('validate.fileInfo', {
                  name: result.name,
                  syntax: t(`syntax.${result.data.syntax}`),
                })}
              </p>
            </div>
          </div>
          {result.data.pdfA && (
            <Panel title={t('validate.pdfA')}>
              {result.data.pdfA.compliant ? (
                <p className="text-valid">{t('validate.pdfAValid')}</p>
              ) : (
                <>
                  <p className="text-invalid">{t('validate.pdfAInvalid')}</p>
                  <ul className="mt-3 list-disc space-y-1 pl-5 text-sm">
                    {result.data.pdfA.failedRules.map((rule) => (
                      <li key={`${rule.clause}-${rule.description}`}>
                        {rule.description} <span className="text-muted">({rule.clause})</span>
                      </li>
                    ))}
                  </ul>
                </>
              )}
            </Panel>
          )}
          {result.data.missingEmbeddedXml && (
            <ErrorNotice title={t('validate.noEmbedded')} text={t('validate.noEmbeddedText')} />
          )}
          {report && (
            <Panel title={t('validate.xml')}>
              <ValidationReportView report={report} />
            </Panel>
          )}
        </div>
      )}
    </div>
  );
}
