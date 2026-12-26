'use client';

import { ExternalLink, RotateCcw, Save } from 'lucide-react';
import { useRouter, useSearchParams } from 'next/navigation';
import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  adminContentSchema,
  type PortfolioContent,
  type PortfolioSection,
  portfolioSections,
  savedContentSchema,
} from '@devprofile/shared';
import { Button, Notice, PageHeader } from '@/components/admin/ui';
import { AdminApiError, adminFetch } from '@/lib/admin-api';
import { cn } from '@/lib/cn';
import {
  type ContentIssue,
  findIssues,
  focusPath,
  IssuesProvider,
  PathScope,
} from './issues';
import { sectionLabels } from './labels';
import {
  CertificationsSection,
  ContactsSection,
  EducationSection,
  ExperiencesSection,
  LanguagesSection,
  SettingsSection,
  SkillsSection,
} from './sections/list-sections';
import { ProfileSection } from './sections/profile-section';
import { ProjectsSection } from './sections/projects-section';
import type { SectionProps, Update } from './types';

const sectionViews: Record<
  PortfolioSection,
  (props: SectionProps) => React.ReactNode
> = {
  profile: ProfileSection,
  contacts: ContactsSection,
  skillCategories: SkillsSection,
  experiences: ExperiencesSection,
  projects: ProjectsSection,
  education: EducationSection,
  certifications: CertificationsSection,
  languages: LanguagesSection,
  settings: SettingsSection,
};

function normalize(content: PortfolioContent): PortfolioContent {
  const clean = (lines: string[]) => lines.map((l) => l.trim()).filter(Boolean);
  return {
    ...content,
    experiences: content.experiences.map((e) => ({
      ...e,
      cvBullets: { pt: clean(e.cvBullets.pt), en: clean(e.cvBullets.en) },
    })),
    projects: content.projects.map((p) => ({
      ...p,
      cvBullets: { pt: clean(p.cvBullets.pt), en: clean(p.cvBullets.en) },
    })),
  };
}

const DRAFT_KEY = 'dp-admin-draft';
const NO_ISSUES: ContentIssue[] = [];
const MAX_LISTED_ISSUES = 12;

type StoredDraft = { version: string; content: PortfolioContent };

type Status =
  | { kind: 'idle' }
  | { kind: 'saved' }
  | { kind: 'conflict' }
  | { kind: 'restored' }
  | { kind: 'invalid' }
  | { kind: 'error'; message: string };

