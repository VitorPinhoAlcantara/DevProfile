'use client';

import { ImagePlus } from 'lucide-react';
import { useRef, useState } from 'react';
import type { LocalizedText } from '@devprofile/shared';
import {
  MediaPickerDialog,
  useMediaLibrary,
} from '@/components/admin/media-library';
import { Button, FieldNote, TextArea } from '@/components/admin/ui';
import { Markdown } from '@/components/markdown';
import { cn } from '@/lib/cn';
import { useIssues } from './issues';

type Lang = 'pt' | 'en';

export function MarkdownEditor({
  value,
  onChange,
}: {
  value: LocalizedText | null;
  onChange: (value: LocalizedText | null) => void;
}) {
  const [lang, setLang] = useState<Lang>('pt');
  const [mode, setMode] = useState<'write' | 'split' | 'preview'>('split');
  const [picking, setPicking] = useState(false);
  const { path, errorAt } = useIssues('body');
  const missing = (['pt', 'en'] as const).filter((l) =>
    errorAt(`${path}.${l}`),
  );
  const textarea = useRef<HTMLTextAreaElement>(null);
  const current = value ?? { pt: '', en: '' };
  const { items: media } = useMediaLibrary();
  const usedImages = [
    ...new Set(
      [...current[lang].matchAll(/\/api\/media\/([\w-]+\.\w+)/g)].map(
        (m) => m[1]!,
      ),
    ),
  ].map((key) => ({
    key,
    name: media?.find((item) => item.key === key)?.originalName ?? key,
  }));

  const set = (text: string) => {
    const next = { ...current, [lang]: text };
    // Both empty means "no page": the site falls back to the short summary.
    onChange(next.pt.trim() === '' && next.en.trim() === '' ? null : next);
  };

  const insertAtCursor = (snippet: string) => {
    const el = textarea.current;
    const text = current[lang];
    const start = el?.selectionStart ?? text.length;
    const end = el?.selectionEnd ?? text.length;
    set(`${text.slice(0, start)}${snippet}${text.slice(end)}`);
  };

  return (
    <div data-path={path}>
      <div className="mb-1.5 flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm text-muted">Página do projeto (Markdown)</p>
        <div className="flex flex-wrap items-center gap-1">
          {(['pt', 'en'] as const).map((option) => (
            <Tab
              key={option}
              active={lang === option}
              onClick={() => setLang(option)}
            >
              {option.toUpperCase()}
            </Tab>
          ))}
          <span className="mx-1 h-4 w-px bg-line" />
          <Tab active={mode === 'write'} onClick={() => setMode('write')}>
            Escrever
          </Tab>
          <Tab active={mode === 'split'} onClick={() => setMode('split')}>
            Lado a lado
          </Tab>
          <Tab active={mode === 'preview'} onClick={() => setMode('preview')}>
            Pré-visualizar
          </Tab>
        </div>
      </div>

      <div className={cn(mode === 'split' && 'grid gap-4 lg:grid-cols-2')}>
        {mode !== 'preview' && (
          <div className="min-w-0">
            <TextArea
              ref={textarea}
              aria-label={`Página do projeto em ${lang.toUpperCase()}`}
              aria-invalid={missing.includes(lang) || undefined}
              data-path={`${path}.${lang}`}
              rows={18}
              value={current[lang]}
              onChange={(e) => set(e.target.value)}
              className="font-mono text-[0.8125rem]"
              placeholder={
                '## Sobre o projeto\n\nO que ele resolve, como funciona, qual foi a sua parte…'
              }
            />
            {usedImages.length > 0 && (
              <ul
                className="mt-2 flex flex-wrap gap-2"
                aria-label="Imagens no texto"
              >
                {usedImages.map((image) => (
                  <li
                    key={image.key}
                    className="flex max-w-60 items-center gap-2 rounded-md border border-line bg-panel-2 py-1 pr-2 pl-1 text-xs text-muted"
                  >
                    <img
                      src={`/api/media/${image.key}?w=320`}
                      alt=""
                      className="size-7 shrink-0 rounded object-cover"
                    />
                    <span className="truncate" title={image.name}>
                      {image.name}
                    </span>
                  </li>
                ))}
              </ul>
            )}
            <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
              <Button onClick={() => setPicking(true)}>
                <ImagePlus className="size-4" aria-hidden />
                Inserir imagem
              </Button>
              <p className="text-xs text-soft">
                Títulos com <code>##</code>, listas com <code>-</code>, tabelas
                e <code>&gt; citações</code>. A legenda da imagem vem do texto
                entre colchetes.
              </p>
            </div>
          </div>
        )}
        {mode !== 'write' && (
          <div
            className={cn(
              'min-h-40 min-w-0 overflow-auto rounded-md border border-line bg-bg p-5',
              mode === 'split' && 'lg:max-h-[34rem]',
            )}
          >
            {current[lang].trim() ? (
              <Markdown>{current[lang]}</Markdown>
            ) : (
              <p className="text-sm text-soft">Nada para mostrar ainda.</p>
            )}
          </div>
        )}
      </div>

      <FieldNote
        error={
          missing.length > 0
            ? `Falta o texto em ${missing.map((l) => l.toUpperCase()).join(' e ')}. Preencha os dois idiomas ou deixe os dois vazios.`
            : undefined
        }
      />

      <MediaPickerDialog
        open={picking}
        onClose={() => setPicking(false)}
        onPick={(item) => {
          setPicking(false);
          insertAtCursor(`\n![Descreva a imagem](${item.url})\n`);
        }}
      />
    </div>
  );
}

function Tab({
  active,
  onClick,
  children,
}: {
  active: boolean;
  onClick: () => void;
  children: string;
}) {
  return (
    <button
      type="button"
      aria-pressed={active}
      onClick={onClick}
      className={cn(
        'rounded px-2 py-1 text-xs transition',
        active ? 'bg-panel-2 text-fg' : 'text-soft hover:text-muted',
      )}
    >
      {children}
    </button>
  );
}
