import { StandardFonts, rgb, type PDFDocument, type PDFFont } from 'pdf-lib';
import type { Draft, Draw, Output } from './builder-model';

const ink = '#122e35',
  body = '#233b40',
  muted = '#465f65';
const palettes = {
  forest: ['#006454', '#083b39', '#afcec4', '#edf4ef'],
  navy: ['#27578a', '#1b3655', '#b3c5df', '#eff4fa'],
  clay: ['#a04427', '#592b21', '#e4b3a0', '#fbf1ec'],
  ink: ['#363636', '#191919', '#ababab', '#f1f1f1'],
};
function color(hex: string) {
  const n = parseInt(hex.slice(1), 16);
  return rgb((n >> 16) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255);
}
type Style = { size: number; bold?: boolean; serif?: boolean; fill?: string; highlight?: boolean };
type Fragment = Style & { text: string; length: number; font: PDFFont };
type Row = Fragment[];
const total = (row: Row) => row.reduce((a, c) => a + c.length, 0);
// The two print layouts and the on-screen preview use identical line breaks and glyph positions.
export async function renderLayout(
  d: Draft,
  pdf: PDFDocument,
  regular: PDFFont,
  bold: PDFFont,
  fonts: Map<number, PDFFont>,
): Promise<Output> {
  const [accent, pine, line, tint] = palettes[d.tone || 'forest'];
  const nameFont = d.typeface === 'Sans' ? { bold: true } : { serif: true };
  const book = await pdf.embedFont(StandardFonts.TimesRoman);
  const latin = new Set(regular.getCharacterSet());
  const portfolio = d.layout === 'portfolio';
  const widths = new Map<PDFFont, Map<string, number>>();
  function fontFor(char: string, style: Style) {
    const cp = char.codePointAt(0)!;
    if (latin.has(cp)) return style.serif ? book : style.bold ? bold : regular;
    const font = fonts.get(cp);
    if (!font) throw Error('unsupported glyph');
    return font;
  }
  function measure(ch: string, f: PDFFont) {
    let map = widths.get(f);
    if (!map) {
      map = new Map();
      widths.set(f, map);
    }
    let v = map.get(ch);
    if (v === undefined) {
      v = f.widthOfTextAtSize(ch, 1);
      map.set(ch, v);
    }
    return v;
  }
  function wrap(text: string, max: number, style: Style): Row[] {
    const rows: Row[] = [];
    for (const para of text.trim().split(/\r?\n/)) {
      if (!para.trim()) continue;
      let row: Row = [],
        used = 0;
      function flush() {
        if (row.length) rows.push(row);
        row = [];
        used = 0;
      }
      function put(ch: string, s: Style) {
        const font = fontFor(ch, s),
          length = measure(ch, font) * s.size;
        if (used + length > max + 0.001) flush();
        const prev = row.at(-1);
        if (prev && prev.font === font && prev.fill === s.fill) {
          prev.text += ch;
          prev.length += length;
        } else row.push({ ...s, font, length, text: ch });
        used += length;
      }
      for (const word of para.trim().split(/\s+/u)) {
        const s =
          style.highlight && /^(?:[$£€]\d[\d,.]*[kmb]?|\d[\d,.]*[%×x])[,.)]?$/i.test(word)
            ? { ...style, bold: true, fill: accent }
            : style;
        const length = Array.from(word).reduce((sum, c) => sum + measure(c, fontFor(c, s)) * s.size, 0);
        if (used && used + measure(' ', fontFor(' ', style)) * style.size + length > max) flush();
        if (used) put(' ', style);
        for (const c of word) put(c, s);
      }
      flush();
    }
    return rows;
  }
  function compose(scale: number, spacious = false) {
    const pages: Draw[][] = [];
    const margin = portfolio ? 36 : (d.inset ?? 45);
    const hasSide = portfolio && !!(d.contact || d.skills || d.education || d.certifications);
    const right = hasSide ? 406 : 612 - margin;
    const width = right - margin;
    const dense = scale <= 0.92;
    const size = ((portfolio ? 11.25 : 11.65) + (d.scale ?? 0)) * scale,
      lead = size * (spacious ? 1.53 : dense ? 1.285 : 1.39);
    const bottom = 752;
    function sheet(i: number) {
      if (i >= 12) throw Error('page limit');
      if (!pages[i]) {
        const list: Draw[] = [];
        pages[i] = list;
        if (i || !portfolio) list.push({ x: 0, y: 787, width: 612, height: 5, fill: pine });
        if (hasSide) list.push({ x: 428, y: 0, width: 184, height: 792, fill: tint });
      }
      return pages[i];
    }
    function renderRow(page: number, x: number, y: number, row: Row) {
      for (const f of row) {
        sheet(page).push({
          x,
          y: 792 - y,
          text: f.text,
          fill: f.fill || body,
          bold: f.bold,
          serif: f.serif,
          size: f.size,
          length: f.length,
        });
        x += f.length;
      }
    }
    function rect(page: number, x: number, y: number, w: number, h: number, fill: string) {
      sheet(page).push({ x, y: 792 - y - h, width: w, height: h, fill });
    }
    const name = wrap(d.name, portfolio ? 365 : width, {
      size: portfolio ? 38 : 34,
      ...nameFont,
      fill: portfolio ? '#ffffff' : pine,
    });
    const role = wrap(d.role, portfolio ? 365 : width, {
      size: 14,
      bold: true,
      fill: portfolio ? '#e4f5ee' : accent,
    });
    let headY = portfolio ? 57 : 59;
    const tall = name.length > 3 || role.length > 3;
    const h = portfolio
      ? tall
        ? 24
        : Math.max(102, headY + Math.max(0, name.length - 1) * 41 + role.length * 19 + 34)
      : 5;
    if (portfolio) {
      rect(0, 0, 0, 612, h, pine);
      if (!tall) {
        const art = (path: string, fill: string, stroke = false) =>
          sheet(0).push({ x: 0, y: 792, path, fill, stroke });
        art('M 522 49 C 522 15 574 15 574 49 C 574 83 522 83 522 49 Z', '#f8ac66');
        for (let i = 0; i < 16; i++) {
          const left = 394 + i * 4;
          art(
            'M ' +
              left +
              ' ' +
              h +
              ' C ' +
              (left + 64) +
              ' ' +
              (h - 36) +
              ' 479 ' +
              (22 + i * 3.4) +
              ' 536 ' +
              (61 + i * 2.35) +
              ' C 562 ' +
              (78 + i * 2) +
              ' 588 ' +
              (85 + i) +
              ' 612 ' +
              (60 + i * 2.3),
            '#70b49f',
            true,
          );
        }
      }
    }
    if (!tall) {
      for (const row of name) {
        renderRow(0, margin, headY, row);
        headY += portfolio ? 41 : 37;
      }
      if (name.length) headY -= portfolio ? 6 : 5;
      for (const row of role) {
        renderRow(0, margin, headY, row);
        headY += 19;
      }
    }
    const top = portfolio ? h + (spacious ? 40 : 31) : headY + 2;
    function column(x: number, end: number, side: boolean) {
      let page = 0,
        y = top;
      const w = end - x;
      const fs = side ? size * 0.96 : size;
      const step = side ? fs * 1.38 : lead;
      const gap = (side ? 21 : 17) * scale + (spacious ? 8 : dense ? -6 : 0);
      function advance() {
        sheet(++page);
        y = 48;
      }
      function room(need: number) {
        if (y + need > bottom) advance();
      }
      function write(text: string, opts: Partial<Style> = {}, spacing = step, indent = 0) {
        const rows = wrap(text, w - indent, { size: fs, ...opts });
        if (rows.length > 1) room((rows.length <= 5 ? rows.length - 1 : 1) * spacing);
        for (let i = 0; i < rows.length; i++) {
          room(i === rows.length - 2 ? spacing : 0);
          renderRow(page, x + (i === 0 ? 0 : indent), y, rows[i]);
          y += spacing;
        }
      }
      function firstLineHeight(text: string) {
        const rows = wrap(text.trim().split('\n')[0], w - 11, { size: fs, highlight: true }).length;
        return Math.max(0, rows <= 5 ? rows - 1 : 1) * step;
      }
      function heading(title: string, keep = 2, firstHeight = 0) {
        if (y > top || page > 0) y += gap;
        room(Math.min(bottom - 48, Math.max((keep + 1) * step, step + 5 + firstHeight)));
        const rows = wrap(title.toUpperCase(), w, { size: side ? 9.7 : 10.7, bold: true, fill: accent });
        for (const row of rows) {
          renderRow(page, x, y, row);
          const from = x + total(row) + 10;
          if (end > from + 7) rect(page, from, y - 4, end - from, 0.85, line);
          y += step + 5;
        }
      }
      function details(value: string) {
        for (const line of value.split(/\r?\n/)) {
          if (!line.trim()) continue;
          const bullet = /^\s*(?:[•*-]|\d+[.)])\s/.test(line);
          write(line, { highlight: true }, step, bullet ? 11 : 0);
          y += (bullet ? (spacious ? 10 : dense ? 3.5 : 5.4) : 2.6) * scale;
        }
      }
      function skills() {
        if (!d.skills) return;
        heading('Skills');
        for (const entry of d.skills.split('\n')) {
          if (!entry.trim()) continue;
          const m = entry.match(/^(.{2,36}):\s+(.+)$/);
          if (m) {
            room(step * 2);
            if (side) {
              write(m[1], { bold: true, fill: ink });
              y += 2;
              write(m[2]);
              y += 11 * scale;
            } else {
              const tag = wrap(m[1] + ':', w, { size: fs, bold: true, fill: ink })[0];
              const tw = Math.max(145, total(tag) + 10);
              const lines = wrap(m[2], w - tw, { size: fs });
              if (tw < w * 0.6 && lines.length === 1) {
                renderRow(page, x, y, tag);
                renderRow(page, x + tw, y, lines[0]);
                y += step + (dense ? 1 : 5) * scale;
              } else {
                write(entry);
                y += 4;
              }
            }
          } else {
            write(entry);
            y += 4;
          }
        }
      }
      function education() {
        if (!d.education) return;
        heading('Education');
        for (const line of d.education.split('\n')) {
          const [degree, ...org] = line.split(' | ');
          room(step * (org.length ? 1 : 0));
          write(degree, { bold: !!org.length, fill: ink });
          if (org.length) write(org.join(' | '), { fill: muted });
        }
      }
      function section(title: string, text: string) {
        if (!text) return;
        heading(title, 2, firstLineHeight(text));
        details(text);
      }
      if (side) {
        if (d.contact) {
          heading('Contact', 1);
          write(d.contact, { size: Math.min(10.4, fs) });
        }
        skills();
        education();
        section('Certifications', d.certifications);
      } else {
        if (tall) {
          write(d.name, { size: 22, ...nameFont, fill: pine }, 26);
          write(d.role, { bold: true, fill: accent });
          y += 10;
        }
        if (!portfolio) {
          write(d.contact, { size: 10.8, fill: muted }, 15.4);
          room(6);
          rect(page, x, y - 3, w, 1, accent);
          y += 3;
        }
        section('Summary', d.summary);
        function projects() {
          if (!d.projects.trim()) return;
          for (const [index, block] of d.projects
            .trim()
            .split(/\n\s*\n/)
            .entries()) {
            const lines = block.split('\n');
            const header = lines.length > 1 && !/^[•*-]/.test(lines[0]) && lines[0].length < 120;
            const lead = header ? wrap(lines[0], w, { size: fs + 0.8, bold: true }).length * (step + 3) : 0;
            const keep = lead + firstLineHeight(lines[header ? 1 : 0]);
            if (index === 0) heading('Projects', 3, keep);
            if (header) {
              room(keep);
              write(lines.shift()!, { bold: true, fill: ink, size: fs + 0.8 }, step + 3);
            }
            details(lines.join('\n'));
          }
        }
        if (d.emphasis === 'education' && !hasSide) education();
        if (d.emphasis === 'skills' && !hasSide) skills();
        if (d.emphasis === 'projects') projects();
        const jobs = d.jobs.filter((j) => Object.values(j).some((s) => s.trim()));
        for (const [index, j] of jobs.entries()) {
          const label = [j.title, j.company].filter(Boolean).join(' | ');
          const titleRows = wrap(label, w, { size: fs + 1.4, bold: true }).length;
          const dateRows = wrap(j.dates, w, { size: fs - 0.6 }).length;
          const keep = Math.min(
            bottom - 48,
            titleRows * (step + 3) + dateRows * (step + 2) + firstLineHeight(j.lines),
          );
          if (index === 0) heading('Work experience', 4, keep);
          room(keep);
          write(label, { bold: true, size: fs + 1.4, fill: ink }, step + 3);
          write(j.dates, { size: fs - 0.6, fill: muted }, step + 2);
          details(j.lines);
          y += 4;
        }
        if (d.emphasis !== 'projects') projects();
        if (!hasSide) {
          if (d.emphasis !== 'skills') skills();
          if (d.emphasis !== 'education') education();
          section('Certifications', d.certifications);
        }
        section('Additional information', d.other);
      }
      return { page, y };
    }
    const main = column(margin, right, false);
    const side = hasSide ? column(446, 596, true) : { page: 0, y: 0 };
    return { pages, used: Math.max(main.y, side.y) };
  }
  // Give shorter resumes more breathing room. Only condense a longer one if it saves a page.
  const manual = d.spacing === 'compact' ? 0.91 : d.spacing === 'roomy' ? 1.09 : 1;
  let layout = compose(manual);
  if (d.spacing === 'standard') {
    if (layout.pages.length === 1 && layout.used < 685) {
      const expanded = compose(1.105, true);
      if (expanded.pages.length === 1) layout = expanded;
    } else if (layout.pages.length > 1) {
      const tighter = compose(0.92);
      if (tighter.pages.length < layout.pages.length) layout = tighter;
    }
  }
  for (const records of layout.pages) {
    const p = pdf.addPage([612, 792]);
    for (const [index, r] of records.entries()) {
      const { x, y, width, height, text, size, fill, path } = r;
      if (path) {
        p.drawSvgPath(path, {
          x,
          y,
          ...(r.stroke ? { borderColor: color(fill), borderWidth: 0.65 } : { color: color(fill) }),
        });
        continue;
      }
      if (width) {
        p.drawRectangle({ x, y, width, height, color: color(fill) });
        continue;
      }
      if (text)
        // Some readers merge large heading and role text across separate PDF text objects.
        p.drawText((r.serif || (size ?? 0) >= 22) && records[index + 1]?.y !== y ? text + ' ' : text, {
          x,
          y,
          size,
          color: color(fill),
          font: fontFor(Array.from(text)[0], { size: size!, bold: r.bold, serif: r.serif }),
        });
    }
  }
  return { pages: layout.pages, pdf: await pdf.save() };
}
