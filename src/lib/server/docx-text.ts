import { SaxesParser } from 'saxes';
import { strFromU8 } from 'fflate';

type ListRef = { id?: string; level?: string; parent?: string };
type Attributes = Record<string, string>;

// Read only the three WordprocessingML parts needed for paragraph text and numbering.
// Do not resolve external entities or follow package relationships.
function walk(
  bytes: Uint8Array | undefined,
  enter: (name: string, attrs: Attributes, parent?: string) => void,
  leave?: (name: string) => void,
  text?: (s: string) => void,
) {
  if (!bytes) return;
  // Exports from earlier versions put a template comment before the XML declaration.
  const xml = strFromU8(bytes).replace(/^<!-- template:[\w-]+ -->(?=<\?xml )/, '');
  if (/<!DOCTYPE|<!ENTITY/i.test(xml)) throw Error('docx_unsafe_xml');
  const stack: string[] = [];
  const parser = new SaxesParser({ position: false, xmlns: false });
  parser.on('opentag', (tag) => {
    if (stack.length >= 256) throw Error('docx_archive_invalid');
    enter(tag.name, tag.attributes, stack.at(-1));
    stack.push(tag.name);
  });
  parser.on('closetag', (tag) => {
    stack.pop();
    leave?.(tag.name);
  });
  if (text) {
    const append = (s: string) => {
      if (stack.at(-1) === 'w:t') text(s);
    };
    parser.on('text', append);
    parser.on('cdata', append);
  }
  try {
    parser.write(xml).close();
  } catch {
    throw Error('docx_archive_invalid');
  }
}

function property(ref: ListRef, name: string, a: Attributes, parent?: string) {
  if (parent === 'w:numPr' && name === 'w:numId') ref.id = a['w:val'];
  if (parent === 'w:numPr' && name === 'w:ilvl') ref.level = a['w:val'];
}

export function wordParagraphs(parts: Record<string, Uint8Array>) {
  const styles = new Map<string, ListRef>(),
    definitions = new Map<string, string>();
  const formats = new Map<string, string>();
  let style: ListRef | undefined;
  walk(
    parts['word/styles.xml'],
    (name, a, parent) => {
      if (name === 'w:style' && a['w:type'] === 'paragraph') {
        style = {};
        styles.set(a['w:styleId'], style);
      }
      if (!style) return;
      if (name === 'w:basedOn') style.parent = a['w:val'];
      property(style, name, a, parent);
    },
    (name) => {
      if (name === 'w:style') style = undefined;
    },
  );

  let num = '',
    abstract = '',
    level = '0';
  walk(
    parts['word/numbering.xml'],
    (name, a) => {
      if (name === 'w:abstractNum') abstract = 'a' + a['w:abstractNumId'];
      if (name === 'w:num') num = 'n' + a['w:numId'];
      if (name === 'w:abstractNumId' && num) definitions.set(num, 'a' + a['w:val']);
      if (name === 'w:lvl') level = a['w:ilvl'] || '0';
      if ((abstract || num) && name === 'w:numFmt') formats.set((num || abstract) + '/' + level, a['w:val']);
    },
    (name) => {
      if (name === 'w:abstractNum') abstract = '';
      if (name === 'w:num') num = '';
    },
  );

  function isList(ref: ListRef) {
    let { id, level, parent } = ref;
    for (let depth = 0; parent && depth < 32; depth++) {
      const base = styles.get(parent);
      if (!base) break;
      id ??= base.id;
      level ??= base.level;
      parent = base.parent;
    }
    if (!id || id === '0') return false;
    const key = 'n' + id,
      suffix = '/' + (level || '0');
    const fmt = formats.get(key + suffix) ?? formats.get(definitions.get(key) + suffix);
    return !!fmt && fmt !== 'none';
  }

  const lines: string[] = [];
  const paragraphs: (ListRef & { value: string })[] = [];
  let ignored = 0;
  walk(
    parts['word/document.xml'],
    (name, a, parent) => {
      if (name === 'w:del' || name === 'w:moveFrom' || name === 'w:pPrChange') ignored++;
      if (ignored) return;
      if (name === 'w:p') paragraphs.push({ value: '' });
      const p = paragraphs.at(-1);
      if (!p) return;
      if (name === 'w:pStyle') p.parent = a['w:val'];
      property(p, name, a, parent);
      if (name === 'w:tab') p.value += ' ';
      if (name === 'w:br' || name === 'w:cr') p.value += '\n';
    },
    (name) => {
      if (name === 'w:del' || name === 'w:moveFrom' || name === 'w:pPrChange') {
        ignored--;
        return;
      }
      if (ignored || name !== 'w:p') return;
      const p = paragraphs.pop();
      if (!p) return;
      const value = p.value.trim();
      // One marker per paragraph, even when a manual bullet is already present.
      const marker = value && !/^(?:[-•*]|\d+[.)])\s+/.test(value) && isList(p);
      lines.push(marker ? '• ' + value : value);
    },
    (s) => {
      const p = paragraphs.at(-1);
      if (p && !ignored) p.value += s;
    },
  );
  return lines.join('\n');
}