export function ContentEditor() {
  const router = useRouter();
  const params = useSearchParams();
  const requested = params.get('section') as PortfolioSection | null;
  const section: PortfolioSection =
    requested && portfolioSections.includes(requested) ? requested : 'profile';

  const [draft, setDraft] = useState<PortfolioContent | null>(null);
  const [saved, setSaved] = useState<string>('');
  const [version, setVersion] = useState('');
  const [saving, setSaving] = useState(false);
  const [status, setStatus] = useState<Status>({ kind: 'idle' });
  const [loadError, setLoadError] = useState<string | null>(null);

  const [focusOn, setFocusOn] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const data = await adminFetch('/content', adminContentSchema);
      const stored = sessionStorage.getItem(DRAFT_KEY);
      const pending = stored ? (JSON.parse(stored) as StoredDraft) : null;
      setDraft(pending?.content ?? data.content);
      setSaved(JSON.stringify(normalize(data.content)));
      setVersion(pending?.version ?? data.version);
      setStatus({
        kind: !pending
          ? 'idle'
          : pending.version === data.version
            ? 'restored'
            : 'conflict',
      });
    } catch (err) {
      setLoadError((err as Error).message);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const dirty = useMemo(
    () => draft !== null && JSON.stringify(normalize(draft)) !== saved,
    [draft, saved],
  );

  useEffect(() => {
    if (!draft) return;
    if (dirty)
      sessionStorage.setItem(
        DRAFT_KEY,
        JSON.stringify({ version, content: draft } satisfies StoredDraft),
      );
    else sessionStorage.removeItem(DRAFT_KEY);
  }, [dirty, draft, version]);

  const issues = useMemo(
    () =>
      draft && status.kind === 'invalid'
        ? findIssues(normalize(draft))
        : NO_ISSUES,
    [draft, status.kind],
  );

  useEffect(() => {
    if (!focusOn?.startsWith(section)) return;
    focusPath(focusOn);
    setFocusOn(null);
  }, [focusOn, section]);

  useEffect(() => {
    if (!dirty) return;
    const warn = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [dirty]);

  const update: Update = useCallback((recipe) => {
    setDraft((current) => {
      if (!current) return current;
      const next = structuredClone(current);
      recipe(next);
      return next;
    });
    setStatus((s) => (s.kind === 'saved' ? { kind: 'idle' } : s));
  }, []);

  const save = async (confirmPages = false) => {
    if (!draft) return;
    const content = normalize(draft);
    const [firstIssue] = findIssues(content);
    if (firstIssue) {
      setStatus({ kind: 'invalid' });
      goToIssue(firstIssue);
      return;
    }
    setSaving(true);
    try {
      const result = await adminFetch('/content', savedContentSchema, {
        method: 'PUT',
        body: { content, version, confirmPages },
      });
      setVersion(result.version);
      setSaved(JSON.stringify(content));
      setDraft(content);
      setStatus({ kind: 'saved' });
    } catch (err) {
      if (err instanceof AdminApiError && err.code === 'VERSION_CONFLICT') {
        setStatus({ kind: 'conflict' });
      } else if (err instanceof AdminApiError && err.code === 'CV_PAGES') {
        if (window.confirm(err.message)) await save(true);
      } else if (err instanceof AdminApiError && err.details.length) {
        setStatus({
          kind: 'error',
          message: err.details.map((d) => `${d.path}: ${d.message}`).join('; '),
        });
      } else {
        setStatus({ kind: 'error', message: (err as Error).message });
      }
    } finally {
      setSaving(false);
    }
  };

  const reloadSaved = () => {
    sessionStorage.removeItem(DRAFT_KEY);
    void load();
  };

  const discard = () => {
    if (window.confirm('Descartar as alterações não salvas?')) reloadSaved();
  };

  const go = (next: PortfolioSection) =>
    router.replace(`/admin/content?section=${next}`, { scroll: false });

  const goToIssue = ({ path }: ContentIssue) => {
    const target = path.split('.')[0] as PortfolioSection;
    if (target !== section) go(target);
    setFocusOn(path);
  };

  if (loadError) return <Notice tone="error">{loadError}</Notice>;
  if (!draft)
    return <p className="font-mono text-sm text-soft">Carregando conteúdo…</p>;

  const View = sectionViews[section];

  return (
    <>
      <PageHeader
        title="Conteúdo"
        method="PUT"
        endpoint="/api/admin/content"
        description="Edite em português e inglês. Ao salvar, o site é atualizado na hora e a versão anterior fica no histórico."
        actions={
          <a
            href="/"
            target="_blank"
            className="inline-flex h-9 items-center gap-1.5 px-2 text-sm text-muted hover:text-fg"
          >
            <ExternalLink className="size-4" aria-hidden /> Ver site
          </a>
        }
      />

      <div className="sticky top-0 z-20 -mx-4 mb-5 flex flex-wrap items-center gap-3 border-b border-line bg-bg/90 px-4 py-3 backdrop-blur sm:-mx-8 sm:px-8">
        <span className={cn('text-sm', dirty ? 'text-post' : 'text-soft')}>
          {dirty ? '● Alterações não salvas' : 'Tudo salvo'}
        </span>
        {issues[0] && (
          <button
            type="button"
            onClick={() => goToIssue(issues[0]!)}
            className="text-sm text-del underline underline-offset-4 pointer-coarse:min-h-11"
          >
            {issues.length === 1
              ? '1 campo para corrigir'
              : `${issues.length} campos para corrigir`}
          </button>
        )}
        <span className="ml-auto flex gap-2">
          <Button variant="ghost" onClick={discard} disabled={!dirty || saving}>
            <RotateCcw className="size-4" aria-hidden /> Descartar
          </Button>
          <Button
            variant="primary"
            onClick={() => void save()}
            disabled={!dirty || saving}
          >
            <Save className="size-4" aria-hidden />{' '}
            {saving ? 'Salvando…' : 'Salvar e publicar'}
          </Button>
        </span>
      </div>

      <div className="mb-5 space-y-2">
        {status.kind === 'saved' && (
          <Notice tone="success">Salvo. O site já mostra a nova versão.</Notice>
        )}
        {status.kind === 'restored' && dirty && (
          <Notice tone="info">
            Recuperamos as alterações que você ainda não tinha salvado.
          </Notice>
        )}
        {status.kind === 'error' && (
          <Notice tone="error">{status.message}</Notice>
        )}
        {status.kind === 'conflict' && (
          <Notice tone="error">
            O conteúdo foi alterado em outra aba ou sessão depois que você abriu
            o editor.{' '}
            <button type="button" className="underline" onClick={reloadSaved}>
              Recarregar a versão atual
            </button>{' '}
            (suas alterações daqui serão perdidas).
          </Notice>
        )}
        {issues.length > 0 && (
          <Notice tone="error">
            <p className="mb-1 font-medium">Corrija antes de salvar:</p>
            <ul className="list-disc space-y-0.5 pl-5">
              {issues.slice(0, MAX_LISTED_ISSUES).map((issue) => (
                <li key={`${issue.path} ${issue.message}`}>
                  <button
                    type="button"
                    onClick={() => goToIssue(issue)}
                    className="text-left underline underline-offset-4 pointer-coarse:min-h-11"
                  >
                    {issue.label}
                  </button>
                  : {issue.message}
                </li>
              ))}
              {issues.length > MAX_LISTED_ISSUES && (
                <li>e mais {issues.length - MAX_LISTED_ISSUES}</li>
              )}
            </ul>
          </Notice>
        )}
      </div>

      <div className="lg:grid lg:grid-cols-[11rem_minmax(0,1fr)] lg:gap-8">
        <nav
          aria-label="Seções do conteúdo"
          className="mb-5 flex gap-1 overflow-x-auto lg:sticky lg:top-20 lg:mb-0 lg:block lg:self-start"
        >
          {portfolioSections.map((option) => (
            <button
              key={option}
              type="button"
              onClick={() => go(option)}
              aria-current={option === section ? 'page' : undefined}
              className={cn(
                'block shrink-0 rounded-md px-3 py-1.5 text-left text-sm transition lg:w-full',
                option === section
                  ? 'bg-panel-2 text-fg'
                  : 'text-muted hover:text-fg',
              )}
            >
              {sectionLabels[option]}
            </button>
          ))}
        </nav>
        <div className="min-w-0">
          <IssuesProvider value={issues}>
            <PathScope name={section}>
              <View content={draft} update={update} />
            </PathScope>
          </IssuesProvider>
        </div>
      </div>
    </>
  );
}
