// Typst source for the CV. Data comes in through `sys.inputs.data` as JSON and is
// only ever placed as text, never evaluated as markup.
//
// One column, no photo or icons, real-text headings, dates on the job-title line,
// one font family and ligatures off (safer for ATS text extraction). A thin line
// separates the sections and dates sit apart on the right.
//
// `sys.inputs.density` sets the spacing between airy (0) and compact (1).
export const CV_TEMPLATE = String.raw`
#let data = json(bytes(sys.inputs.data))
// 0 = airiest spacing, 1 = most compact; the renderer searches for the airiest
// value that still fits the page.
#let t = float(sys.inputs.density)
#let mix(airy, compact) = airy + (compact - airy) * t

#let accent = rgb("#1e40af")
#let muted = rgb("#4b5563")

#let spacing = (
  size: mix(11pt, 9.5pt),
  leading: mix(0.72em, 0.5em),
  bullet: mix(0.72em, 0.45em),
  section: mix(1.5em, 0.8em),
  title: mix(1.1em, 0.65em),
  item: mix(1.5em, 0.8em),
  row: mix(1.4em, 0.55em),
  mx: mix(1.6cm, 1.3cm),
  my: mix(1.5cm, 1.1cm),
)

#let fonts = (
  sans: "Source Sans 3",
  serif: "Gelasio",
)

#set document(title: data.title, author: data.name)
#set page(paper: "a4", margin: (x: spacing.mx, y: spacing.my))
#set text(
  font: fonts.at(data.font),
  size: spacing.size,
  fill: rgb("#111827"),
  lang: data.lang,
  ligatures: false,
  hyphenate: false,
)
#set par(justify: false, leading: spacing.leading, spacing: spacing.leading)
#set list(marker: [•], indent: 0.2em, body-indent: 0.4em, spacing: spacing.bullet)
#show link: it => if type(it.dest) == str and it.dest.starts-with("tel:") { it } else {
  underline(offset: 2pt, stroke: 0.4pt + muted, it)
}

#let maybe-link(url, body) = if url == none { body } else { link(url, body) }

#let section(title) = block(
  above: spacing.section,
  below: spacing.title,
  width: 100%,
  sticky: true,
  {
    line(length: 100%, stroke: 0.8pt + accent)
    v(spacing.title - 0.2em)
    text(fill: accent, size: spacing.size - 0.5pt, upper(title))
  },
)

#let entry(first, title, date, body) = block(
  above: if first { spacing.title } else { spacing.item },
  below: 0pt,
  width: 100%,
  breakable: false,
  {
    grid(
      columns: (1fr, auto),
      column-gutter: 1.5em,
      text(weight: "bold", title), text(fill: muted, date),
    )
    body
  },
)

#let bullets(items) = if items.len() > 0 {
  block(above: spacing.bullet, inset: (right: 17%), list(..items.map(b => [#b])))
}

#let detail(body) = if body != none { block(above: spacing.bullet, body) }

#let heading-link(item) = maybe-link(
  if item.link == none { none } else { item.link.url },
  item.name,
)

#align(center, {
  text(size: 19pt, weight: "bold", fill: accent, data.name)
  if data.headline != "" {
    block(above: 0.9em, text(style: "italic", size: spacing.size + 0.5pt, fill: muted, data.headline))
  }
  block(
    above: 1em,
    text(fill: muted, data.contacts.map(c => box(maybe-link(c.url, c.text))).join([ #h(0.2em)•#h(0.2em) ])),
  )
})

#let render(key) = {
  let items = data.at(key)
  if items.len() == 0 { return }
  section(data.headings.at(key))
  if key == "intro" {
    par(items)
  } else if key == "skills" {
    block(breakable: false, grid(
      columns: (21%, 1fr),
      row-gutter: spacing.row,
      ..items.map(s => (text(fill: muted, s.label), s.items.join("  •  "))).flatten(),
    ))
  } else if key == "experience" {
    for (i, job) in items.enumerate() {
      entry(i == 0, job.role + ", " + job.company, job.period, bullets(job.bullets))
    }
  } else if key == "projects" {
    for (i, project) in items.enumerate() {
      entry(
        i == 0,
        [#heading-link(project)#if project.stack != none [ | #project.stack]],
        if project.period != none { project.period } else { "" },
        bullets(project.bullets),
      )
    }
  } else if key == "education" {
    for (i, edu) in items.enumerate() {
      entry(i == 0, edu.degree + ", " + edu.institution, edu.period, detail(edu.detail))
    }
  } else if key == "certifications" {
    for (i, cert) in items.enumerate() {
      entry(i == 0, heading-link(cert), cert.period, detail(cert.detail))
    }
  } else if key == "languages" {
    grid(
      columns: (1fr, 1fr),
      column-gutter: 2em,
      row-gutter: spacing.row,
      ..items.map(l => [#l.name #h(1fr) #text(fill: muted, l.level)]),
    )
  }
}

#for key in data.order { render(key) }
`;
