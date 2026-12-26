import { writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { PDFDocument, StandardFonts, degrees, rgb, type PDFFont, type PDFPage } from 'pdf-lib';
import { sampleCareerMatches, sampleReportSections, sampleRoadmap, sampleWorksheets } from '../src/lib/sample-report';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const output = resolve(root, 'legacy-sample-career-report.pdf');
const pageWidth = 612;
const pageHeight = 792;
const teal = rgb(0.047, 0.486, 0.439);
const navy = rgb(0.075, 0.161, 0.145);
const muted = rgb(0.27, 0.36, 0.34);
const pale = rgb(0.93, 0.97, 0.96);

function wrap(text: string, font: PDFFont, size: number, maxWidth: number) {
  const words = text.split(/\s+/);
  const lines: string[] = [];
  let line = '';
  for (const word of words) {
    const candidate = line ? `${line} ${word}` : word;
    if (font.widthOfTextAtSize(candidate, size) <= maxWidth) line = candidate;
    else { if (line) lines.push(line); line = word; }
  }
  if (line) lines.push(line);
  return lines;
}

function drawWrapped(page: PDFPage, text: string, x: number, y: number, options: { font: PDFFont; size?: number; color?: ReturnType<typeof rgb>; maxWidth?: number; leading?: number }) {
  const size = options.size ?? 10;
  const leading = options.leading ?? size * 1.55;
  const lines = wrap(text, options.font, size, options.maxWidth ?? 500);
  lines.forEach((line, index) => page.drawText(line, { x, y: y - index * leading, size, font: options.font, color: options.color ?? muted }));
  return y - lines.length * leading;
}

function decorate(page: PDFPage, pageNumber: number, regular: PDFFont, bold: PDFFont) {
  page.drawText('SAMPLE', { x: 118, y: 330, size: 92, font: bold, color: teal, rotate: degrees(28), opacity: 0.055 });
  page.drawLine({ start: { x: 52, y: 48 }, end: { x: 560, y: 48 }, thickness: 0.6, color: rgb(0.82, 0.87, 0.85) });
  page.drawText('SAMPLE - ILLUSTRATIVE DATA - NOT A PERSONAL RESULT', { x: 52, y: 30, size: 7.5, font: bold, color: teal });
  page.drawText(String(pageNumber).padStart(2, '0'), { x: 542, y: 30, size: 8, font: regular, color: muted });
}

function addSectionPage(pdf: PDFDocument, index: number, title: string, blocks: Array<{ heading: string; text: string }>, regular: PDFFont, bold: PDFFont) {
  const page = pdf.addPage([pageWidth, pageHeight]);
  decorate(page, index + 1, regular, bold);
  page.drawText(String(index).padStart(2, '0'), { x: 52, y: 724, size: 10, font: bold, color: teal });
  page.drawText(title, { x: 88, y: 716, size: 23, font: bold, color: navy });
  page.drawLine({ start: { x: 52, y: 690 }, end: { x: 560, y: 690 }, thickness: 1.2, color: teal });
  let y = 654;
  for (const block of blocks) {
    page.drawText(block.heading.toUpperCase(), { x: 52, y, size: 8.5, font: bold, color: teal });
    y = drawWrapped(page, block.text, 52, y - 18, { font: regular, size: 10.3, maxWidth: 500, leading: 16 }) - 18;
  }
}

async function main() {
  const pdf = await PDFDocument.create();
  pdf.setTitle('Sample Complete Career Report');
  pdf.setSubject('Illustrative public sample report');
  pdf.setAuthor('AI Career Test');
  const regular = await pdf.embedFont(StandardFonts.Helvetica);
  const bold = await pdf.embedFont(StandardFonts.HelveticaBold);

  const cover = pdf.addPage([pageWidth, pageHeight]);
  cover.drawRectangle({ x: 0, y: 0, width: pageWidth, height: pageHeight, color: rgb(0.965, 0.98, 0.975) });
  cover.drawRectangle({ x: 0, y: 0, width: 18, height: pageHeight, color: teal });
  cover.drawText('AI CAREER TEST', { x: 58, y: 714, size: 9, font: bold, color: teal });
  cover.drawText('Sample Complete', { x: 58, y: 610, size: 37, font: bold, color: navy });
  cover.drawText('Career Report', { x: 58, y: 565, size: 37, font: bold, color: navy });
  cover.drawText('Creative Systems Explorer', { x: 58, y: 515, size: 19, font: bold, color: teal });
  drawWrapped(cover, 'A fictional, privacy-safe example showing how assessment signals become career hypotheses, trade-offs, validation experiments, and a 30/60/90-day action plan.', 58, 474, { font: regular, size: 12, maxWidth: 430, leading: 19 });
  cover.drawRectangle({ x: 58, y: 284, width: 418, height: 108, color: pale, borderColor: rgb(0.69, 0.82, 0.78), borderWidth: 1 });
  cover.drawText('WHAT THIS SAMPLE CONTAINS', { x: 78, y: 364, size: 8.5, font: bold, color: teal });
  cover.drawText('10 report sections  |  5 career matches  |  practical worksheets', { x: 78, y: 334, size: 11, font: bold, color: navy });
  cover.drawText('Illustrative data only - your result and priorities will differ.', { x: 78, y: 308, size: 9.5, font: regular, color: muted });
  cover.drawText('SAMPLE', { x: 300, y: 110, size: 82, font: bold, color: teal, rotate: degrees(18), opacity: 0.08 });
  decorate(cover, 1, regular, bold);

  const matchSummary = sampleCareerMatches.map((match) => `${match.score}/100 ${match.title}: ${match.evidence} Trade-off: ${match.tradeoff}`).join('\n');
  const roadmapSummary = sampleRoadmap.map((phase) => `${phase.days} - ${phase.title}. ${phase.actions.join(' ')} Outcome: ${phase.outcome}`).join('\n');

  const sections: Array<Array<{ heading: string; text: string }>> = [
    [
      { heading: 'Working hypothesis', text: 'This profile is most engaged when research, creative problem solving, and clear communication come together. The five suggested directions are hypotheses to test, not prescriptions.' },
      { heading: 'Likely strengths', text: 'Finding patterns, reframing unclear problems, explaining complexity, and improving ideas through feedback.' },
      { heading: 'Limits', text: 'This aggregate assessment does not know qualifications, finances, health, location, accessibility needs, or current labor-market conditions. Use the report for structured exploration, not as a guarantee or professional advice.' },
    ],
    [
      { heading: 'Strongest pattern', text: 'Investigative 88, Artistic 84, and Social 76 form the strongest sample combination. Enterprising 61, Conventional 54, and Realistic 47 provide context rather than exclusions.' },
      { heading: 'What it may mean', text: 'The fictional profile may prefer work that combines inquiry, creation, and making information useful to other people.' },
      { heading: 'Validation question', text: 'How much research, creation, and direct interaction does each target role contain during a normal week?' },
    ],
    [
      { heading: 'Work style', text: 'Openness 86, Agreeableness 78, Conscientiousness 74, and Emotional stability 67 suggest an exploratory, considerate style with enough organization to carry ideas into delivery.' },
      { heading: 'Environment to test', text: 'Collaborative work with decision clarity, regular feedback, and room to improve an approach after evidence arrives.' },
      { heading: 'Watch for', text: 'Constant context switching or unclear ownership can prevent thoughtful work from becoming a finished outcome.' },
    ],
    [
      { heading: 'Priority values', text: 'Growth 89, Autonomy 83, and Impact 81 are stronger than Stability 62 in this fictional profile.' },
      { heading: 'Potential tension', text: 'Autonomy can conflict with stakeholder review and operational constraints. A realistic role preview should test both freedom and accountability.' },
      { heading: 'Interview prompt', text: 'Ask a practitioner which decisions they can make independently and which require approval, evidence, or cross-team coordination.' },
    ],
    [
      { heading: 'Practical signals', text: 'Communication 82, Adaptability 81, Analysis 79, and Planning 72 are promising self-reported signals that still require work samples or observed evidence.' },
      { heading: 'AI readiness', text: 'Learning 84, output judgment 78, execution 76, and privacy awareness 73 suggest potential to use AI as an assistant while retaining human verification and responsibility.' },
      { heading: 'Evidence standard', text: 'Do not claim a skill is job-ready until a portfolio artifact, work example, feedback, or measured result supports it.' },
    ],
    [
      { heading: 'How to read the matches', text: 'Scores organize hypotheses from available signals. They do not predict hiring, salary, job quality, or long-term satisfaction.' },
      { heading: 'Five directions', text: matchSummary },
      { heading: 'Decision rule', text: 'Compare the real tasks, constraints, entry requirements, and personal response to a small experiment before choosing a path.' },
    ],
    [
      { heading: 'Priority 1 - Research synthesis', text: 'Move from collecting observations to a concise, evidence-backed recommendation. Proof: a research readout with themes, evidence, and one decision.' },
      { heading: 'Priority 2 - Role-specific craft', text: 'Choose one target path and practice its core artifact. Proof: a prototype, learning module, content model, or service map.' },
      { heading: 'Priority 3 - Outcome measurement', text: 'Show how work changed understanding, behavior, efficiency, or task completion without exaggerating the result.' },
    ],
    [
      { heading: 'Risk to monitor', text: 'Routine drafting, summarizing, basic layouts, and initial analysis may require less manual time. Roles still need people who frame the question, verify evidence, and own consequences.' },
      { heading: 'Leverage opportunity', text: 'Use AI for alternatives and first drafts, then check claims against source material, user evidence, policy, and domain constraints.' },
      { heading: 'Safety baseline', text: 'Do not upload confidential employer or participant data without authorization. Keep a source trail and be ready to explain your judgment and edits.' },
    ],
    [
      { heading: 'Action plan', text: roadmapSummary },
      { heading: 'Progress measure', text: 'By day 90, choose continue, adjust, or adjacent path based on evidence gained—not only initial enthusiasm.' },
    ],
    [
      { heading: 'Resume themes', text: 'Frame the problem, identify the user or business need, state the action you personally took, and report only measured outcomes or evidence you can support.' },
      { heading: 'Interview themes', text: 'Prepare examples about feedback changing your approach, balancing user needs with constraints, and verifying AI-assisted or evidence-based recommendations.' },
      { heading: 'Included worksheet themes', text: sampleWorksheets.join(' | ') },
      { heading: 'Next step', text: 'Start with the free assessment. Purchase only if the complete report, five career hypotheses, and practical worksheets match what you need.' },
    ],
  ];

  sampleReportSections.forEach((section, index) => addSectionPage(pdf, index + 1, section.title, sections[index], regular, bold));
  await writeFile(output, await pdf.save());
  console.log(`wrote ${output} (${pdf.getPageCount()} pages)`);
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
