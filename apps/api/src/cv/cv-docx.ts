import {
  AlignmentType,
  BorderStyle,
  Document,
  ExternalHyperlink,
  LevelFormat,
  Packer,
  Paragraph,
  TabStopType,
  TextRun,
} from 'docx';
import type { CvSectionKey } from '@devprofile/shared';
import { type CvData, visibleSections } from './cv-data.js';

// Word version of the same CV. Gupy says it reads .docx best, so this mirrors the
// PDF with plain paragraphs only: no tables, text boxes, headers or images.

const ACCENT = '1E40AF';
const MUTED = '4B5563';
const SIZE = 21; // half-points: 10.5pt
// A4 is 11906 twips wide; 1.4 cm margins are ~794 twips each.
const MARGIN = 794;
const RIGHT_TAB = 11906 - MARGIN * 2;

const BULLET_RIGHT = 1700;
const SKILL_TAB = 2300;
const MIDDLE = Math.round(RIGHT_TAB / 2);

type RunOptions = {
  bold?: boolean;
  italics?: boolean;
  size?: number;
  color?: string;
};

const run = (text: string, options: RunOptions = {}) =>
  new TextRun({ text, size: SIZE, ...options });

const linkRun = (
  text: string,
  url: string | null | undefined,
  options: RunOptions = {},
) =>
  url
    ? new ExternalHyperlink({
        link: url,
        children: [
          new TextRun({ text, size: SIZE, underline: {}, ...options }),
        ],
      })
    : run(text, options);

const heading = (title: string) =>
  new Paragraph({
    keepNext: true,
    spacing: { before: 200, after: 80 },
    border: {
      top: { style: BorderStyle.SINGLE, size: 6, color: ACCENT, space: 6 },
    },
    children: [run(title.toUpperCase(), { color: ACCENT, size: 20 })],
  });

const headline = (
  children: (TextRun | ExternalHyperlink)[],
  date: string | null,
) =>
  new Paragraph({
    keepNext: true,
    spacing: { before: 120, after: 40 },
    tabStops: [{ type: TabStopType.RIGHT, position: RIGHT_TAB }],
    children: date
      ? [...children, run(`\t${date}`, { color: MUTED })]
      : children,
  });

const bullet = (text: string) =>
  new Paragraph({
    numbering: { reference: 'bullets', level: 0 },
    indent: { left: 240, hanging: 180, right: BULLET_RIGHT },
    children: [run(text)],
  });

const plain = (text: string) => new Paragraph({ children: [run(text)] });

function sectionContent(key: CvSectionKey, data: CvData): Paragraph[] {
  switch (key) {
    case 'intro':
      return [plain(data.intro)];
    case 'skills':
      return data.skills.map(
        (s) =>
          new Paragraph({
            spacing: { after: 60 },
            indent: { left: SKILL_TAB, hanging: SKILL_TAB },
            tabStops: [{ type: TabStopType.LEFT, position: SKILL_TAB }],
            children: [
              run(s.label, { color: MUTED }),
              run(`\t${s.items.join('  •  ')}`),
            ],
          }),
      );
    case 'experience':
      return data.experience.flatMap((job) => [
        headline(
          [run(`${job.role}, ${job.company}`, { bold: true })],
          job.period,
        ),
        ...job.bullets.map(bullet),
      ]);
    case 'projects':
      return data.projects.flatMap((p) => [
        headline(
          [
            linkRun(p.name, p.link?.url, { bold: true }),
            ...(p.stack ? [run(` | ${p.stack}`, { bold: true })] : []),
          ],
          p.period,
        ),
        ...p.bullets.map(bullet),
      ]);
    case 'education':
      return data.education.flatMap((e) => [
        headline(
          [run(`${e.degree}, ${e.institution}`, { bold: true })],
          e.period,
        ),
        ...(e.detail ? [plain(e.detail)] : []),
      ]);
    case 'certifications':
      return data.certifications.flatMap((c) => [
        headline([linkRun(c.name, c.link?.url, { bold: true })], c.period),
        plain(c.detail),
      ]);
    case 'languages':
      return Array.from(
        { length: Math.ceil(data.languages.length / 2) },
        (_, row) =>
          new Paragraph({
            tabStops: [
              { type: TabStopType.RIGHT, position: MIDDLE - 200 },
              { type: TabStopType.LEFT, position: MIDDLE + 200 },
              { type: TabStopType.RIGHT, position: RIGHT_TAB },
            ],
            children: data.languages
              .slice(row * 2, row * 2 + 2)
              .flatMap((l, column) => [
                run(`${column ? '\t' : ''}${l.name}`),
                run(`\t${l.level}`, { color: MUTED }),
              ]),
          }),
      );
  }
}

export async function renderCvDocx(data: CvData): Promise<Buffer> {
  const contactRuns = data.contacts.flatMap((c, i) => [
    ...(i > 0 ? [run('  •  ', { color: MUTED })] : []),
    linkRun(c.text, c.url, { color: MUTED }),
  ]);

  const doc = new Document({
    title: data.title,
    creator: data.name,
    styles: {
      default: {
        document: {
          run: {
            font: data.font === 'serif' ? 'Georgia' : 'Calibri',
            size: SIZE,
          },
        },
      },
    },
    numbering: {
      config: [
        {
          reference: 'bullets',
          levels: [
            {
              level: 0,
              format: LevelFormat.BULLET,
              text: '•',
              alignment: AlignmentType.LEFT,
              style: { paragraph: { indent: { left: 360, hanging: 240 } } },
            },
          ],
        },
      ],
    },
    sections: [
      {
        properties: {
          page: {
            size: { width: 11906, height: 16838 },
            margin: { top: 680, bottom: 680, left: MARGIN, right: MARGIN },
          },
        },
        children: [
          new Paragraph({
            alignment: AlignmentType.CENTER,
            children: [run(data.name, { bold: true, size: 38, color: ACCENT })],
          }),
          ...(data.headline
            ? [
                new Paragraph({
                  alignment: AlignmentType.CENTER,
                  spacing: { before: 60, after: 60 },
                  children: [
                    run(data.headline, {
                      italics: true,
                      color: MUTED,
                      size: 22,
                    }),
                  ],
                }),
              ]
            : []),
          new Paragraph({
            alignment: AlignmentType.CENTER,
            children: contactRuns,
          }),
          ...visibleSections(data).flatMap((key) => [
            heading(data.headings[key]),
            ...sectionContent(key, data),
          ]),
        ],
      },
    ],
  });
  return Packer.toBuffer(doc);
}
