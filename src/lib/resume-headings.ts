const headings: Record<string, RegExp> = {
  summary:
    /^(?:(?:professional|career|executive|personal|profile|qualifications) )?(?:summary|profile|objective)$|^about me$/,
  experience:
    /^(?:(?:work|employment|relevant|professional|career|industry|internship|volunteer|related|prior|selected) ){0,2}(?:experience|history|employment|work experience)$|^positions held$/,
  education:
    /^(?:education(?: and training)?|academic (?:background|history|qualifications)|educational background|degrees?)$/,
  skills:
    /^(?:(?:technical|core|key|professional|software|computer|hard|soft|relevant) )?(?:skills|competencies|technologies|tools|skills and tools|tools and technologies|skills and technologies|skills and competencies)$/,
  projects: /^(?:(?:personal|technical|key|academic|selected|relevant) )?projects?$/,
  certifications:
    /^(?:professional )?(?:certifications?|certificates?|licen[sc]es?|licen[sc]es and certifications|certifications and licen[sc]es)$/,
};
export function sectionName(line: string): string | undefined {
  const key = line.split(':', 1)[0].trim();
  if (!key || key.length > 70) return;
  const clean = key
    .toLowerCase()
    .replace(/&/g, ' and ')
    .replace(/[^a-z]+/g, ' ')
    .trim();
  return Object.keys(headings).find((name) => headings[name].test(clean));
}
