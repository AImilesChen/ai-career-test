export function mergePublicCatalogPaths(base: string[], careers: string[], interviewPrep: string[]): string[] {
  return [...new Set([...base, ...careers, ...interviewPrep])];
}
