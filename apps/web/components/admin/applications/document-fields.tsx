'use client';

import { ArrowDown, ArrowUp } from 'lucide-react';
import type { CvDocument } from '@devprofile/shared';
import {
  Card,
  Checkbox,
  Field,
  IconButton,
  TextArea,
} from '@/components/admin/ui';
import {
  ListEditor,
  OptionalTextField,
  SelectField,
  TextField,
} from '../content/fields';
import { PathScope, useIssues } from '../content/issues';

type Props = {
  document: CvDocument;
  onChange: (document: CvDocument) => void;
};

const hidden = (item: { show: boolean }) =>
  item.show ? null : 'fora deste currículo';
const newKey = (prefix: string) => `${prefix}-${Date.now().toString(36)}`;

function ShowField({
  value,
  onChange,
}: {
  value: boolean;
  onChange: (show: boolean) => void;
}) {
  return (
    <Checkbox
      label="Incluir neste currículo"
      checked={value}
      onChange={onChange}
    />
  );
}

export function LongField({
  name,
  label,
  value,
  onChange,
  rows = 4,
  hint,
}: {
  name: string;
  label: string;
  value: string;
  onChange: (value: string) => void;
  rows?: number;
  hint?: string;
}) {
  const { path, error } = useIssues(name);
  return (
    <Field label={label} hint={hint} error={error}>
      {(control) => (
        <TextArea
          {...control}
          data-path={path}
          rows={rows}
          value={value}
          onChange={(e) => onChange(e.target.value)}
        />
      )}
    </Field>
  );
}

function LinesField({
  value,
  onChange,
  ...props
}: {
  name: string;
  label: string;
  value: string[];
  onChange: (value: string[]) => void;
}) {
  return (
    <LongField
      {...props}
      hint="Um item por linha."
      value={value.join('\n')}
      onChange={(text) => onChange(text.split('\n'))}
    />
  );
}

function LinkField({
  value,
  prefix,
  onChange,
}: {
  value: { key: string; url: string } | null;
  prefix: string;
  onChange: (value: { key: string; url: string } | null) => void;
}) {
  return (
    <OptionalTextField
      name="link"
      label="Link (opcional)"
      type="url"
      value={value?.url ?? null}
      onChange={(url) =>
        onChange(
          url === null ? null : { key: value?.key ?? newKey(prefix), url },
        )
      }
    />
  );
}

function SectionOrder({ document, onChange }: Props) {
  const move = (index: number, delta: -1 | 1) => {
    const order = [...document.order];
    const [moved] = order.splice(index, 1);
    order.splice(index + delta, 0, moved!);
    onChange({ ...document, order });
  };
  return (
    <ol className="divide-y divide-line rounded-md border border-line">
      {document.order.map((key, index) => (
        <li key={key} className="flex items-center gap-2 px-3 py-1.5 text-sm">
          <span className="flex-1 text-fg">{document.headings[key]}</span>
          <IconButton
            label={`Subir ${document.headings[key]}`}
            disabled={index === 0}
            onClick={() => move(index, -1)}
          >
            <ArrowUp className="size-4" aria-hidden />
          </IconButton>
          <IconButton
            label={`Descer ${document.headings[key]}`}
            disabled={index === document.order.length - 1}
            onClick={() => move(index, 1)}
          >
            <ArrowDown className="size-4" aria-hidden />
          </IconButton>
        </li>
      ))}
    </ol>
  );
}

function Section({
  title,
  name,
  children,
}: {
  title: string;
  name?: string;
  children: React.ReactNode;
}) {
  return (
    <section className="space-y-3">
      <h2 className="font-medium text-fg">{title}</h2>
      {name ? <PathScope name={name}>{children}</PathScope> : children}
    </section>
  );
}

