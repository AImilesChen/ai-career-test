export const qualifications = [
  'High school diploma', 'Associate degree', 'Bachelor of Arts', 'Bachelor of Science',
  'Bachelor of Engineering', 'Master of Arts', 'Master of Science', 'MBA', 'PhD',
];

export const newSchool = (id: string) => ({
  id, school: '', degree: '', field: '', year: '', studying: false, custom: false,
});
export type School = ReturnType<typeof newSchool>;
export type Education = { education: string; educationEntries?: School[]; educationLegacy?: string };

// Old versions, ATS checks, PDF and Word share this read-only projection.
export function schoolText(entries: School[], legacy = '') {
  const rows = entries.map(({ school, degree, field, year, studying }) => {
    const award = [degree.trim(), field.trim()].filter(Boolean).join(' in ');
    if (!award && !school.trim()) return '';
    const date = studying ? (year ? 'Expected ' + year : 'In progress') : year;
    return [award, [school.trim(), date].filter(Boolean).join(', ')].filter(Boolean).join(' | ');
  });
  return [legacy, ...rows].filter(Boolean).join('\n');
}
export function structured(d: Education) {
  return d.educationEntries && schoolText(d.educationEntries, d.educationLegacy) === d.education;
}
export function readSchools(d: Education): Partial<Education> {
  if (d.educationEntries === undefined) return {};
  const entries = d.educationEntries;
  const legacy = d.educationLegacy ?? '';
  if (!Array.isArray(entries) || entries.length > 50 || typeof legacy !== 'string' || legacy.length > 24000)
    throw Error('education');
  const ids = new Set<string>();
  const clean = entries.map((row) => {
    if (!row || typeof row.id !== 'string' || !/^[\w-]{1,64}$/.test(row.id) || ids.has(row.id) ||
        typeof row.year !== 'string' || !/^(?:\d{4})?$/.test(row.year) ||
        typeof row.studying !== 'boolean' || typeof row.custom !== 'boolean' ||
        ![row.school,row.degree,row.field].every(v => typeof v === 'string' && v.length <= 200 && !/[\r\n]/.test(v)))
      throw Error('education');
    ids.add(row.id);
    const { id, school, degree, field, year, studying, custom } = row;
    return { id, school, degree, field, year, studying, custom };
  });
  // An older editor may have changed the text. Never resurrect stale metadata.
  return schoolText(clean, legacy) === d.education ? { educationEntries: clean, educationLegacy: legacy } : {};
}
