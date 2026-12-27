// Compare only parsed text. Preserve punctuation, numbers, technical names and case.
function lines(s: string) {
  return s
    .split(/\r\n?|\n/)
    .map((x) => x.trim().replace(/[ \t\u00a0]+/g, ' '))
    .filter(Boolean);
}
export function canonicalResume(s: string) {
  return lines(s).join('\n');
}
export function sameResume(a: string, b: string) {
  const text = canonicalResume(a);
  return !!text && text === canonicalResume(b);
}
export function revisionDelta(before: string, after: string) {
  const old = lines(before),
    next = lines(after);
  // Pair exact occurrences first. Keep just the line references, never persist the text.
  const unmatched = new Map<string, number[]>();
  for (let i = old.length - 1; i >= 0; i--) {
    const positions = unmatched.get(old[i]) || [];
    positions.push(i + 1);
    unmatched.set(old[i], positions);
  }
  const inserted: number[] = [];
  let reordered = false,
    last = 0;
  for (const [i, line] of next.entries()) {
    const previous = unmatched.get(line)?.pop();
    if (previous === undefined) inserted.push(i + 1);
    else {
      if (previous < last) reordered = true;
      last = previous;
    }
  }
  const missing = [...unmatched.values()].flat().sort((a, b) => a - b);
  return {
    added: inserted.length,
    removed: missing.length,
    reordered,
    newLines: inserted.slice(0, 100),
    oldLines: missing.slice(0, 100),
  };
}
