import { describe, it, expect } from 'vitest';
import { PDFDocument } from 'pdf-lib';
import { mapEvidence, buildDiagnostic, extractPdfText, buildDocx, extractDocxText } from './resume-pipeline';
import { buildEvidenceMappedResumeTailoringInput } from './resume-tailoring-provider';
function result(text: string, jd: string) {
  const mapped = mapEvidence('Example Candidate\n\nExperience\n' + text, 'Required: ' + jd);
  return Object.fromEntries(mapped.requirements.map((r, i) => [r.term, mapped.evidence[i].state]));
}
describe('versioned ATS diagnosis', () => {
  it('keeps a wrapped field of study out of the skills and finds preferred A/B testing', () => {
    const resume = 'Experience\nBuilt reports with SQL.\nEducation\nBachelor of Science';
    const posting = "Required Qualifications\n- Bachelor's degree in Statistics, Mathematics, Computer Science, or a related field.\n- SQL\nPreferred Qualifications\n- Experience with A/B testing.";
    const baseline = mapEvidence(resume, posting);
    for (const split of ['\n', '\r\n  ']) {
      const wrapped = mapEvidence(resume, posting.replace('Computer Science', 'Computer' + split + 'Science'));
      expect(wrapped.requirements).toEqual(baseline.requirements);
      expect(wrapped.requirements).not.toContainEqual(expect.objectContaining({ term: 'science' }));
      expect(wrapped.requirements).toContainEqual(expect.objectContaining({ term: 'a/b testing', importance: 'preferred' }));
    }
  });

  it('maps headings without firing on ordinary prose', () => {
    const d = buildDiagnostic(
      'Professional Summary\nTeam lead\nWork Experience\nCreated reports.\nEducation\nUniversity\nTechnical Skills\nSQL',
    );
    expect(d.sections).toEqual(['summary', 'experience', 'education', 'skills']);
    expect(buildDiagnostic('Experience designing dashboards for retailers').sections).toEqual([]);
  });
  it('keeps original nonempty offsets across blank lines and gates paid evidence', () => {
    const src =
      'Casey Example\ncasey@example.org\nExperience\n\nBuilt dashboards in Power BI.\nNo professional experience with Python.\nSkills\nSQL';
    const x = mapEvidence(src, 'Required: Power BI, SQL, Python. Preferred: Tableau.');
    expect(x.requirements.map((r) => r.term).sort()).toEqual(['power bi', 'python', 'sql', 'tableau']);
    expect(x.requirements.find((r) => r.term === 'tableau')?.importance).toBe('preferred');
    expect(buildEvidenceMappedResumeTailoringInput(src, x.requirements, x.evidence).sourceSpans).toEqual([
      { id: 'span-4', text: 'Built dashboards in Power BI.', requirementTerms: ['power bi'] },
    ]);
  });
  it.each([
    ['No professional experience with Python.', 'Python'],
    ['Only studied SQL in a course.', 'SQL'],
    ['Managed a team that used Tableau.', 'Tableau'],
    ['Built dashboard for another team using Excel.', 'Excel'],
    ['Skill list: SQL, Python.', 'SQL'],
    ['Technical Skills\n- Used SQL', 'SQL'],
    ['Technical Skills\n- Used SQL and Python', 'SQL'],
    ['Technical Skills\n- Azure DevOps Services', 'Azure DevOps Services'],
    ['Deployed JavaScript services.', 'Java'],
    ['Shared the word count for a document.', 'Microsoft Word'],
    ['Prepared financial reports in Excel.', 'Oracle Financials'],
    ['Analyzed purchasing power and worked with a BI team.', 'Power BI'],
    ['Built dashboards using Python for 2 years.', '5 years of Python experience'],
    ['Used Python and worked for 6 years in finance.', '5 years of Python experience'],
    ['Used AWS on an infrastructure project.', 'AWS Certified Solutions Architect'],
    ['Pursuing a Bachelor degree.', 'Bachelor degree'],
    ['Education\nBachelor of Arts', 'Master degree'],
    ['Used Python in training only.', 'Python'],
    ['Certifications\nAWS Certified Solutions Architect (expired)', 'AWS Certified Solutions Architect'],
  ])('never certifies unsupported evidence %s vs %s', (s, q) => {
    const items = Object.values(result(s, q));
    expect(items.length).toBeGreaterThan(0);
    expect(items).not.toContain('supported');
  });
  it.each([
    ['Managed deployments on AWS.', 'Amazon Web Services'],
    ['Technical Skills\n- Administered Salesforce reports and monthly quota reviews.', 'Salesforce'],
    ['Technical Skills\n- Used Visual Studio for code reviews.', 'Visual Studio'],
    ['Created reports with Microsoft Power BI.', 'Power BI'],
    ['Used C++ for network services.', 'C++'],
    ['Built tools using C#.', 'C#'],
    ['Built interfaces using JS.', 'JavaScript'],
    ['Maintained Postgres instances.', 'PostgreSQL'],
    ['Used Python for 6 years.', '5 years of Python experience'],
    ['Education\nBachelor of Science', 'Bachelor degree'],
    ['Certifications\nAWS Certified Solutions Architect', 'AWS Certified Solutions Architect'],
  ])('recognizes supported evidence %s', (s, q) =>
    expect(Object.values(result(s, q))).toContain('supported'),
  );
  it('does not create requirements from benefits, unrelated catalog tags or an empty job', () => {
    expect(Object.keys(result('Used SQL.', 'SQL\nBenefits\nFree Excel courses'))).toEqual(['sql']);
    expect(mapEvidence('Used SQL.', '').evidence).toEqual([]);
  });
  it('preserves layout breaks across pages, same-line chunks and columns', async () => {
    const pdf = await PDFDocument.create();
    const p = pdf.addPage();
    p.drawText('Work Experience', { x: 40, y: 600, size: 12 });
    p.drawText('Education', { x: 340, y: 600, size: 12 });
    p.drawText('Created dashboards in SQL.', { x: 40, y: 561, size: 12 });
    pdf.addPage().drawText('Technical Skills', { x: 40, y: 540, size: 12 });
    const { text, pageCount } = await extractPdfText(await pdf.save());
    expect(pageCount).toBe(2);
    expect(text.split(/\n+/)).toEqual([
      'Work Experience',
      'Education',
      'Created dashboards in SQL.',
      'Technical Skills',
    ]);
  });
  it('still rejects empty PDF and supports DOCX', async () => {
    const p = await PDFDocument.create();
    p.addPage();
    await expect(extractPdfText(await p.save())).rejects.toThrow('resume_has_no_extractable_text');
    const s = 'Work Experience\nBuilt dashboards with SQL.\nEducation';
    expect(extractDocxText(buildDocx(s, 'classic'))).toBe(s);
  });
});
