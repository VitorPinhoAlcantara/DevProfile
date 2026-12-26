import {
  CV_HREF,
  type CvDocument,
  type CvSectionKey,
  type cvProfiles,
  type Locale,
  type PortfolioContent,
} from '@devprofile/shared';

type CvProfile = (typeof cvProfiles)[number];

// Everything the CV template needs, already translated and formatted, so the
// Typst/DOCX templates only lay text out. Follows the spec in
// docs/research/modelos-de-curriculo/relatorio.md.

export type CvData = CvDocument & { title: string };

export const sectionOrder: Record<CvProfile, CvSectionKey[]> = {
  JUNIOR: [
    'intro',
    'experience',
    'education',
    'projects',
    'skills',
    'certifications',
    'languages',
  ],
  INTERNSHIP: [
    'intro',
    'education',
    'experience',
    'projects',
    'skills',
    'certifications',
    'languages',
  ],
};

/** More than this turns the project line into a keyword list; the skills section has the rest. */
const MAX_STACK = 6;

const MONTHS_PT = [
  'jan.',
  'fev.',
  'mar.',
  'abr.',
  'maio',
  'jun.',
  'jul.',
  'ago.',
  'set.',
  'out.',
  'nov.',
  'dez.',
];

const MONTHS_EN = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
];

export function cvDate(value: string, lang: 'pt' | 'en') {
  const [year, month] = value.split('-');
  if (!month) return year!;
  const months = lang === 'en' ? MONTHS_EN : MONTHS_PT;
  return `${months[Number(month) - 1]} ${year}`;
}

const numericDate = (value: string) => value.split('-').reverse().join('/');

export function cvPeriod(
  period: { start: string; end: string | null },
  lang: 'pt' | 'en',
) {
  if (period.end === period.start) return cvDate(period.start, lang);
  const end = period.end
    ? cvDate(period.end, lang)
    : lang === 'en'
      ? 'Present'
      : 'Atual';
  return `${cvDate(period.start, lang)} – ${end}`;
}

const LEVELS: Record<string, { pt: string; en: string }> = {
  BASIC: { pt: 'Básico', en: 'Basic' },
  INTERMEDIATE: { pt: 'Intermediário', en: 'Intermediate' },
  ADVANCED: { pt: 'Avançado', en: 'Advanced' },
  FLUENT: { pt: 'Fluente', en: 'Fluent' },
  NATIVE: { pt: 'Língua materna', en: 'Native' },
};

const HEADINGS = {
  pt: {
    summary: 'Resumo Profissional',
    objective: 'Objetivo',
    skills: 'Competências',
    experience: 'Experiência Profissional',
    projects: 'Projetos',
    education: 'Formação Acadêmica',
    certifications: 'Certificações',
    languages: 'Idiomas',
  },
  en: {
    summary: 'Professional Summary',
    objective: 'Objective',
    skills: 'Skills',
    experience: 'Professional Experience',
    projects: 'Projects',
    education: 'Education',
    certifications: 'Certifications',
    languages: 'Languages',
  },
};

export type CvLinker = (key: string, href: string) => string;

export const toKey = (text: string) =>
  text
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');

