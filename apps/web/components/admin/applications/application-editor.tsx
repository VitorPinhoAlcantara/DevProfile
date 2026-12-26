'use client';

import { ArrowLeft, Copy, Download, Save, Send, Trash2 } from 'lucide-react';
import NextLink from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useMemo, useState } from 'react';
import {
  type CvApplication,
  type CvApplicationStatus,
  type CvDocument,
  cvApplicationSchema,
  cvApplicationStatuses,
  updateCvApplicationSchema,
} from '@devprofile/shared';
import { CvChecklist, PdfPreview } from '@/components/admin/cv-review';
import {
  Button,
  Card,
  Notice,
  PageHeader,
  formatDateTime,
} from '@/components/admin/ui';
import { AdminApiError, adminFetch } from '@/lib/admin-api';
import { cn } from '@/lib/cn';
import { OptionalTextField, SelectField, TextField } from '../content/fields';
import {
  type ContentIssue,
  focusPath,
  issueMessage,
  IssuesProvider,
  PathScope,
} from '../content/issues';
import { DocumentFields, LongField } from './document-fields';
import { statusLabels } from './labels';

type Draft = Pick<
  CvApplication,
  'company' | 'role' | 'jobUrl' | 'description' | 'notes' | 'document'
>;

const toDraft = (a: CvApplication): Draft => ({
  company: a.company,
  role: a.role,
  jobUrl: a.jobUrl,
  description: a.description,
  notes: a.notes,
  document: a.document,
});

const clean = (lines: string[]) => lines.map((l) => l.trim()).filter(Boolean);
const normalize = (draft: Draft): Draft => ({
  ...draft,
  document: {
    ...draft.document,
    skills: draft.document.skills.map((s) => ({ ...s, items: clean(s.items) })),
    experience: draft.document.experience.map((e) => ({
      ...e,
      bullets: clean(e.bullets),
    })),
    projects: draft.document.projects.map((p) => ({
      ...p,
      bullets: clean(p.bullets),
    })),
  },
});

const sentStatuses = cvApplicationStatuses.filter((s) => s !== 'DRAFT');
const sentLabels = Object.fromEntries(
  sentStatuses.map((s) => [s, statusLabels[s]]),
) as Record<CvApplicationStatus, string>;

const linkClass =
  'inline-flex h-9 items-center gap-1.5 rounded-md border border-line-strong px-3.5 text-sm font-medium text-fg hover:bg-panel-2 pointer-coarse:h-11';

