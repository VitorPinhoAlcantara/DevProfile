'use client';

import NextLink from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { type FormEvent, Suspense, useEffect, useState } from 'react';
import {
  type CvApplicationSummary,
  cvApplicationSchema,
  cvApplicationSummarySchema,
} from '@devprofile/shared';
import { AdminShell } from '@/components/admin/admin-shell';
import { statusLabels } from '@/components/admin/applications/labels';
import {
  Button,
  Card,
  EmptyState,
  Field,
  Notice,
  PageHeader,
  Select,
  TextArea,
  TextInput,
  formatDateTime,
} from '@/components/admin/ui';
import { AdminApiError, adminFetch } from '@/lib/admin-api';

export default function ApplicationsPage() {
  return (
    <AdminShell>
      <Suspense>
        <ApplicationsView />
      </Suspense>
    </AdminShell>
  );
}

function ApplicationsView() {
  const router = useRouter();
  const requestedCopy = useSearchParams().get('copy') ?? '';
  const [items, setItems] = useState<CvApplicationSummary[] | null>(null);
  const [form, setForm] = useState({
    company: '',
    role: '',
    jobUrl: '',
    description: '',
    lang: 'pt-BR',
    copyFrom: requestedCopy,
  });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    adminFetch('/cv/applications', cvApplicationSummarySchema.array())
      .then(setItems)
      .catch((err: Error) => setError(err.message));
  }, []);

  const set = (patch: Partial<typeof form>) =>
    setForm((f) => ({ ...f, ...patch }));

  const create = async (event: FormEvent) => {
    event.preventDefault();
    setSaving(true);
    setErrors({});
    setError(null);
    try {
      const created = await adminFetch(
        '/cv/applications',
        cvApplicationSchema,
        {
          method: 'POST',
          body: {
            ...form,
            jobUrl: form.jobUrl.trim() || null,
            copyFrom: form.copyFrom || null,
          },
        },
      );
      router.push(`/admin/applications/${created.id}`);
    } catch (err) {
      if (err instanceof AdminApiError && err.details.length)
        setErrors(
          Object.fromEntries(err.details.map((d) => [d.path, d.message])),
        );
      else setError((err as Error).message);
      setSaving(false);
    }
  };

  return (
    <>
      <PageHeader
        title="Vagas"
        method="POST"
        endpoint="/api/admin/cv/applications"
        description="Um currículo adaptado para cada vaga, sem mudar o site nem o currículo padrão. O arquivo enviado fica guardado aqui."
      />
      {error && (
        <div className="mb-4">
          <Notice tone="error">{error}</Notice>
        </div>
      )}

      <Card className="mb-6">
        <form onSubmit={(e) => void create(e)} className="space-y-4">
          <h2 className="font-medium text-fg">Nova vaga</h2>
          <div className="grid gap-4 md:grid-cols-2">
            <Field label="Empresa" error={errors.company}>
              {(control) => (
                <TextInput
                  {...control}
                  required
                  value={form.company}
                  onChange={(e) => set({ company: e.target.value })}
                />
              )}
            </Field>
            <Field label="Cargo" error={errors.role}>
              {(control) => (
                <TextInput
                  {...control}
                  required
                  value={form.role}
                  onChange={(e) => set({ role: e.target.value })}
                />
              )}
            </Field>
            <Field label="Link da vaga (opcional)" error={errors.jobUrl}>
              {(control) => (
                <TextInput
                  {...control}
                  type="url"
                  value={form.jobUrl}
                  placeholder="https://"
                  onChange={(e) => set({ jobUrl: e.target.value })}
                />
              )}
            </Field>
            <Field label="Começar a partir de" error={errors.copyFrom}>
              {(control) => (
                <Select
                  {...control}
                  value={form.copyFrom}
                  onChange={(e) => set({ copyFrom: e.target.value })}
                >
                  <option value="">Currículo padrão</option>
                  {items?.map((item) => (
                    <option key={item.id} value={item.id}>
                      {item.company}: {item.role}
                    </option>
                  ))}
                </Select>
              )}
            </Field>
            {!form.copyFrom && (
              <Field label="Idioma do currículo">
                {(control) => (
                  <Select
                    {...control}
                    value={form.lang}
                    onChange={(e) => set({ lang: e.target.value })}
                  >
                    <option value="pt-BR">Português</option>
                    <option value="en">Inglês</option>
                  </Select>
                )}
              </Field>
            )}
          </div>
          <Field
            label="Descrição da vaga (opcional)"
            hint="Cole o anúncio. O Claude lê este texto pelo MCP para adaptar o currículo."
            error={errors.description}
          >
            {(control) => (
              <TextArea
                {...control}
                rows={5}
                value={form.description}
                onChange={(e) => set({ description: e.target.value })}
              />
            )}
          </Field>
          <Button type="submit" variant="primary" disabled={saving}>
            {saving ? 'Criando…' : 'Criar currículo'}
          </Button>
        </form>
      </Card>

      {!items ? (
        !error && <p className="font-mono text-sm text-soft">Carregando…</p>
      ) : items.length === 0 ? (
        <EmptyState>Nenhuma vaga ainda. Crie a primeira acima.</EmptyState>
      ) : (
        <ul className="divide-y divide-line rounded-lg border border-line bg-panel">
          {items.map((item) => (
            <li key={item.id}>
              <NextLink
                href={`/admin/applications/${item.id}`}
                className="flex flex-wrap items-center gap-x-4 gap-y-1 px-4 py-3 hover:bg-panel-2"
              >
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-medium text-fg">
                    {item.role}
                  </span>
                  <span className="block truncate text-sm text-muted">
                    {item.company} ·{' '}
                    {item.lang === 'en' ? 'Inglês' : 'Português'}
                  </span>
                </span>
                <span className="text-xs text-soft">
                  {item.sentAt
                    ? `Enviado em ${formatDateTime(item.sentAt)}`
                    : `Criado em ${formatDateTime(item.createdAt)}`}
                </span>
                <span className="font-mono text-xs text-soft">
                  {item.clicks} {item.clicks === 1 ? 'clique' : 'cliques'}
                </span>
                <span className="rounded-full border border-line-strong px-2.5 py-0.5 text-xs text-fg">
                  {statusLabels[item.status]}
                </span>
              </NextLink>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
