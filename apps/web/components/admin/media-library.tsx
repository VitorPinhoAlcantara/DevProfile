'use client';

import { ImagePlus, Upload, X } from 'lucide-react';
import {
  type ChangeEvent,
  useCallback,
  useEffect,
  useRef,
  useState,
} from 'react';
import { type MediaItem, mediaItemSchema } from '@devprofile/shared';
import { Button, Notice } from '@/components/admin/ui';
import { adminFetch } from '@/lib/admin-api';
import { cn } from '@/lib/cn';

export async function uploadImage(file: File): Promise<MediaItem> {
  const form = new FormData();
  form.append('file', file);
  return adminFetch('/media', mediaItemSchema, { method: 'POST', body: form });
}

export function useMediaLibrary() {
  const [items, setItems] = useState<MediaItem[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  const reload = useCallback(async () => {
    try {
      setItems(await adminFetch('/media', mediaItemSchema.array()));
    } catch (err) {
      setError((err as Error).message);
    }
  }, []);

  useEffect(() => {
    void reload();
  }, [reload]);

  return { items, error, reload, setError };
}

export function UploadButton({
  onUploaded,
  label = 'Enviar imagem',
}: {
  onUploaded: (item: MediaItem) => void;
  label?: string;
}) {
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const onFile = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    setBusy(true);
    setError(null);
    try {
      onUploaded(await uploadImage(file));
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <span className="inline-flex flex-col gap-1">
      <input
        ref={input}
        type="file"
        accept="image/jpeg,image/png,image/webp,image/gif"
        className="hidden"
        onChange={onFile}
      />
      <Button onClick={() => input.current?.click()} disabled={busy}>
        <Upload className="size-4" aria-hidden />
        {busy ? 'Enviando…' : label}
      </Button>
      {error && <span className="text-xs text-del">{error}</span>}
    </span>
  );
}

export function MediaGrid({
  items,
  selectedRef,
  onPick,
}: {
  items: MediaItem[];
  selectedRef?: string | null;
  onPick: (item: MediaItem) => void;
}) {
  return (
    <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
      {items.map((item) => (
        <li key={item.id}>
          <button
            type="button"
            onClick={() => onPick(item)}
            className={cn(
              'block w-full overflow-hidden rounded-md border text-left transition',
              selectedRef === item.ref
                ? 'border-accent ring-2 ring-accent/40'
                : 'border-line hover:border-line-strong',
            )}
          >
            <img
              src={item.url}
              alt=""
              loading="lazy"
              className="aspect-video w-full bg-panel-2 object-cover object-top"
            />
            <span className="block truncate px-2 py-1 text-xs text-soft">
              {item.originalName}
            </span>
          </button>
        </li>
      ))}
    </ul>
  );
}

export function MediaPickerDialog({
  open,
  onClose,
  onPick,
  selectedRef,
}: {
  open: boolean;
  onClose: () => void;
  onPick: (item: MediaItem) => void;
  selectedRef?: string | null;
}) {
  const library = useMediaLibrary();
  const dialog = useRef<HTMLDialogElement>(null);
  const opener = useRef<HTMLElement | null>(null);

  useEffect(() => {
    if (!open || !dialog.current) return;
    if (!dialog.current.open) {
      opener.current = document.activeElement as HTMLElement | null;
      dialog.current.showModal();
    }
    return () => opener.current?.focus();
  }, [open]);

  if (!open) return null;

  return (
    <dialog
      ref={dialog}
      aria-label="Escolher imagem"
      className="m-auto max-h-[85vh] w-[calc(100%-2rem)] max-w-4xl overflow-y-auto rounded-xl border border-line-strong bg-panel text-fg backdrop:bg-black/60"
      onClose={onClose}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="p-5">
        <div className="mb-4 flex items-center justify-between gap-3">
          <h2 className="font-medium text-fg">Escolher imagem</h2>
          <div className="flex items-center gap-2">
            <UploadButton
              onUploaded={(item) => {
                void library.reload();
                onPick(item);
              }}
            />
            <button
              type="button"
              onClick={onClose}
              aria-label="Fechar"
              className="flex size-8 items-center justify-center rounded-md text-soft hover:bg-panel-2"
            >
              <X className="size-4" aria-hidden />
            </button>
          </div>
        </div>
        {library.error && <Notice tone="error">{library.error}</Notice>}
        {!library.items ? (
          <p className="font-mono text-sm text-soft">Carregando…</p>
        ) : library.items.length === 0 ? (
          <p className="text-sm text-soft">
            Nenhuma imagem ainda. Envie a primeira.
          </p>
        ) : (
          <MediaGrid
            items={library.items}
            selectedRef={selectedRef}
            onPick={onPick}
          />
        )}
      </div>
    </dialog>
  );
}

export function ImageField({
  label,
  value,
  onChange,
  hint,
  round = false,
}: {
  label: string;
  value: string | null;
  onChange: (value: string | null) => void;
  hint?: string;
  round?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const url = value ? `/api/media/${value.replace(/^media:/, '')}` : null;

  return (
    <div>
      <p className="mb-1.5 text-sm text-muted">{label}</p>
      <div className="flex flex-wrap items-start gap-3">
        {url ? (
          <img
            src={url}
            alt=""
            className={cn(
              'border border-line object-cover',
              round
                ? 'size-28 rounded-full object-center'
                : 'h-28 w-48 rounded-md object-top',
            )}
          />
        ) : (
          <div className="flex h-28 w-48 items-center justify-center rounded-md border border-dashed border-line text-soft">
            <ImagePlus className="size-6" aria-hidden />
          </div>
        )}
        <div className="flex flex-col gap-2">
          <Button onClick={() => setOpen(true)}>
            {url ? 'Trocar imagem' : 'Escolher imagem'}
          </Button>
          {url && (
            <Button variant="ghost" onClick={() => onChange(null)}>
              Remover
            </Button>
          )}
        </div>
      </div>
      {hint && <p className="mt-1 text-xs text-soft">{hint}</p>}
      <MediaPickerDialog
        open={open}
        selectedRef={value}
        onClose={() => setOpen(false)}
        onPick={(item) => {
          onChange(item.ref);
          setOpen(false);
        }}
      />
    </div>
  );
}
