// Communication and analytical ability need context, not an exact keyword match.
export function competency(row: { label: string; kind?: string }) {
  if (row.kind !== 'skill') return;
  switch (row.label.toLowerCase()) {
    case 'communication':
      return { name: 'Communication', prompt: 'Which finding did you share, with whom, and what did they do with it?' };
    case 'analytical':
      return {
        name: 'Analytical skills',
        prompt: 'What data did you analyze, and how did your findings inform a decision?',
      };
  }
}
