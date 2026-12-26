import { PDFDocument, StandardFonts, rgb, PDFString, PDFName } from 'pdf-lib';
import { type Model, capitalize, interests } from './model';

// Generate locally. No upload, private result URL, order details or paid report job.
export async function createSummary(model: Model) {
  const doc = await PDFDocument.create();
  doc.setTitle('Career summary | AI Career Test');
  const page = doc.addPage([595, 842]),
    bold = await doc.embedFont(StandardFonts.HelveticaBold),
    regular = await doc.embedFont(StandardFonts.Helvetica),
    italic = await doc.embedFont(StandardFonts.TimesRomanBoldItalic);
  const ink = rgb(0.032, 0.185, 0.147),
    green = rgb(0.005, 0.39, 0.28),
    muted = rgb(0.23, 0.34, 0.31),
    line = rgb(0.84, 0.87, 0.82);
  const rect = (x: number, y: number, w: number, h: number, color = green) =>
    page.drawRectangle({ x, y: 842 - y - h, width: w, height: h, color });
  function text(value: string, x: number, y: number, size = 11, font = regular, color = ink, width = 512) {
    const safe = Array.from(value)
      .map((c) => (font.getCharacterSet().includes(c.codePointAt(0)!) ? c : '-'))
      .join('');
    let copy = safe.slice(0, 160);
    while (copy.length && font.widthOfTextAtSize(copy, size) > width - 10) copy = copy.slice(0, -1);
    if (copy.length < safe.length) copy = copy.trimEnd() + '...';
    page.drawText(copy, { x, y: 842 - y, size, font, color });
  }
  rect(0, 0, 595, 842, rgb(1, 0.992, 0.966));
  rect(0, 0, 595, 6);
  text('AI Career Test', 40, 43, 15, bold);
  text('FREE RESULTS', 471, 42, 10, bold, green);
  rect(40, 60, 515, 1, line);
  text(model.profile, 40, 111, 34, italic, green);
  text(
    model.limited
      ? 'These are unranked examples. Compare the activities that interest you.'
      : model.signals
        ? 'Your interests include ' + model.signals + '.'
        : 'Your saved career directions are listed below.',
    40,
    145,
    12,
  );
  text(model.limited ? 'CAREERS TO EXPLORE' : 'YOUR MATCHES', 40, 182, 10, bold, green);
  const roles = model.roles.slice(0, 5);
  const images = await Promise.all(
    roles.map(async (r) => {
      if (!r.art) return null;
      try {
        const response = await fetch(r.art);
        if (response.ok) return await doc.embedJpg(await response.arrayBuffer());
      } catch {
        /* Text remains available if artwork is offline. */
      }
      return null;
    }),
  );
  roles.forEach((r, i) => {
    const y = 197 + i * 71;
    rect(40, y, 515, 1, line);
    const pic = images[i];
    if (pic) page.drawImage(pic, { x: 40, y: 842 - y - 58, width: 74, height: 46 });
    else text(model.limited ? '•' : String(i + 1).padStart(2, '0'), 52, y + 40, 18, bold, green);
    const left = pic ? 130 : 90;
    const width = 478 - left;
    const words = r.title.split(' ');
    let first = words.shift() || '';
    while (words.length && bold.widthOfTextAtSize(first + ' ' + words[0], 13) < width - 10)
      first += ' ' + words.shift();
    text(first, left, y + 22, 13, bold, ink, width);
    if (words.length) text(words.join(' '), left, y + 38, 13, bold, ink, width);
    const detail = r.metrics.length
      ? r.metrics
          .slice(0, 3)
          .map(([k, v]) => k + ' ' + v)
          .join('   /   ')
      : r.focus;
    text(detail, left, y + 54, 10, regular, muted, 550 - left);
    if (r.score !== null) text(r.score + model.unit, 484, y + 30, 15, bold, green, 82);
  });
  if (model.sorted.length) {
    rect(40, 561, 515, 112, rgb(0.97, 0.94, 0.86));
    text('Your career interests', 56, 588, 16, bold);
    (model.limited ? interests : model.sorted).forEach((k, i) => {
      const x = 56 + (i % 2) * 253,
        y = 613 + Math.floor(i / 2) * 21;
      const v = model.dims[k];
      text(capitalize(k), x, y, 11);
      rect(x + 92, y - 7, 92, 5, line);
      rect(x + 92, y - 7, 0.92 * v, 5);
      text(String(v), x + 197, y, 11, bold, green);
    });
  }
  text('A decision to explore', 40, 708, 16, bold);
  text('Compare two job postings. Which daily tasks would you like to repeat?', 40, 733, 12);
  text('Check the requirements and the balance between those tasks before deciding.', 40, 751, 12);
  rect(40, 776, 515, 1, line);
  text(
    model.limited
      ? 'The examples are unranked.'
      : model.latest
        ? 'Fit scores reflect interests (65%), work style (20%) and self-rated skills (15%).'
        : 'Original scores from your saved assessment. Different versions may use different scales.',
    40,
    795,
    10,
    regular,
    muted,
  );
  text('AI Career Test     /     Personal summary', 40, 812, 9, regular, muted);
  text(model.modern ? 'O*NET data credits and scoring' : 'Current methodology', 398, 812, 9, bold, green);
  const link = doc.context.obj({
    Type: 'Annot',
    Subtype: 'Link',
    Rect: [396, 24, 556, 41],
    Border: [0, 0, 0],
    A: { S: 'URI', URI: PDFString.of('https://aicareertest.work/methodology#data-sources') },
  });
  page.node.set(PDFName.of('Annots'), doc.context.obj([doc.context.register(link)]));
  return doc.save();
}
export async function saveSummary(model: Model) {
  const bytes = await createSummary(model);
  const url = URL.createObjectURL(new Blob([new Uint8Array(bytes)], { type: 'application/pdf' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = 'My-career-summary.pdf';
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60000);
}
