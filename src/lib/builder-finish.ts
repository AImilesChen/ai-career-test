import { basic, type Draft, type Output } from './builder-model';
import { groupSkills } from './builder-content';
import type { Stage } from './builder-strategy';
import type { ResumeTemplate } from './resume-templates';

// Classify the target for design only. It never supplies a qualification or a job title.
function design(role: string, stage: Stage): ResumeTemplate {
  if (stage === 'student') return 'graduate';
  if (stage === 'transition') return 'career-switcher';
  if (/\b(?:academic|professor|research fellow|scientist|lecturer)\b/i.test(role)) return 'academic-research';
  if (/\b(?:sales|marketing|account executive|business development)\b/i.test(role)) return 'sales-impact';
  if (stage === 'lead' || /\b(?:manager|director|president|head|chief)\b/i.test(role)) return 'executive';
  if (/\b(?:designer|illustrator|architect|artist|creative|photographer)\b/i.test(role)) return 'project-portfolio';
  if (/\b(?:developer|engineering|engineer|programmer|software|data|database|security|systems)\b/i.test(role))
    return 'tech';
  return 'contemporary-clean';
}

export function finishOptions(d: Draft, stage: Stage, focus: string[], premium: boolean): Draft[] {
  const recommended = design(d.role, stage);
  const grouped = groupSkills(d.skills, (skill) => Number(focus.some((t) => skill.toLowerCase() === t.toLowerCase())));
  // Keep custom categories as typed. Combine adjacent system-generated
  // tool groups rather than dedicating a separate row to each application.
  const family: Record<string, string> = {
    Programming: 'Languages & data',
    'Data platforms': 'Languages & data',
    'Web development': 'Web & platforms',
    'Cloud & operations': 'Web & platforms',
    Spreadsheets: 'Business tools',
    'Other tools & skills': 'Business tools',
    'Project delivery': 'Coordination',
    Operations: 'Coordination',
    'Customer support': 'Service & support',
  };
  const categories = new Map<string, string[]>();
  const labels = grouped.split('\n').map((line) => line.match(/^([^:]+): (.+)$/));
  if (labels.length >= 3 && labels.every(Boolean)) {
    for (const item of labels) {
      const [, name, items] = item!;
      const tools = items.split(', ');
      const label =
        name === 'Data & reporting' && recommended === 'tech' && items === 'SQL'
          ? 'Languages & data'
          : name === 'Other tools & skills' &&
              !tools.every((t) => /^(outlook|word|microsoft office|powerpoint|slack|teams|office 365)$/i.test(t))
            ? name
            : Object.hasOwn(family, name)
              ? family[name]
              : name;
      categories.set(label, [...new Set([...(categories.get(label) || []), ...tools])]);
    }
  }
  const skills = categories.size
    ? [...categories].map(([label, items]) => label + ': ' + items.join(', ')).join('\n')
    : grouped;
  const base: Draft = {
    ...d,
    skills,
    spacing: 'standard',
    scale: 0,
    inset: 45,
    emphasis: stage === 'student' && d.projects.trim() ? 'projects' : d.emphasis,
  };
  const application: Draft = {
    ...base,
    theme: 'classic',
    layout: 'application',
    tone: stage === 'lead' ? 'navy' : 'forest',
    typeface: recommended === 'tech' ? 'Sans' : 'Serif',
  };
  const designed: Draft = { ...base, layout: 'standard', theme: premium ? recommended : 'modern' };
  const creative = /\b(designer|illustrator|artist|creative|photographer)\b/i.test(d.role) && !!d.projects.trim();
  const portfolio: Draft = { ...application, layout: 'portfolio', tone: 'clay' };
  const options: Draft[] = [
    ...(premium && !basic.includes(d.theme) && d.layout === 'standard' ? [{ ...base, theme: d.theme }] : []),
    ...(creative ? [portfolio] : []),
    designed,
    application,
    { ...designed, spacing: 'roomy' },
    { ...application, inset: 34, scale: -0.5, spacing: 'compact' },
    ...(premium ? [{ ...designed, theme: 'one-page-focus' as const }] : []),
  ];
  return options.filter(
    (o, i) => options.findIndex((x) => x.theme === o.theme && x.layout === o.layout && x.spacing === o.spacing) === i,
  );
}

// Test real paginated output. Prefer a readable page over a squeezed layout.
// Never drop a section to hit a page target. All attempts are local.
export async function fitResume(
  d: Draft,
  stage: Stage,
  focus: string[],
  premium: boolean,
  render: (draft: Draft) => Promise<Output['pages']>,
) {
  const options = finishOptions(d, stage, focus, premium);
  let best: Draft | undefined,
    lowest = Infinity;
  for (const candidate of options) {
    try {
      const pages = await render(candidate);
      if (!pages.length || pages.some((page) => !page.some((r) => r.text?.trim()))) continue;
      const y = pages
        .at(-1)!
        .filter((r) => r.text?.trim())
        .map((r) => r.y);
      const depth = 792 - Math.min(...y);
      const compact = candidate.spacing === 'compact' || candidate.theme === 'one-page-focus';
      const rows = pages.at(-1)!.filter((r) => r.text?.trim());
      const orphan = pages.length > 1 && (new Set(rows.map((r) => r.y)).size <= 3 || depth < 160);
      const small = rows.filter((r) => r.size && r.size < 10.5).length / rows.length;
      const whiteSpace = Math.max(0, 655 - depth) / 82;
      const narrow = rows.some((r) => r.y < 34 || r.x < 14 || r.x + (r.length || 0) > 600);
      const preferred =
        candidate === options[0] || (candidate.theme === options[0].theme && candidate.layout === options[0].layout);
      // A readable second page is preferable to a squeezed document.
      const penalty =
        (orphan ? 5 : 0) + (compact ? 3 : 0) + small * 7 + whiteSpace + (narrow ? 16 : 0) + (preferred ? 0 : 1.1);
      const score = pages.length * 9 + penalty;
      if (score < lowest) {
        lowest = score;
        best = candidate;
      }
      if (score === 9) break;
    } catch {
      /* Try the other supported layout before falling back to the current one. */
    }
  }
  return best || d;
}