export function buildCvDocument(
  content: PortfolioContent,
  locale: Locale,
): CvDocument {
  const lang = locale === 'en' ? 'en' : 'pt';
  const h = HEADINGS[lang];
  const { profile, settings } = content;
  const internship = settings.cvProfile === 'INTERNSHIP';

  const usedKeys = new Set<string>();
  const uniqueKey = (name: string) => {
    const base = name.slice(0, 70);
    let key = base;
    for (let n = 2; usedKeys.has(key); n++) key = `${base}-${n}`;
    usedKeys.add(key);
    return key;
  };

  const softNames = new Set(
    content.skillCategories
      .filter((c) => c.kind === 'SOFT')
      .flatMap((c) => c.skills.map((s) => s.name)),
  );
  const catalog = content.skillCategories.flatMap((c) => c.skills);
  const skillLabel = (skill: { name: string; nameEn: string | null }) =>
    lang === 'en' ? (skill.nameEn ?? skill.name) : skill.name;
  // Stack lines only list technologies that are themselves marked for the CV,
  // in catalog order (languages first…), so stacks read the same way across projects.
  const techStack = (names: string[]) =>
    catalog
      .filter(
        (s) => s.showOnCv && names.includes(s.name) && !softNames.has(s.name),
      )
      .slice(0, MAX_STACK)
      .map(skillLabel);

  return {
    lang,
    font: settings.cvFont === 'SERIF' ? 'serif' : 'sans',
    name: profile.fullName,
    headline: profile.headline[lang],
    intro: internship ? profile.cvObjective[lang] : profile.cvSummary[lang],
    order: sectionOrder[settings.cvProfile],
    headings: {
      intro: internship ? h.objective : h.summary,
      skills: h.skills,
      experience: h.experience,
      projects: h.projects,
      education: h.education,
      certifications: h.certifications,
      languages: h.languages,
    },
    contacts: content.contacts.map((c) => ({
      key: uniqueKey(c.kind.toLowerCase()),
      text: c.kind === 'LINKEDIN' || c.kind === 'GITHUB' ? c.label : c.value,
      url: CV_HREF.test(c.href) ? c.href : null,
      show: c.showOnCv,
    })),
    skills: content.skillCategories.map((category) => {
      const items = category.skills.filter((s) => s.showOnCv).map(skillLabel);
      return { label: category.name[lang], items, show: items.length > 0 };
    }),
    experience: content.experiences.map((e) => ({
      role:
        e.employmentType === 'VOLUNTEER'
          ? `${e.role[lang]} (${lang === 'en' ? 'Volunteer' : 'Voluntário'})`
          : e.role[lang],
      company: e.company,
      period: cvPeriod(e.period, lang),
      bullets: e.cvBullets[lang].length ? e.cvBullets[lang] : [e.summary[lang]],
      show: e.showOnCv,
    })),
    projects: content.projects.map((p) => {
      const site = p.links.find((l) => l.kind === 'WEBSITE') ?? p.links[0];
      return {
        name: lang === 'en' ? (p.nameEn ?? p.name) : p.name,
        stack: techStack(p.skills).join(', ') || null,
        link: site ? { key: uniqueKey(`p-${p.slug}`), url: site.href } : null,
        period: p.period ? cvPeriod(p.period, lang) : null,
        bullets: p.cvBullets[lang].length
          ? p.cvBullets[lang]
          : [p.tagline[lang]],
        show: p.showOnCv,
      };
    }),
    education: content.education.map((e) => ({
      degree: e.degree[lang],
      institution: e.institutionShort
        ? `${e.institution} (${e.institutionShort})`
        : e.institution,
      detail:
        e.endIsExpected && e.period.end
          ? lang === 'en'
            ? `Expected graduation: ${cvDate(e.period.end, lang)}.`
            : `Previsão de conclusão em ${numericDate(e.period.end)}.`
          : null,
      period: cvPeriod(e.period, lang),
      show: e.showOnCv,
    })),
    certifications: content.certifications.map((c) => ({
      name: c.name,
      detail: c.expiresAt
        ? lang === 'en'
          ? `${c.issuer}. Valid until ${cvDate(c.expiresAt, lang)}.`
          : `${c.issuer}. Válida até ${numericDate(c.expiresAt)}.`
        : `${c.issuer}.`,
      period: c.expiresAt
        ? `${cvDate(c.issuedAt, lang)} – ${cvDate(c.expiresAt, lang)}`
        : cvDate(c.issuedAt, lang),
      link: c.credentialUrl
        ? { key: uniqueKey(`cert-${toKey(c.name)}`), url: c.credentialUrl }
        : null,
      show: c.showOnCv,
    })),
    languages: content.languages.map((l) => ({
      name: l.name[lang],
      level: LEVELS[l.level]![lang],
      show: l.showOnCv,
    })),
  };
}

export function toCvData(
  document: CvDocument,
  link: CvLinker = (_, href) => href,
): CvData {
  const shown = <T extends { show: boolean }>(items: T[]) =>
    items.filter((item) => item.show);
  const linked = <T extends { link: { key: string; url: string } | null }>(
    item: T,
  ) => ({
    ...item,
    link: item.link && {
      ...item.link,
      url: link(item.link.key, item.link.url),
    },
  });
  return {
    ...document,
    title:
      document.lang === 'en'
        ? `${document.name} — Resume`
        : `${document.name} — Currículo`,
    contacts: shown(document.contacts).map((c) => ({
      ...c,
      url: c.url?.startsWith('http') ? link(c.key, c.url) : c.url,
    })),
    skills: shown(document.skills).filter((s) => s.items.length > 0),
    experience: shown(document.experience),
    projects: shown(document.projects).map(linked),
    education: shown(document.education),
    certifications: shown(document.certifications).map(linked),
    languages: shown(document.languages),
  };
}

export const buildCvData = (
  content: PortfolioContent,
  locale: Locale,
  link?: CvLinker,
) => toCvData(buildCvDocument(content, locale), link);

export const visibleSections = (data: CvData) =>
  data.order.filter((key) => data[key].length > 0);

export function cvLinkTargets(document: CvDocument): Map<string, string> {
  return new Map(
    [
      ...document.contacts,
      ...document.projects.flatMap((p) => p.link ?? []),
      ...document.certifications.flatMap((c) => c.link ?? []),
    ].flatMap(({ key, url }) =>
      url?.startsWith('http') ? [[key, url] as const] : [],
    ),
  );
}
