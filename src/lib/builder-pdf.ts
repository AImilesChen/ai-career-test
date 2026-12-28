import { PDFDocument, StandardFonts, rgb, type PDFFont, type PDFPage } from 'pdf-lib';
import { gunzipSync } from 'fflate';
import { renderLayout } from './builder-layout';
import { RESUME_TEMPLATE_THEMES } from './resume-templates';
import { basic, labels, sectionOrder, plain, readDraft, type Draw, type Output } from './builder-model';

// One set of measurements for the on-screen SVG and the actual downloadable PDF.
export async function renderResume(input: unknown, loadFont: (key: string) => Promise<Uint8Array>): Promise<Output> {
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
  const size = Math.max(styled ? 10.5 : 10, t.size + 1 + tweak * 0.5);
  const widths = new Map<string, number>();
  // Measure with the same fonts, line wrapping and heading rules used by the PDF and preview.
  function compose(tight: number, drawPage = false) {
    let count = 0;
    const step = Math.max(size * 1.32, t.lineHeight + 2 + Math.max(0, tweak) * 2 - tight * 4.5);
    const sectionGap = t.headingGap + 9 - tight * 17;
    const headingLead = 19 - tight * 6;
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
      if (t.leftRail) rect(m - 14, 42, t.leftRail, 708, t.accent);
      if (t.rightRail) rect(612 - m + 10, 42, t.rightRail, 708, t.accent);
    }
    next();
    function line(text: string, strong = false, pt = size, color = t.body, lead = step, mid = false, start = 0) {
      const fontFor = (c: string) => {
        const cp = c.codePointAt(0)!;
        if (latin.has(cp)) return strong ? bold : regular;
        const fallback = fonts.get(cp);
        if (!fallback) throw Error('unsupported glyph');
        return fallback;
      };
      const width = (s: string) =>
        Array.from(s).reduce((sum, c) => {
          const key = pt + (strong ? 'b' : 'r') + c;
          let n = widths.get(key);
          if (n === undefined) {
            n = fontFor(c).widthOfTextAtSize(c, pt);
            widths.set(key, n);
          }
          return sum + n;
        }, 0);
      for (const line of text.trim().split(/\r?\n/)) {
        const bullet = /^[•*-]\s/.test(line.trim());
        const indent = bullet ? 11 : 0;
        const limit = w - indent - start;
        let continuation = false;
        if (bullet && y < m + lead && width(line) > limit) next();
        if (!line.trim()) continue;
        let row = '',
          len = 0;
        function draw() {
          if (y < m) next();
          const offset = continuation ? indent : 0;
          continuation = true;
          if (!drawPage) {
            y -= lead;
            row = '';
            len = 0;
            return;
          }
          let x = mid ? m + (w - len) / 2 : m + offset + start;
          let run = '',
            font: PDFFont = regular;
          function flush() {
            if (!run) return;
            pages[pages.length - 1].push({
              x,
              y,
              text: run,
              length: font.widthOfTextAtSize(run, pt),
              size: pt,
              fill: css(color),
              bold: strong,
            });
            page.drawText(pt >= 27 && run.endsWith(row.slice(-1)) ? run + ' ' : run, {
              x,
              y,
              size: pt,
              color: rgb(...color),
              font,
            });
            x += font.widthOfTextAtSize(run, pt);
            run = '';
          }
          for (const c of row) {
            const f = fontFor(c);
            if (font !== f) flush();
            font = f;
            run += c;
          }
          flush();
          y -= lead;
          row = '';
          len = 0;
        }
        for (const word of line.trim().split(/\s+/)) {
          if (row && len + width(' ' + word) > limit) draw();
          if (row) {
            row += ' ';
            len += width(' ');
          }
          for (const c of word) {
            const add = width(c);
            if (len + add > limit) draw();
            row += c;
            len += add;
          }
        }
        if (row) draw();
        if (styled && bullet) y -= Math.max(0, 4 - tight * 4);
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
      y = 741;
      rect(0, d.role ? 696 : 719, 612, d.role ? 96 : 73, t.accent);
      line(d.name, true, 30, [1, 1, 1], 26);
      line(d.role, true, 14, [1, 1, 1], 17);
      y = d.role ? 674 : 697;
    } else {
      line(d.name, true, styled ? 29 : 27, styled ? t.accent : t.body, styled ? 31 : 30, center);
      line(d.role, true, 14, t.accent, 21, center);
    }
    line(d.contact, false, 10.8, t.body, 16, center);
    if (styled) y += 10;
    for (const k of sectionOrder(d)) {
      if (k === 'experience' ? !d.jobs.some((j) => Object.values(j).join('').trim()) : !d[k].trim()) continue;
      y -= sectionGap;
      if (y < m + (k === 'experience' ? 4 : 2) * step + 10 + headingLead + 2) next();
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
            if (y < m + step * 2 + 3) next();
            line(rows.shift()!, true, size + 0.7, t.body, step + 2);
          }
          line(rows.join('\n'));
        }
      } else if (styled && k === 'skills') {
        for (const skill of d.skills.split('\n')) {
          const row = skill.match(/^([^:]{2,36}:)\s+(.+)$/);
          if (row && fits(row[1], size, true) < 145 && fits(row[2], size) <= w - 151) {
            line(row[1], true, size, t.body, 0);
            line(row[2], false, size, t.body, step, false, 151);
          } else line(skill);
          if (skill.trim()) y -= 2 * (1 - tight);
        }
      } else if (k !== 'experience') line(d[k]);
      else
        for (const j of d.jobs) {
          if (!Object.values(j).join('').trim()) continue;
          if (y < m + step * 3 + 2) next();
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
