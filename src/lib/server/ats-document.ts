import { getDocumentProxy } from 'unpdf';

import {sectionName} from '../resume-headings'
export {sectionName}

// Keep source ordering. A wide gutter separates fragments, but doesn't tell us
// which column to read first. Never join content across it or across pages.
export async function extractResumePdf(bytes: Uint8Array, maxChars: number, mode:"source"|"builder"="source") {
  const pdf = await getDocumentProxy(bytes);
  const chunks: string[] = [];
  let length = 0;
  let reordered=false;
  function append(s: string) {
    length += s.length;
    if (length > maxChars) throw Error('resume_text_too_large');
    if (s) chunks.push(s);
  }
  try {
    for (let i = 1; i <= pdf.numPages; i++) {
      const page = await pdf.getPage(i);
      try {
        const { items } = await page.getTextContent();
        // Builder only. Require two aligned headings, repeated lines in both columns
        // and a clear gutter. Leave ambiguous reading orders for manual review.
        if(mode==='builder'){
          const words=items.filter(t=>'str' in t&&t.str.trim()) as Extract<(typeof items)[number],{str:string}>[]
          const headings=words.filter(t=>sectionName(t.str)&&!t.str.includes(':')).slice(0,60)
          for(const left of headings){
            const x=left.transform[4],y=left.transform[5]
            const right=headings.find(t=>Math.abs(t.transform[5]-y)<4&&t.transform[4]-x>130)
            if(!right)continue
            const split=right.transform[4]-10
            const body=words.filter(t=>t.transform[5]<=y+4)
            const a=body.filter(t=>t.transform[4]<split),b=body.filter(t=>t.transform[4]>=split)
            if(a.length<3||b.length<3||a.some(t=>t.transform[4]+t.width>split-5))continue
            // Keep PDF text runs, including their whitespace, within their column.
            const group=(item:(typeof items)[number])=>!('str' in item)||item.transform[5]>y+4?0:item.transform[4]<split?1:2
            items.sort((a,b)=>group(a)-group(b))
            reordered=true
            break
          }
        }
        let last: { x: number; y: number; h: number } | undefined;
        for (const item of items) {
          if (!('str' in item)) continue;
          const [, , , , x, y] = item.transform;
          const h = Math.max(1, Math.abs(item.height));
          if (last && item.str.trim()) {
            const size = Math.max(last.h, h);
            const gap = x - last.x;
            if (Math.abs(last.y - y) > size * 0.52 || gap > size * 2.5 || gap < -size * 2) append('\n');
            else if (gap > size * 0.14 && !/\s$/.test(chunks.at(-1) || '')) append(' ');
          }
          append(item.str);
          if (item.hasEOL) {
            append('\n');
            last = undefined;
          } else if (item.str.trim()) last = { x: x + item.width, y, h };
        }
      } finally {
        page.cleanup();
      }
      if (i < pdf.numPages) append('\n');
    }
    const text = chunks
      .join('')
      .replace(/\r\n?/g, '\n')
      .replace(/[ \t]+/g, ' ')
      .replace(/ *\n */g, '\n')
      .replace(/\n{3,}/g, '\n\n')
      .trim();
    if (!text) throw Error('resume_has_no_extractable_text');
    return { text, pageCount: pdf.numPages, ...(reordered?{reordered}: {}) };
  } finally {
    await pdf.destroy();
  }
}
