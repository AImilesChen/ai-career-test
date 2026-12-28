import { readSchools, type Education } from './builder-education';
import { isResumeTemplate, type ResumeTemplate } from './resume-templates';
import { sectionName } from './resume-headings';

export const basic: ResumeTemplate[] = ['classic', 'modern', 'minimal'];
export const labels = {
  summary: 'Summary',
  experience: 'Work experience',
  education: 'Education',
  skills: 'Skills',
  projects: 'Projects',
  certifications: 'Certifications',
  other: 'Additional information',
};
export type Section = keyof typeof labels;
export const optional: Section[] = ['summary', 'projects', 'certifications', 'other'];
export const position = () => ({ title: '', company: '', dates: '', lines: '' });
export type Position = ReturnType<typeof position>;
export function empty(theme: ResumeTemplate = 'classic') {
  return {
    title: 'Untitled resume',
    emphasis: 'experience' as 'experience' | 'projects' | 'education' | 'skills',
    layout: 'standard' as 'standard' | 'application' | 'portfolio',
    spacing: 'standard' as 'standard' | 'compact' | 'roomy',
    theme,
    jobs: [position()],
    name: '',
    role: '',
    contact: '',
    summary: '',
    education: '',
    skills: '',
    projects: '',
    certifications: '',
    other: '',
  };
}
export type Draft = ReturnType<typeof empty> & Education & {
  tone?: 'forest' | 'navy' | 'clay' | 'ink';
  typeface?: 'Serif' | 'Sans';
  scale?: -0.5 | 0 | 0.5;
  inset?: 34 | 45 | 56;
};
export type Saved = { id: string; version: number; title: string; expires: string };
export type Access = {
  cloud: boolean;
  premium: boolean;
  limit: number | null;
  legacy: boolean;
  reports: boolean;
  pro: boolean;
  edits: number;
  list: Saved[];
};
export function readDraft(input: unknown): Draft {
  if (!input || typeof input !== 'object') throw Error('draft');
  const d = input as Draft;
  if (!isResumeTemplate(d.theme) || !Array.isArray(d.jobs) || !d.jobs.length || d.jobs.length > 50)
    throw Error('format');
  const out: Draft = empty(d.theme);
  for (const k of Object.keys(out) as (keyof ReturnType<typeof empty>)[]) {
    if (k === 'theme' || k === 'jobs') continue;
    if (k === 'emphasis') {
      if (d.emphasis === undefined) continue;
      if (!['experience', 'projects', 'education', 'skills'].includes(d.emphasis)) throw Error('emphasis');
      out.emphasis = d.emphasis;
      continue;
    }
    if (k === 'layout') {
      if (d.layout === undefined) continue;
      if (!['standard', 'application', 'portfolio'].includes(d.layout)) throw Error('layout');
      out.layout = d.layout;
      continue;
    }
    if (k === 'spacing') {
      if (d.spacing === undefined) continue;
      if (!['compact', 'standard', 'roomy'].includes(d.spacing)) throw Error('spacing');
      out.spacing = d.spacing;
      continue;
    }
    if (typeof d[k] !== 'string') throw Error('field');
    out[k] = d[k];
  }
  // Older records omit all four preferences. Never spread untrusted backup fields.
  const options = {
    tone: ['forest', 'navy', 'clay', 'ink'],
    typeface: ['Serif', 'Sans'],
    scale: [-0.5, 0, 0.5],
    inset: [34, 45, 56],
  };
  for (const key of Object.keys(options) as (keyof typeof options)[]) {
    const value = d[key];
    if (value === undefined) continue;
    if (!(options[key] as unknown[]).includes(value)) throw Error('design');
    Object.assign(out, { [key]: value });
  }
  Object.assign(out, readSchools(d));
  out.jobs = d.jobs.map((job) => {
    const p = position();
    for (const k of Object.keys(p) as (keyof Position)[]) {
      if (typeof job[k] !== 'string') throw Error('job');
      p[k] = job[k];
    }
    return p;
  });
  if (!d.title.trim() || d.title.length > 100 || plain(out).length > 24000) throw Error('length');
  return out;
}
export function experience(d: Draft) {
  return d.jobs
    .map((j) => [[j.title, j.company].filter(Boolean).join(' | '), j.dates, j.lines].filter(Boolean).join('\n'))
    .filter(Boolean)
    .join('\n');
}
export function sectionOrder(d: Draft): Section[] {
  const sections = Object.keys(labels) as Section[];
  return d.emphasis === 'experience' || !d.emphasis
    ? sections
    : ['summary', d.emphasis, ...sections.filter((k) => k !== 'summary' && k !== d.emphasis)];
}
export function plain(d: Draft) {
  const out = [d.name, d.role, d.contact];
  for (const k of sectionOrder(d)) {
    const text = k === 'experience' ? experience(d) : d[k];
    if (text.trim()) out.push(labels[k].toUpperCase(), text);
  }
  return out.filter((v) => v.trim()).join('\n');
}
const translate: Record<string, Section> = {
  工作经历: 'experience',
  工作经验: 'experience',
  技能: 'skills',
  专业技能: 'skills',
  教育背景: 'education',
  教育经历: 'education',
  项目经历: 'projects',
  个人简介: 'summary',
  证书: 'certifications',
};
export function parseResume(raw: string): Draft {
  const d = empty();
  let section: Section | undefined;
  const experienceLines: string[] = [];
  const append = (a: string, b: string) => [a, b].filter(Boolean).join('\n');
  for (const orig of raw.split(/\r?\n/)) {
    let line = orig.trim();
    if (!line) continue;
    if (
      /^(?:selected )?(?:publications|exhibitions|honors|awards|languages|interests|volunteer activities|professional affiliations|presentations|patents|references|additional skills)[:]?$/i.test(
        line,
      )
    ) {
      section = 'other';
      d.other = append(d.other, line);
      continue;
    }
    const key =
      sectionName(line) || translate[line] || (/^additional information$/i.test(line) ? 'other' : undefined);
    if (key && Object.hasOwn(labels, key)) {
      section = key as Section;
      if (!line.includes(':')) continue;
      line = line.slice(line.indexOf(':') + 1).trim();
      if (!line) continue;
    }
    if (section === 'experience') experienceLines.push(line);
    else if (section) d[section] = append(d[section], line);
    else if (/@|https?:|linkedin\.|(?:\d[\s()+.-]*){7}/i.test(line)) d.contact = append(d.contact, line);
    else if (!d.name) d.name = line;
    else if (!d.role) d.role = line;
    else d.other = append(d.other, line);
  }
  const jobs: Position[] = [];
  let job = position();
  for (const [index, line] of experienceLines.entries()) {
    const bullet = /^[•*\-–]/.test(line);
    const next = experienceLines[index + 1] || '';
    const isTitle =
      !bullet &&
      (line.includes(' | ') || (!/\d{4}/.test(line) && /^.{0,14}\d{4}/.test(next) && !/^\s*[•*-]/.test(next)));
    if (isTitle) {
      if (Object.values(job).some(Boolean)) {
        jobs.push(job);
        job = position();
      }
      const [title, ...org] = line.split(' | ');
      job.title = title;
      job.company = org.join(' | ');
    } else if (!job.dates && !job.lines && !bullet && /\d{4}/.test(line)) job.dates = line;
    else job.lines = append(job.lines, line);
  }
  d.jobs = [...jobs, job];
  if (d.name) d.title = [d.name, d.role].filter(Boolean).join(' – ').slice(0, 100);
  return d;
}
export type Draw = {
  x: number;
  y: number;
  fill: string;
  text?: string;
  size?: number;
  bold?: boolean;
  serif?: boolean;
  length?: number;
  path?: string;
  stroke?: boolean;
  width?: number;
  height?: number;
};
export type Output = { pdf: Uint8Array; pages: Draw[][] };
export type RequestData =
  | { type: 'guide'; text: string; job: string }
  | { type: 'render'; draft: Draft }
  | { type: 'import'; file: File }
  | { type: 'check'; pdf: Uint8Array; job: string };
export type ResultData =
  | { signals: import('./builder-guide').Signals }
  | Output
  | { text: string; reordered?: boolean }
  | {
      score: number;
      breakdown?: { key: string; points: number; max: number }[];
      suggestions?: { text: string; tip: string }[];
      skills: { term: string; state: string }[];
    };
