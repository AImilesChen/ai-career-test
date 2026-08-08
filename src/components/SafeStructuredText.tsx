import { Fragment, type ReactNode } from 'react';

function safeInline(value: string): ReactNode[] {
  const withoutEmbeddedLinks = value
    .replace(/!\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1');
  const parts = withoutEmbeddedLinks.split(/(\*\*[^*\n]+\*\*|\*(?!\*)[^*\n]+\*)/g).filter(Boolean);
  return parts.map((part, index) => {
    const bold = /^\*\*([^*\n]+)\*\*$/.exec(part);
    if (bold) return <strong key={index}>{bold[1]}</strong>;
    const unsupportedEmphasis = /^\*([^*\n]+)\*$/.exec(part);
    return <Fragment key={index}>{unsupportedEmphasis ? unsupportedEmphasis[1] : part}</Fragment>;
  });
}

function isBlockStart(line: string) {
  const trimmed = line.trim();
  return !trimmed || /^#{1,3}\s+/.test(trimmed) || /^\*\*[^*\n]+\*\*$/.test(trimmed) || /^(?:[-*]\s+|\d+[.)]\s+)/.test(trimmed);
}

export function SafeStructuredText({ value, className, headingLevel = 3 }: { value: string; className?: string; headingLevel?: 3 | 4 }) {
  const lines = value.replace(/\r\n?/g, '\n').split('\n');
  const blocks: ReactNode[] = [];
  let index = 0;

  while (index < lines.length) {
    const line = lines[index].trim();
    if (!line) { index += 1; continue; }

    const markdownHeading = /^#{1,3}\s+(.+)$/.exec(line);
    const boldHeading = /^\*\*([^*\n]+)\*\*$/.exec(line);
    if (markdownHeading || boldHeading) {
      const headingText = safeInline((markdownHeading?.[1] || boldHeading?.[1] || '').trim());
      blocks.push(headingLevel === 4 ? <h4 key={`heading-${index}`}>{headingText}</h4> : <h3 key={`heading-${index}`}>{headingText}</h3>);
      index += 1;
      continue;
    }

    const unordered = /^[-*]\s+(.+)$/.exec(line);
    const ordered = /^\d+[.)]\s+(.+)$/.exec(line);
    if (unordered || ordered) {
      const orderedList = Boolean(ordered);
      const items: ReactNode[] = [];
      while (index < lines.length) {
        const candidate = lines[index].trim();
        const match = orderedList ? /^\d+[.)]\s+(.+)$/.exec(candidate) : /^[-*]\s+(.+)$/.exec(candidate);
        if (!match) break;
        items.push(<li key={`item-${index}`}>{safeInline(match[1])}</li>);
        index += 1;
      }
      blocks.push(orderedList ? <ol key={`list-${index}`}>{items}</ol> : <ul key={`list-${index}`}>{items}</ul>);
      continue;
    }

    const paragraph = [line];
    index += 1;
    while (index < lines.length && !isBlockStart(lines[index])) {
      paragraph.push(lines[index].trim());
      index += 1;
    }
    blocks.push(<p key={`paragraph-${index}`}>{safeInline(paragraph.join(' '))}</p>);
  }

  return <div className={className ? `safe-structured-text ${className}` : 'safe-structured-text'}>{blocks}</div>;
}
