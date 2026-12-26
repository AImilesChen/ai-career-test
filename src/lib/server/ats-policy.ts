// The text core only. No model provider or Node-only file parser in the Worker.
import { DEFAULT_POLICY, parseAtsPolicy, check } from '@veriworkly/ats-engine';
import terms from './ats-software.json';
const shortNames: Record<string, string> = {
  'microsoft power bi': 'power bi',
  'microsoft sql server': 'sql server',
  'amazon web services aws software': 'amazon web services',
  'microsoft visual studio': 'visual studio',
  'microsoft active directory': 'active directory',
  'microsoft power automate': 'power automate',
  'microsoft windows server': 'windows server',
  'microsoft power platform software': 'power platform',
  'microsoft azure software': 'azure',
  'sap software': 'sap',
  'intuit quickbooks': 'quickbooks',
  'autodesk autocad': 'autocad',
  'autodesk revit': 'revit',
  'structured query language sql': 'sql',
  'microsoft excel': 'excel',
  'microsoft powerpoint': 'powerpoint',
  'microsoft outlook': 'outlook',
  'google angular': 'angular',
  'ibm terraform': 'terraform',
  'salesforce software': 'salesforce',
  'hubspot software': 'hubspot',
  'microsoft sharepoint': 'sharepoint',
  'microsoft powershell': 'powershell',
};

export const software = [...new Set(terms.map((t) => shortNames[t] || t))];
let cached: typeof DEFAULT_POLICY | undefined;
function policy() {
  if (!cached) {
    const d = JSON.parse(JSON.stringify(DEFAULT_POLICY));
    d.keywordMatch.phrases = [...new Set([...DEFAULT_POLICY.keywordMatch.phrases, ...software])];
    d.keywordMatch.synonyms.aws = 'amazon web services';
    cached = parseAtsPolicy(d);
  }
  return cached;
}
// The overall job score can contradict individual hard constraints. Do not publish it.
export function readJob(resume: string, jobDescription: string) {
  const { matchedKeywords, missingKeywords, requirements } = check(resume, policy(), { jobDescription });
  return {
    candidates: new Set([
      ...matchedKeywords,
      ...missingKeywords,
      ...requirements.flatMap((r) => r.terms.map((t) => t.term)),
    ]),
    requirements,
  };
}
