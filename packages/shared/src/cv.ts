import { z } from 'zod';
import { cvReportSchema } from './admin.js';
import { localeSchema } from './primitives.js';

export const CV_TARGET_PAGES = 2;

export const cvSectionKeys = [
  'intro',
  'skills',
  'experience',
  'projects',
  'education',
  'certifications',
  'languages',
] as const;
export type CvSectionKey = (typeof cvSectionKeys)[number];

export const CV_HREF = /^(https?:\/\/\S+|mailto:\S+|tel:\S+)$/;

const text = z.string().trim().min(1, 'Preencha este campo.').max(2000);
const show = z.boolean().default(true);
const bullets = z.array(text).max(30);
const href = z
  .string()
  .trim()
  .max(500)
  .regex(CV_HREF, 'Use um endereço que comece com https://, mailto: ou tel:.');
const linkKey = z
  .string()
  .min(3)
  .max(80)
  .regex(/^[a-z0-9-]+$/, 'Use letras minúsculas, números e hífens.');
const cvLinkSchema = z.object({ key: linkKey, url: href });

export const cvDocumentSchema = z
  .object({
    lang: z.enum(['pt', 'en']),
    font: z.enum(['sans', 'serif']),
    name: text,
    headline: z.string().trim().max(300),
    intro: z.string().trim().max(3000),
    order: z.array(z.enum(cvSectionKeys)),
    headings: z.record(z.enum(cvSectionKeys), text),
    contacts: z
      .array(z.object({ key: linkKey, text, url: href.nullable(), show }))
      .max(20),
    skills: z
      .array(z.object({ label: text, items: z.array(text).max(60), show }))
      .max(30),
    experience: z
      .array(
        z.object({ role: text, company: text, period: text, bullets, show }),
      )
      .max(50),
    projects: z
      .array(
        z.object({
          name: text,
          stack: text.nullable(),
          link: cvLinkSchema.nullable(),
          period: text.nullable(),
          bullets,
          show,
        }),
      )
      .max(50),
    education: z
      .array(
        z.object({
          degree: text,
          institution: text,
          detail: text.nullable(),
          period: text,
          show,
        }),
      )
      .max(30),
    certifications: z
      .array(
        z.object({
          name: text,
          detail: text,
          period: text,
          link: cvLinkSchema.nullable(),
          show,
        }),
      )
      .max(50),
    languages: z.array(z.object({ name: text, level: text, show })).max(30),
  })
  .superRefine((cv, ctx) => {
    const unique = (values: string[], path: string, message: string) => {
      if (new Set(values).size !== values.length)
        ctx.addIssue({ code: 'custom', path: [path], message });
    };
    unique(cv.order, 'order', 'Cada seção só pode aparecer uma vez.');
    unique(
      [
        ...cv.contacts.map((c) => c.key),
        ...cv.projects.flatMap((p) => p.link?.key ?? []),
        ...cv.certifications.flatMap((c) => c.link?.key ?? []),
      ],
      'contacts',
      'Dois links usam a mesma chave.',
    );
  })
  .meta({ id: 'CvDocument' });
export type CvDocument = z.infer<typeof cvDocumentSchema>;

export const cvApplicationStatuses = [
  'DRAFT',
  'SENT',
  'INTERVIEW',
  'REJECTED',
  'APPROVED',
] as const;
export type CvApplicationStatus = (typeof cvApplicationStatuses)[number];

const jobFields = z.object({
  company: text.max(120),
  role: text.max(160),
  jobUrl: z
    .url({
      protocol: /^https?$/,
      message: 'Use um endereço completo, começando com https://.',
    })
    .max(1000)
    .nullable()
    .default(null),
  description: z.string().trim().max(30_000).default(''),
  notes: z.string().trim().max(10_000).default(''),
});

export const createCvApplicationSchema = jobFields
  .extend({
    lang: localeSchema.default('pt-BR'),
    copyFrom: z.uuid().nullable().default(null),
  })
  .meta({ id: 'CreateCvApplication' });
export type CreateCvApplication = z.infer<typeof createCvApplicationSchema>;

export const updateCvApplicationSchema = jobFields
  .extend({ document: cvDocumentSchema, version: z.string() })
  .meta({ id: 'UpdateCvApplication' });
export type UpdateCvApplication = z.infer<typeof updateCvApplicationSchema>;

export const cvApplicationStatusInputSchema = z
  .object({
    status: z.enum(cvApplicationStatuses),
    version: z.string(),
    confirmPages: z.boolean().default(false),
  })
  .meta({ id: 'CvApplicationStatusInput' });
export type CvApplicationStatusInput = z.infer<
  typeof cvApplicationStatusInputSchema
>;

export const cvApplicationSummarySchema = z
  .object({
    id: z.string(),
    company: z.string(),
    role: z.string(),
    jobUrl: z.string().nullable(),
    status: z.enum(cvApplicationStatuses),
    lang: localeSchema,
    clicks: z.number(),
    sentAt: z.iso.datetime().nullable(),
    createdAt: z.iso.datetime(),
    version: z.string(),
  })
  .meta({ id: 'CvApplicationSummary' });
export type CvApplicationSummary = z.infer<typeof cvApplicationSummarySchema>;

export const cvApplicationSchema = cvApplicationSummarySchema
  .extend({
    description: z.string(),
    notes: z.string(),
    document: cvDocumentSchema,
    report: cvReportSchema,
  })
  .meta({ id: 'CvApplication' });
export type CvApplication = z.infer<typeof cvApplicationSchema>;
