'use client';

import { Undo2 } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import {
  type HistoryEntry,
  historyEntrySchema,
  savedContentSchema,
} from '@devprofile/shared';
import { AdminShell } from '@/components/admin/admin-shell';
import { sectionLabels } from '@/components/admin/content/labels';
import {
  Button,
  EmptyState,
  Notice,
  PageHeader,
  formatDateTime,
} from '@/components/admin/ui';
import { AdminApiError, adminFetch } from '@/lib/admin-api';

const MAX_LISTED = 8;

const describe = (entry: HistoryEntry) =>
  entry.changed.map((s) => sectionLabels[s]).join(', ');

function confirmText(entry: HistoryEntry, newer: HistoryEntry[]) {
  const when = formatDateTime(entry.createdAt);
  if (newer.length === 0)
    return `Desfazer ${describe(entry)}? O conteúdo volta a ser como era antes de ${when}.`;
  const lines = newer
    .slice(0, MAX_LISTED)
    .map((e) => `• ${formatDateTime(e.createdAt)}: ${describe(e)}`);
  if (newer.length > MAX_LISTED)
    lines.push(`e mais ${newer.length - MAX_LISTED}`);
  return [
    `Restaurar o conteúdo de antes de ${when}?`,
    `Além de ${describe(entry)}, isto também desfaz o que foi salvo depois:`,
    lines.join('\n'),
  ].join('\n\n');
}

export default function HistoryPage() {
  return (
    <AdminShell>
      <HistoryView />
    </AdminShell>
  );
}

function HistoryView() {
  const [entries, setEntries] = useState<HistoryEntry[] | null>(null);
  const [notice, setNotice] = useState<{
    tone: 'success' | 'error';
    text: string;
  } | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const list = await adminFetch('/history', historyEntrySchema.array());
      setEntries(list);
      return list;
    } catch (err) {
      setNotice({ tone: 'error', text: (err as Error).message });
      return null;
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const undo = async (entry: HistoryEntry) => {
    setBusy(entry.id);
    const list = await load();
    const position = list?.findIndex((e) => e.id === entry.id) ?? -1;
    const newer = list?.slice(0, position).filter((e) => e.changed.length > 0);
    if (position < 0 || !window.confirm(confirmText(entry, newer ?? []))) {
      setBusy(null);
      return;
    }
    try {
      await adminFetch(`/history/${entry.id}/restore`, savedContentSchema, {
        method: 'POST',
      });
      setNotice({
        tone: 'success',
        text: 'Alteração desfeita. O site já foi atualizado.',
      });
      await load();
    } catch (err) {
      setNotice({
        tone: 'error',
        text:
          err instanceof AdminApiError
            ? err.message
            : 'Não foi possível desfazer.',
      });
    } finally {
      setBusy(null);
    }
  };

  const latest = entries?.find((e) => e.changed.length > 0);

  return (
    <>
      <PageHeader
        title="Histórico"
        method="GET"
        endpoint="/api/admin/history"
        description="Cada salvamento guarda como o conteúdo era antes. Restaurar um item antigo também desfaz os que vieram depois, e tudo fica registrado aqui."
      />
      {notice && (
        <div className="mb-4">
          <Notice tone={notice.tone}>{notice.text}</Notice>
        </div>
      )}
      {!entries ? (
        <p className="font-mono text-sm text-soft">Carregando…</p>
      ) : entries.length === 0 ? (
        <EmptyState>Nenhuma alteração feita pelo painel ainda.</EmptyState>
      ) : (
        <ol className="divide-y divide-line rounded-lg border border-line bg-panel">
          {entries.map((entry) => (
            <li
              key={entry.id}
              className="flex flex-wrap items-center gap-3 px-4 py-3"
            >
              <span className="font-mono text-xs text-soft">
                {formatDateTime(entry.createdAt)}
              </span>
              <span className="order-last min-w-0 basis-full text-sm wrap-anywhere text-fg sm:order-none sm:flex-1">
                {entry.action === 'RESTORE' && (
                  <span className="mr-1.5 rounded bg-patch-soft px-1.5 py-px text-xs text-patch">
                    desfazer
                  </span>
                )}
                {entry.changed.length
                  ? entry.changed.map((s) => sectionLabels[s]).join(', ')
                  : 'Salvo sem mudanças'}
                {entry.actor && (
                  <span className="ml-2 text-xs text-soft">
                    por {entry.actor}
                  </span>
                )}
                {entry.details.length > 0 && (
                  <span className="mt-0.5 block text-xs text-muted">
                    {entry.details.join(' · ')}
                  </span>
                )}
              </span>
              <Button
                variant="ghost"
                className="ml-auto"
                disabled={busy !== null || entry.changed.length === 0}
                onClick={() => void undo(entry)}
              >
                <Undo2 className="size-4" aria-hidden />{' '}
                {busy === entry.id
                  ? 'Aguarde…'
                  : entry === latest
                    ? 'Desfazer'
                    : 'Restaurar'}
              </Button>
            </li>
          ))}
        </ol>
      )}
    </>
  );
}
