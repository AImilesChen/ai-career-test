const terms: Record<string, string> = {
  'a/b testing': 'A/B testing',
  sql: 'SQL',
  'pivot tables': 'Pivot Tables',
  vlookup: 'VLOOKUP',
  aws: 'AWS',
  html: 'HTML',
  css: 'CSS',
  crm: 'CRM',
  'power bi': 'Power BI',
  'amazon web services': 'Amazon Web Services',
  'sql server': 'SQL Server',
  postgresql: 'PostgreSQL',
  javascript: 'JavaScript',
  'node.js': 'Node.js',
  typescript: 'TypeScript',
  'c++': 'C++',
  'c#': 'C#',
  sap: 'SAP',
  quickbooks: 'QuickBooks',
  autocad: 'AutoCAD',
  'microsoft word': 'Microsoft Word',
};

export function skillLabel(term: string) {
  return terms[term.toLowerCase()] || term.replace(/^[a-z]/, (c) => c.toUpperCase());
}
