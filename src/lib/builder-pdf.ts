import { PDFDocument, StandardFonts, rgb, type PDFFont, type PDFPage } from 'pdf-lib';
import { gunzipSync } from 'fflate';
import { renderLayout } from './builder-layout';
import { RESUME_TEMPLATE_THEMES } from './resume-templates';
import { basic, labels, sectionOrder, plain, readDraft, type Draw, type Output } from './builder-model';

// One set of measurements for the on-screen SVG and the actual downloadable PDF.
export async function renderResume(
  input: unknown,
  loadFont: (key: string) => Promise<Uint8Array>,
): Promise<Output> {
  const d = readDraft(input),
    t = RESUME_TEMPLATE_THEMES[d.theme];
  const pdf = await PDFDocument.create(),
    regular = await pdf.embedFont(StandardFonts.Helvetica),
    bold = await pdf.embedFont(StandardFonts.HelveticaBold);
  const fonts = new Map<number, PDFFont>(),
    latin = new Set(regular.getCharacterSet());
  const chunks = new Set<string>();
  for (const c of plain(d)) {
    const n = c.codePointAt(0)!;
    if (!latin.has(n) && !/\s/u.test(c)) chunks.add('cjk-u' + (n - (n % 256)).toString(16).padStart(5, '0'));
  }
  if (chunks.size > 48) throw Error('font limit');
  if (chunks.size) {
    pdf.registerFontkit((await import('@pdf-lib/fontkit')).default);
    for (const key of chunks) {
      const font = await pdf.embedFont(gunzipSync(await loadFont(key)), { subset: true });
      for (const cp of font.getCharacterSet()) fonts.set(cp, font);
    }
  }
  if (d.layout !== 'standard') return renderLayout(d, pdf, regular, bold, fonts);
  const pages: Draw[][] = [];

  const styled = !basic.includes(d.theme);
  const tweak = d.spacing === 'compact' ? -1 : d.spacing === 'roomy' ? 1 : 0;
  const roomy = styled && d.spacing === 'roomy';
  const size = roomy ? Math.max(12, t.size + 1.8) : Math.max(styled ? 10.5 : 10, t.size + 1 + tweak * 0.5);
  const widths = new Map<string, number>();
  // Measure with the same fonts, line wrapping and heading rules used by the PDF and preview.
  function compose(tight: number, drawPage = false) {
    let count = 0;
    const step = roomy
      ? size * 1.6
      : Math.max(size * 1.32, t.lineHeight + 2 + Math.max(0, tweak) * 2 - tight * 4.5);
    const sectionGap = styled
      ? Math.max(8, Math.min(t.headingGap + (roomy ? 9 : 4), roomy ? 26 : 20) - tight * 12)
      : t.headingGap + 9 - tight * 17;
    const headingLead = (roomy ? 23 : 19) - tight * 6;
    let page: PDFPage,
      y = t.top;
    const [m, w] = [t.margin, t.width],
      center = t.headingAlign === 'center';
    type Color = typeof t.body;
    const css = (color: Color) => 'rgb(' + color.map((v) => Math.round(v * 255)).join(',') + ')';
    const rect = (x: number, y: number, width: number, height: number, color: Color) => {
      if (!drawPage) return;
      pages[pages.length - 1].push({ x, y, width, height, fill: css(color) });
      page.drawRectangle({ x, y, width, height, color: rgb(...color) });
    };
    function next() {
      count++;
      y = t.top;
      if (!drawPage) return;
      if (count > 12) throw Error('page limit');
      pages.push([]);
      page = pdf.addPage([612, 792]);
      if (t.topBand) rect(0, 792 - t.topBand, 612, t.topBand, t.accent);
      if (t.bottomBand) rect(0, 0, 612, t.bottomBand, t.accent);
      if (t.leftRail && d.theme !== 'tech') rect(m - 14, 42, t.leftRail, 708, t.accent);
      if (t.rightRail) rect(612 - m + 10, 42, t.rightRail, 708, t.accent);
    }
    next();
    // Wrap before drawing so pagination uses the actual number of rows, including fallback fonts.
    function wrap(value: string, pt: number, strong: boolean, start = 0, highlight = false) {
      const bullet = /^[•*-]\s/.test(value);
      const limit = w - start - (bullet ? 11 : 0);
      const fontFor = (c: string, heavy: boolean) => {
        const cp = c.codePointAt(0)!;
        const font = latin.has(cp) ? (heavy ? bold : regular) : fonts.get(cp);
        if (!font) throw Error('unsupported glyph');
        return font;
      };
      function glyph(c: string, heavy: boolean) {
        const font = fontFor(c, heavy);
        const key = pt + (heavy ? 'b' : 'r') + c;
        let n = widths.get(key);
        if (n === undefined) {
          n = font.widthOfTextAtSize(c, pt);
          widths.set(key, n);
        }
        return { c, font, heavy, n };
      }
      const space = glyph(' ', strong);
      type Glyph = ReturnType<typeof glyph>;
      const rows: { chars: Glyph[]; len: number }[] = [];
      let chars: Glyph[] = [],
        len = 0;
      function flush() {
        if (chars.length) rows.push({ chars, len });
        chars = [];
        len = 0;
      }
      for (const word of value.trim().split(/\s+/)) {
        const heavy =
          strong ||
          (highlight && /^(?:[$£€]\d[\d,.]*[kmb]?|\d[\d,.]*[%×x]|\d{1,3}(?:,\d{3})+)[,.)]?$/i.test(word));
        const letters = Array.from(word, (c) => glyph(c, heavy));
        if (chars.length && len + space.n + letters.reduce((a, c) => a + c.n, 0) > limit) flush();
        if (chars.length) {
          chars.push(space);
          len += space.n;
        }
        for (const c of letters) {
          if (len + c.n > limit) flush();
          chars.push(c);
          len += c.n;
        }
      }
      flush();
      return rows;
    }
    function line(
      text: string,
      strong = false,
      pt = size,
      color = t.body,
      lead = step,
      mid = false,
      start = 0,
      highlight = false,
    ) {
      for (const value of text
        .trim()
        .split(/\r?\n/)
        .map((s) => s.trim())
        .filter(Boolean)) {
        const bullet = /^[•*-]\s/.test(value);
        const rows = wrap(value, pt, strong, start, styled && (highlight || bullet));
        // Move short paragraphs intact. On long paragraphs leave at least two lines on either side.
        if (y < m + lead * (rows.length <= 5 ? rows.length - 1 : 1)) next();
        rows.forEach(({ chars, len }, i) => {
          if (y < m || (i === rows.length - 2 && y < m + lead && i >= 2)) next();
          if (drawPage) {
            let x = mid ? m + (w - len) / 2 : m + start + (i && bullet ? 11 : 0);
            for (let a = 0; a < chars.length; ) {
              const { font, heavy } = chars[a];
              let run = '';
              do {
                run += chars[a++].c;
              } while (a < chars.length && chars[a].font === font && chars[a].heavy === heavy);
              const length = font.widthOfTextAtSize(run, pt);
              const ink = heavy && !strong ? t.accent : color;
              pages[pages.length - 1].push({ x, y, text: run, length, size: pt, fill: css(ink), bold: heavy });
              page.drawText(pt >= 27 && a === chars.length ? run + ' ' : run, {
                x,
                y,
                size: pt,
                color: rgb(...ink),
                font,
              });
              x += length;
            }
          }
          y -= lead;
        });
        if (styled && bullet) y -= roomy ? 8 : Math.max(0, 4 - tight * 4);
      }
    }
    const fits = (s: string, pt: number, heavy = false) =>
      !/[\r\n]/.test(s) && Array.from(s).every((c) => latin.has(c.codePointAt(0)!))
        ? Array.from(s).reduce((n, c) => n + (heavy ? bold : regular).widthOfTextAtSize(c, pt), 0)
        : Infinity;
    const band =
      styled &&
      ['executive', 'career-switcher', 'sales-impact', 'tech'].includes(d.theme) &&
      !!d.name &&
      fits(d.name, 30, true) <= w &&
      fits(d.role, 14, true) <= w;
    if (band) {
      y = 750;
      const tech = d.theme === 'tech';
      rect(0, d.role ? 708 : 731, 612, d.role ? 84 : 61, tech ? [0.055, 0.16, 0.26] : t.accent);
      if (tech) rect(0, d.role ? 708 : 731, 612, 3, [0.1, 0.63, 0.61]);
      line(d.name, true, 30, [1, 1, 1], 26);
      line(d.role, true, 14, tech ? [0.62, 0.91, 0.89] : [1, 1, 1], 17);
      y = d.role ? 686 : 709;
    } else {
      line(d.name, true, styled ? 29 : 27, styled ? t.accent : t.body, styled ? 31 : 30, center);
      line(d.role, true, 14, t.accent, 21, center);
    }
    line(d.contact, false, 10.8, t.body, 16, center);
    if (styled) y += 10;
    function projectLead(rows: string[]) {
      const header = rows.length > 1 && !/^[•*-]/.test(rows[0]) && rows[0].length < 110;
      const head = header ? wrap(rows[0], size + 0.7, true).length * (step + 2) : 0;
      const count = wrap(rows[header ? 1 : 0], size, false, 0, styled).length;
      return head + Math.max(0, count <= 5 ? count - 1 : 1) * step;
    }
    function jobLead(j: (typeof d.jobs)[number]) {
      const role = [j.title, j.company].filter(Boolean).join(' | ');
      const inline = styled && role && j.dates && fits(role, size + 1, true) + fits(j.dates, 10.5) + 22 < w;
      const header = inline
        ? step + 4
        : wrap(role, size + 1, true).length * (step + 2) +
          wrap(j.dates, styled ? size - 0.5 : size, false).length * step;
      const first = wrap(j.lines.trim().split('\n')[0], size, false, 0, styled).length;
      return header + Math.max(0, (first > 5 ? 2 : first) - 1) * step;
    }
    for (const k of sectionOrder(d)) {
      if (k === 'experience' ? !d.jobs.some((j) => Object.values(j).join('').trim()) : !d[k].trim()) continue;
      y -= sectionGap;
      const job = k === 'experience' ? d.jobs.find((j) => Object.values(j).join('').trim()) : undefined;
      const first = k === 'experience' ? '' : d[k].trim().split('\n')[0];
      const need = job
        ? jobLead(job)
        : k === 'projects'
          ? Math.max(step * 2, projectLead(d.projects.trim().split('\n')))
          : step * Math.max(1, Math.min(4, wrap(first, size, false, 0, styled).length - 1));
      if (y < m + need + headingLead + (styled && !center ? 5 : 10)) next();
      const title = labels[k].toUpperCase();
      if (styled && !center) {
        const from = fits(title, 11.4, true) + 12;
        rect(m + from, y + 3, w - from, 0.9, [
          0.7 + t.accent[0] * 0.3,
          0.7 + t.accent[1] * 0.3,
          0.7 + t.accent[2] * 0.3,
        ]);
        line(title, true, 11.4, t.accent, headingLead + 5);
      } else {
        line(title, true, 12.5, t.accent, 10, center);
        rect(m, y, t.headingUnderline || w, t.headingUnderline ? 1.5 : 0.65, t.accent);
        y -= headingLead;
      }
      if (styled && k === 'projects') {
        for (const block of d.projects.split(/\n\s*\n|\n(?=[^\n•*-][^\n]{1,108}\n[•*-] )/)) {
          const rows = block.split('\n');
          if (rows.length > 1 && !/^[•*-]/.test(rows[0]) && rows[0].length < 110) {
            if (y < m + projectLead(rows)) next();
            line(rows.shift()!, true, size + 0.7, t.body, step + 2);
          }
          line(rows.join('\n'));
        }
      } else if (styled && k === 'skills') {
        const skills = d.skills
          .split('\n')
          .map((skill) => ({ skill, row: skill.match(/^([^:]{2,36}:)\s+(.+)$/) }));
        const indent = Math.min(
          151,
          Math.max(90, ...skills.map(({ row }) => (row ? fits(row[1], size, true) + 16 : 0))),
        );
        for (const { skill, row } of skills) {
          if (row && fits(row[1], size, true) <= indent - 6) {
            const count = wrap(row[2], size, false, indent).length;
            if (y < m + step * (count <= 5 ? count - 1 : 1)) next();
            line(row[1], true, size, t.body, 0);
            line(row[2], false, size, t.body, step, false, indent);
          } else line(skill);
          if (skill.trim()) y -= 2 * (1 - tight);
        }
      } else if (k !== 'experience') line(d[k], false, size, t.body, step, false, 0, k === 'summary');
      else
        for (const j of d.jobs) {
          if (!Object.values(j).join('').trim()) continue;
          if (y < m + jobLead(j)) next();
          const role = [j.title, j.company].filter(Boolean).join(' | ');
          const dateWidth = fits(j.dates, 10.5);
          if (styled && role && j.dates && fits(role, size + 1, true) + dateWidth + 22 < w) {
            line(role, true, size + 1, t.body, 0);
            line(j.dates, false, 10.5, t.accent, step + 4, false, w - dateWidth - 0.1);
          } else {
            line(role, true, size + 1, t.body, step + 2);
            line(j.dates, false, styled ? size - 0.5 : size, styled ? t.accent : t.body);
          }
          line(j.lines);
          y -= 6;
        }
    }
    return count;
  }
  let tight = d.spacing === 'compact' ? 1 : 0;
  if (d.spacing === 'standard') {
    let best = compose(0);
    for (const level of [0.25, 0.5, 0.75, 1]) {
      if (best <= 1) break;
      const pagesNeeded = compose(level);
      if (pagesNeeded < best) {
        best = pagesNeeded;
        tight = level;
      }
    }
  }
  compose(tight, true);
  return { pages, pdf: await pdf.save() };
}