export function DocumentFields({ document: cv, onChange }: Props) {
  const set = (patch: Partial<CvDocument>) => onChange({ ...cv, ...patch });
  return (
    <div className="space-y-8">
      <Card className="space-y-4">
        <h2 className="font-medium text-fg">Cabeçalho e resumo</h2>
        <TextField
          name="name"
          label="Nome"
          value={cv.name}
          onChange={(name) => set({ name })}
        />
        <TextField
          name="headline"
          label="Cargo no topo"
          value={cv.headline}
          onChange={(headline) => set({ headline })}
        />
        <LongField
          name="intro"
          label={cv.headings.intro}
          value={cv.intro}
          onChange={(intro) => set({ intro })}
        />
        <SelectField
          label="Fonte"
          value={cv.font}
          options={{ serif: 'Com serifa', sans: 'Sem serifa' }}
          onChange={(font) => set({ font })}
          className="max-w-xs"
        />
      </Card>

      <Section title="Ordem das seções">
        <SectionOrder document={cv} onChange={onChange} />
      </Section>

      <Section title="Contatos" name="contacts">
        <ListEditor
          items={cv.contacts}
          onChange={(contacts) => set({ contacts })}
          itemTitle={(c) => c.text}
          itemSubtitle={hidden}
          addLabel="Adicionar contato"
          emptyLabel="Nenhum contato."
          createItem={() => ({
            key: newKey('link'),
            text: '',
            url: null as string | null,
            show: true,
          })}
          renderItem={(item, update) => (
            <>
              <TextField
                name="text"
                label="Texto"
                value={item.text}
                onChange={(text) => update({ ...item, text })}
              />
              <OptionalTextField
                name="url"
                label="Link (opcional)"
                value={item.url}
                onChange={(url) => update({ ...item, url })}
              />
              <ShowField
                value={item.show}
                onChange={(show) => update({ ...item, show })}
              />
            </>
          )}
        />
      </Section>

      <Section title={cv.headings.experience} name="experience">
        <ListEditor
          items={cv.experience}
          onChange={(experience) => set({ experience })}
          itemTitle={(e) => `${e.role} · ${e.company}`}
          itemSubtitle={hidden}
          addLabel="Adicionar experiência"
          emptyLabel="Nenhuma experiência."
          createItem={() => ({
            role: '',
            company: '',
            period: '',
            bullets: [] as string[],
            show: true,
          })}
          renderItem={(item, update) => (
            <>
              <div className="grid gap-4 md:grid-cols-2">
                <TextField
                  name="role"
                  label="Cargo"
                  value={item.role}
                  onChange={(role) => update({ ...item, role })}
                />
                <TextField
                  name="company"
                  label="Empresa"
                  value={item.company}
                  onChange={(company) => update({ ...item, company })}
                />
              </div>
              <TextField
                name="period"
                label="Período"
                value={item.period}
                onChange={(period) => update({ ...item, period })}
              />
              <LinesField
                name="bullets"
                label="Tópicos"
                value={item.bullets}
                onChange={(bullets) => update({ ...item, bullets })}
              />
              <ShowField
                value={item.show}
                onChange={(show) => update({ ...item, show })}
              />
            </>
          )}
        />
      </Section>

      <Section title={cv.headings.education} name="education">
        <ListEditor
          items={cv.education}
          onChange={(education) => set({ education })}
          itemTitle={(e) => e.degree}
          itemSubtitle={hidden}
          addLabel="Adicionar formação"
          emptyLabel="Nenhuma formação."
          createItem={() => ({
            degree: '',
            institution: '',
            detail: null as string | null,
            period: '',
            show: true,
          })}
          renderItem={(item, update) => (
            <>
              <TextField
                name="degree"
                label="Curso"
                value={item.degree}
                onChange={(degree) => update({ ...item, degree })}
              />
              <TextField
                name="institution"
                label="Instituição"
                value={item.institution}
                onChange={(institution) => update({ ...item, institution })}
              />
              <TextField
                name="period"
                label="Período"
                value={item.period}
                onChange={(period) => update({ ...item, period })}
              />
              <OptionalTextField
                name="detail"
                label="Detalhe (opcional)"
                value={item.detail}
                onChange={(detail) => update({ ...item, detail })}
              />
              <ShowField
                value={item.show}
                onChange={(show) => update({ ...item, show })}
              />
            </>
          )}
        />
      </Section>

      <Section title={cv.headings.projects} name="projects">
        <ListEditor
          items={cv.projects}
          onChange={(projects) => set({ projects })}
          itemTitle={(p) => p.name}
          itemSubtitle={hidden}
          addLabel="Adicionar projeto"
          emptyLabel="Nenhum projeto."
          createItem={() => ({
            name: '',
            stack: null as string | null,
            link: null as { key: string; url: string } | null,
            period: null as string | null,
            bullets: [] as string[],
            show: true,
          })}
          renderItem={(item, update) => (
            <>
              <TextField
                name="name"
                label="Nome"
                value={item.name}
                onChange={(name) => update({ ...item, name })}
              />
              <OptionalTextField
                name="stack"
                label="Tecnologias (opcional)"
                value={item.stack}
                onChange={(stack) => update({ ...item, stack })}
              />
              <OptionalTextField
                name="period"
                label="Período (opcional)"
                value={item.period}
                onChange={(period) => update({ ...item, period })}
              />
              <LinkField
                prefix="p"
                value={item.link}
                onChange={(link) => update({ ...item, link })}
              />
              <LinesField
                name="bullets"
                label="Tópicos"
                value={item.bullets}
                onChange={(bullets) => update({ ...item, bullets })}
              />
              <ShowField
                value={item.show}
                onChange={(show) => update({ ...item, show })}
              />
            </>
          )}
        />
      </Section>

      <Section title={cv.headings.skills} name="skills">
        <ListEditor
          items={cv.skills}
          onChange={(skills) => set({ skills })}
          itemTitle={(s) => s.label}
          itemSubtitle={(s) => hidden(s) ?? s.items.filter(Boolean).join(', ')}
          addLabel="Adicionar categoria"
          emptyLabel="Nenhuma competência."
          createItem={() => ({ label: '', items: [] as string[], show: true })}
          renderItem={(item, update) => (
            <>
              <TextField
                name="label"
                label="Categoria"
                value={item.label}
                onChange={(label) => update({ ...item, label })}
              />
              <LinesField
                name="items"
                label="Competências"
                value={item.items}
                onChange={(items) => update({ ...item, items })}
              />
              <ShowField
                value={item.show}
                onChange={(show) => update({ ...item, show })}
              />
            </>
          )}
        />
      </Section>

      <Section title={cv.headings.certifications} name="certifications">
        <ListEditor
          items={cv.certifications}
          onChange={(certifications) => set({ certifications })}
          itemTitle={(c) => c.name}
          itemSubtitle={hidden}
          addLabel="Adicionar certificação"
          emptyLabel="Nenhuma certificação."
          createItem={() => ({
            name: '',
            detail: '',
            period: '',
            link: null as { key: string; url: string } | null,
            show: true,
          })}
          renderItem={(item, update) => (
            <>
              <TextField
                name="name"
                label="Nome"
                value={item.name}
                onChange={(name) => update({ ...item, name })}
              />
              <TextField
                name="detail"
                label="Emissor e validade"
                value={item.detail}
                onChange={(detail) => update({ ...item, detail })}
              />
              <TextField
                name="period"
                label="Período"
                value={item.period}
                onChange={(period) => update({ ...item, period })}
              />
              <LinkField
                prefix="cert"
                value={item.link}
                onChange={(link) => update({ ...item, link })}
              />
              <ShowField
                value={item.show}
                onChange={(show) => update({ ...item, show })}
              />
            </>
          )}
        />
      </Section>

      <Section title={cv.headings.languages} name="languages">
        <ListEditor
          items={cv.languages}
          onChange={(languages) => set({ languages })}
          itemTitle={(l) => l.name}
          itemSubtitle={(l) => hidden(l) ?? l.level}
          addLabel="Adicionar idioma"
          emptyLabel="Nenhum idioma."
          createItem={() => ({ name: '', level: '', show: true })}
          renderItem={(item, update) => (
            <>
              <TextField
                name="name"
                label="Idioma"
                value={item.name}
                onChange={(name) => update({ ...item, name })}
              />
              <TextField
                name="level"
                label="Nível"
                value={item.level}
                onChange={(level) => update({ ...item, level })}
              />
              <ShowField
                value={item.show}
                onChange={(show) => update({ ...item, show })}
              />
            </>
          )}
        />
      </Section>
    </div>
  );
}