export function ApplicationEditor({ id }: { id: string }) {
  const router = useRouter();
  const path = `/cv/applications/${id}`;
  const [saved, setSaved] = useState<CvApplication | null>(null);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [issues, setIssues] = useState<ContentIssue[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const show = (application: CvApplication) => {
    setSaved(application);
    setDraft(toDraft(application));
    setIssues([]);
  };

  useEffect(() => {
    adminFetch(path, cvApplicationSchema)
      .then(show)
      .catch((err: Error) => setError(err.message));
  }, [path]);

  const dirty = useMemo(
    () =>
      saved !== null &&
      draft !== null &&
      JSON.stringify(normalize(draft)) !== JSON.stringify(toDraft(saved)),
    [draft, saved],
  );

  useEffect(() => {
    if (!dirty) return;
    const warn = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [dirty]);

  if (!saved || !draft)
    return error ? (
      <Notice tone="error">{error}</Notice>
    ) : (
      <p className="font-mono text-sm text-soft">Carregando…</p>
    );

  const locked = saved.status !== 'DRAFT';
  const set = (patch: Partial<Draft>) => setDraft({ ...draft, ...patch });

  const run = async (action: () => Promise<void>) => {
    setBusy(true);
    setError(null);
    try {
      await action();
    } catch (err) {
      setError(
        err instanceof AdminApiError && err.details.length
          ? err.details.map((d) => `${d.path}: ${d.message}`).join('; ')
          : (err as Error).message,
      );
    } finally {
      setBusy(false);
    }
  };

  const save = () =>
    run(async () => {
      const body = { ...normalize(draft), version: saved.version };
      const check = updateCvApplicationSchema.safeParse(body);
      if (!check.success) {
        const found = check.error.issues.map((issue) => ({
          path: ['cv', ...issue.path].join('.'),
          label: '',
          message: issueMessage(issue),
        }));
        setIssues(found);
        focusPath(found[0]!.path);
        return;
      }
      show(
        await adminFetch(path, cvApplicationSchema, { method: 'PUT', body }),
      );
    });

  const setStatus = (status: CvApplicationStatus) =>
    run(async () => {
      const send = async (confirmPages: boolean) =>
        show(
          await adminFetch(`${path}/status`, cvApplicationSchema, {
            method: 'POST',
            body: { status, version: saved.version, confirmPages },
          }),
        );
      try {
        await send(false);
      } catch (err) {
        if (!(err instanceof AdminApiError && err.code === 'CV_PAGES'))
          throw err;
        if (window.confirm(err.message)) await send(true);
      }
    });

  const markSent = () => {
    if (
      window.confirm(
        'Marcar como enviado? O PDF e o Word ficam guardados como estão, e o currículo desta vaga não muda mais.',
      )
    )
      void setStatus('SENT');
  };

  const remove = () => {
    if (
      window.confirm(
        locked
          ? 'Apagar esta vaga? O currículo enviado e o histórico dela serão perdidos.'
          : 'Apagar este rascunho?',
      )
    )
      void run(async () => {
        await adminFetch(path, undefined, { method: 'DELETE' });
        router.push('/admin/applications');
      });
  };

  const fileUrl = (format: 'pdf' | 'docx') =>
    `/api/admin${path}/file?format=${format}`;
  const previewUrl = `${fileUrl('pdf')}&inline=true&v=${encodeURIComponent(saved.version)}`;

  return (
    <>
      <NextLink
        href="/admin/applications"
        onClick={(event) => {
          if (dirty && !window.confirm('Sair sem salvar as alterações?'))
            event.preventDefault();
        }}
        className="mb-3 inline-flex items-center gap-1.5 text-sm text-muted hover:text-fg"
      >
        <ArrowLeft className="size-4" aria-hidden /> Vagas
      </NextLink>
      <PageHeader
        title={`${saved.role}, ${saved.company}`}
        method="PUT"
        endpoint={`/api/admin/cv/applications`}
        description={
          saved.sentAt
            ? `Enviado em ${formatDateTime(saved.sentAt)}. ${saved.clicks} ${saved.clicks === 1 ? 'clique' : 'cliques'} nos links.`
            : 'Rascunho. As mudanças valem só para esta vaga.'
        }
        actions={
          <>
            <a href={fileUrl('pdf')} download className={linkClass}>
              <Download className="size-4" aria-hidden /> PDF
            </a>
            <a href={fileUrl('docx')} download className={linkClass}>
              <Download className="size-4" aria-hidden /> Word
            </a>
            <NextLink
              href={`/admin/applications?copy=${id}`}
              className={linkClass}
            >
              <Copy className="size-4" aria-hidden /> Duplicar
            </NextLink>
            <Button variant="danger" onClick={remove} disabled={busy}>
              <Trash2 className="size-4" aria-hidden /> Apagar
            </Button>
          </>
        }
      />

      <div className="sticky top-0 z-20 -mx-4 mb-5 flex flex-wrap items-center gap-3 border-b border-line bg-bg/90 px-4 py-3 backdrop-blur sm:-mx-8 sm:px-8">
        <span className={cn('text-sm', dirty ? 'text-post' : 'text-soft')}>
          {dirty ? '● Alterações não salvas' : 'Tudo salvo'}
        </span>
        <span className="ml-auto flex gap-2">
          {!locked && (
            <Button onClick={markSent} disabled={dirty || busy}>
              <Send className="size-4" aria-hidden /> Marcar como enviado
            </Button>
          )}
          <Button
            variant="primary"
            onClick={() => void save()}
            disabled={!dirty || busy}
          >
            <Save className="size-4" aria-hidden /> Salvar
          </Button>
        </span>
      </div>

      <div className="mb-5 space-y-2">
        {error && <Notice tone="error">{error}</Notice>}
        {issues.length > 0 && (
          <Notice tone="error">
            Nada foi salvo. Corrija{' '}
            {issues.length === 1
              ? 'o campo marcado'
              : `os ${issues.length} campos marcados`}
            .
          </Notice>
        )}
      </div>

      <div className="grid gap-6 xl:grid-cols-2">
        <IssuesProvider value={issues}>
          <PathScope name="cv">
            <div className="min-w-0 space-y-8">
              <Card className="space-y-4">
                <h2 className="font-medium text-fg">Vaga</h2>
                {locked && (
                  <SelectField
                    label="Situação"
                    value={saved.status}
                    options={sentLabels}
                    onChange={(status) => {
                      if (dirty)
                        setError(
                          'Salve as alterações antes de mudar a situação.',
                        );
                      else void setStatus(status);
                    }}
                    className="max-w-xs"
                  />
                )}
                <div className="grid gap-4 md:grid-cols-2">
                  <TextField
                    name="company"
                    label="Empresa"
                    value={draft.company}
                    onChange={(company) => set({ company })}
                  />
                  <TextField
                    name="role"
                    label="Cargo"
                    value={draft.role}
                    onChange={(role) => set({ role })}
                  />
                </div>
                <OptionalTextField
                  name="jobUrl"
                  label="Link da vaga (opcional)"
                  type="url"
                  value={draft.jobUrl}
                  onChange={(jobUrl) => set({ jobUrl })}
                />
                <LongField
                  name="description"
                  label="Descrição da vaga"
                  value={draft.description}
                  onChange={(description) => set({ description })}
                />
                <LongField
                  name="notes"
                  label="Anotações"
                  value={draft.notes}
                  onChange={(notes) => set({ notes })}
                />
              </Card>
              {locked ? (
                <Notice tone="info">
                  O currículo enviado está guardado e não muda mais. Para fazer
                  outra versão, use Duplicar.
                </Notice>
              ) : (
                <PathScope name="document">
                  <DocumentFields
                    document={draft.document}
                    onChange={(document: CvDocument) => set({ document })}
                  />
                </PathScope>
              )}
            </div>
          </PathScope>
        </IssuesProvider>

        <div className="space-y-4 self-start xl:sticky xl:top-20">
          {dirty && (
            <p className="text-xs text-soft">
              A prévia mostra a última versão salva.
            </p>
          )}
          <PdfPreview key={previewUrl} src={previewUrl} />
          <Card className="space-y-4">
            <CvChecklist report={saved.report} />
          </Card>
        </div>
      </div>
    </>
  );
}
