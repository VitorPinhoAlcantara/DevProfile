'use client';

import { createContext, type ReactNode, useContext } from 'react';
import {
  type PortfolioContent,
  type PortfolioSection,
  portfolioSchema,
} from '@devprofile/shared';
import { sectionLabels } from './labels';

export type ContentIssue = { path: string; label: string; message: string };

const fieldLabels: Record<string, string> = {
  fullName: 'Nome completo',
  headline: 'Cargo',
  availabilityNote: 'Nota de disponibilidade',
  cvSummary: 'Resumo do currículo',
  cvObjective: 'Objetivo do currículo',
  label: 'Rótulo',
  value: 'Texto exibido',
  href: 'Link',
  name: 'Nome',
  nameEn: 'Nome em inglês',
  company: 'Empresa / organização',
  companyUrl: 'Site da empresa',
  role: 'Cargo',
  start: 'Início',
  end: 'Fim',
  cvBullets: 'Bullets do currículo',
  skills: 'Tecnologias e habilidades',
  slug: 'Endereço (slug)',
  tagline: 'Frase curta',
  body: 'Página do projeto',
  links: 'Links',
  institution: 'Instituição',
  institutionShort: 'Sigla',
  degree: 'Curso',
  issuer: 'Emissor',
  issuedAt: 'Emitida em',
  expiresAt: 'Válida até',
  credentialUrl: 'Link de verificação',
  note: 'Observação',
  location: 'Local',
  summary: 'Resumo',
  period: 'Período',
};

type RawIssue = {
  code?: string;
  format?: unknown;
  message: string;
  path: PropertyKey[];
};

export function issueMessage(issue: RawIssue) {
  if (issue.code === 'too_small') return 'Preencha este campo.';
  if (issue.code === 'custom') return issue.message;
  if (issue.code === 'invalid_format') {
    return issue.format === 'url'
      ? 'Use um endereço completo, começando com https://.'
      : issue.message;
  }
  return 'Valor inválido.';
}

function itemName(item: unknown) {
  const { name, company, institution, label } = (item ?? {}) as Record<
    string,
    unknown
  >;
  const value = name ?? company ?? institution ?? label;
  const text =
    value && typeof value === 'object' && 'pt' in value ? value.pt : value;
  return typeof text === 'string' ? text.trim() : '';
}

function issueLabel(content: PortfolioContent, path: PropertyKey[]) {
  const [section, ...rest] = path;
  const parts = [sectionLabels[section as PortfolioSection]];
  let node: unknown = content[section as PortfolioSection];
  for (const key of rest) {
    node = (node as Record<PropertyKey, unknown> | undefined)?.[key];
    if (typeof key === 'number') {
      const name = itemName(node);
      parts.push(name ? `“${name}”` : `item ${key + 1}`);
    } else if (key === 'pt' || key === 'en') {
      parts.push(`${parts.pop()} (${key.toUpperCase()})`);
    } else if (fieldLabels[String(key)]) {
      parts.push(fieldLabels[String(key)]!);
    }
  }
  return parts.join(' › ');
}

export function findIssues(content: PortfolioContent): ContentIssue[] {
  const check = portfolioSchema.safeParse(content);
  if (check.success) return [];
  return check.error.issues.map((issue) => ({
    path: issue.path.join('.'),
    label: issueLabel(content, issue.path),
    message: issueMessage(issue),
  }));
}

const IssuesContext = createContext<ContentIssue[]>([]);
const PathContext = createContext('');

export const IssuesProvider = IssuesContext.Provider;

export function PathScope({
  name,
  children,
}: {
  name: string | number;
  children: ReactNode;
}) {
  const parent = useContext(PathContext);
  return (
    <PathContext.Provider value={parent ? `${parent}.${name}` : String(name)}>
      {children}
    </PathContext.Provider>
  );
}

export function useIssues(name: string) {
  const parent = useContext(PathContext);
  const issues = useContext(IssuesContext);
  const path = `${parent}.${name}`;
  const errorAt = (at: string) =>
    issues.find((i) => i.path === at || i.path.startsWith(`${at}.`))?.message;
  return { path, error: errorAt(path), errorAt };
}

const FOCUSABLE = 'input, textarea, select, button, summary';

export function focusPath(path: string) {
  const keys = path.split('.');
  while (keys.length > 0) {
    const target = document.querySelector<HTMLElement>(
      `[data-path="${CSS.escape(keys.join('.'))}"]`,
    );
    if (target) {
      for (
        let details = target.closest('details');
        details;
        details = details.parentElement?.closest('details') ?? null
      )
        details.open = true;
      const control = target.matches(FOCUSABLE)
        ? target
        : target.querySelector<HTMLElement>(FOCUSABLE);
      control?.focus({ preventScroll: true });
      control?.scrollIntoView({ block: 'center' });
      return;
    }
    keys.pop();
  }
}
