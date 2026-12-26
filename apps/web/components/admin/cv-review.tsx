'use client';

import { AlertTriangle, CheckCircle2, XCircle } from 'lucide-react';
import { useEffect, useState } from 'react';
import type { CvReport } from '@devprofile/shared';
import { Notice, formatDateTime } from '@/components/admin/ui';

const statusIcon = {
  pass: <CheckCircle2 className="size-4 shrink-0 text-get" aria-label="OK" />,
  warn: (
    <AlertTriangle className="size-4 shrink-0 text-post" aria-label="Atenção" />
  ),
  fail: <XCircle className="size-4 shrink-0 text-del" aria-label="Falhou" />,
};

export function CvChecklist({
  report,
  error,
}: {
  report: CvReport | null;
  error?: string | null;
}) {
  const failures =
    report?.checks.filter((c) => c.status === 'fail').length ?? 0;
  const warnings =
    report?.checks.filter((c) => c.status === 'warn').length ?? 0;
  return (
    <>
      <div>
        <h2 className="font-medium text-fg">Checklist</h2>
        <p className="text-xs text-soft">
          O PDF é lido como um sistema de triagem (ATS) leria.
          {report && ` Gerado em ${formatDateTime(report.generatedAt)}.`}
        </p>
      </div>
      {error && <Notice tone="error">{error}</Notice>}
      {!report && !error && (
        <p className="font-mono text-sm text-soft">Verificando…</p>
      )}
      {report && (
        <>
          <Notice tone={failures ? 'error' : warnings ? 'info' : 'success'}>
            {failures
              ? `${failures} problema${failures > 1 ? 's' : ''} para corrigir antes de enviar.`
              : warnings
                ? `Pronto para enviar, com ${warnings} sugest${warnings > 1 ? 'ões' : 'ão'} de melhoria.`
                : 'Tudo certo para enviar.'}
          </Notice>
          <ul className="space-y-3">
            {report.checks.map((check) => (
              <li key={check.id} className="flex gap-2.5 text-sm">
                {statusIcon[check.status]}
                <div>
                  <p className="text-fg">{check.label}</p>
                  {check.detail && (
                    <p className="text-xs text-soft">{check.detail}</p>
                  )}
                </div>
              </li>
            ))}
          </ul>
        </>
      )}
    </>
  );
}

export function PdfPreview({ src }: { src: string }) {
  const [loaded, setLoaded] = useState(false);
  // Some browsers never fire `load` for a PDF in an iframe; don't cover it forever.
  useEffect(() => {
    const timer = setTimeout(() => setLoaded(true), 10_000);
    return () => clearTimeout(timer);
  }, []);
  return (
    <div className="relative overflow-hidden rounded-lg border border-line bg-white">
      {!loaded && (
        <p
          role="status"
          className="absolute inset-0 flex items-center justify-center bg-panel font-mono text-sm text-soft"
        >
          Gerando o PDF…
        </p>
      )}
      <iframe
        src={src}
        title="Prévia do currículo"
        onLoad={() => setLoaded(true)}
        className="h-[80vh] w-full"
      />
    </div>
  );
}
