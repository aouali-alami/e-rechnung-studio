import clsx from 'clsx';
import { UploadCloud } from 'lucide-react';
import { type DragEvent, useId, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';

/** Drop zone with a keyboard-accessible file button; accepts XML and PDF. */
export function FileDrop({
  onFiles,
  multiple = true,
  busy = false,
  label,
}: {
  onFiles: (files: File[]) => void;
  multiple?: boolean;
  busy?: boolean;
  label?: string;
}) {
  const { t } = useTranslation();
  const [over, setOver] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const id = useId();

  const drop = (event: DragEvent) => {
    event.preventDefault();
    setOver(false);
    const files = [...event.dataTransfer.files];
    if (files.length) onFiles(multiple ? files : files.slice(0, 1));
  };

  return (
    <div
      onDragOver={(event) => {
        event.preventDefault();
        setOver(true);
      }}
      onDragLeave={() => setOver(false)}
      onDrop={drop}
      className={clsx(
        'flex flex-col items-center justify-center rounded-md border-2 border-dashed px-6 py-10 text-center transition-colors',
        over ? 'border-accent bg-accent-soft' : 'border-rule bg-surface',
      )}
    >
      <UploadCloud className="h-8 w-8 text-muted" aria-hidden />
      <p className="mt-3 font-medium">{label ?? t('upload.dropHere')}</p>
      <p className="mt-1 text-sm text-muted">{t('upload.formats')}</p>
      <label
        htmlFor={id}
        className="mt-4 inline-flex h-10 cursor-pointer items-center rounded border border-rule bg-surface px-4 text-sm font-medium hover:bg-sunken focus-within:ring-2 focus-within:ring-accent"
      >
        {busy ? t('upload.uploading') : t('upload.chooseFiles')}
        <input
          id={id}
          ref={input}
          type="file"
          className="sr-only"
          accept=".xml,.pdf,application/xml,text/xml,application/pdf"
          multiple={multiple}
          disabled={busy}
          onChange={(event) => {
            const files = [...(event.target.files ?? [])];
            if (files.length) onFiles(files);
            if (input.current) input.current.value = '';
          }}
        />
      </label>
    </div>
  );
}
