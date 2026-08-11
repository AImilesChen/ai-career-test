import { faq } from '@/lib/content';
import { serializeStructuredData } from '@/lib/structured-data';

export type FAQItem = { q: string; a: string };

export function FAQ({ items = faq, title = 'What to know before you start' }: { items?: readonly FAQItem[]; title?: string }) {
  return <section id="faq" className="section"><div className="shell prose"><p className="eyebrow">Questions</p><h2>{title}</h2>{items.map((item) => <details className="panel" style={{ padding: 20, marginTop: 12 }} key={item.q}><summary style={{ cursor: 'pointer', fontWeight: 700, minHeight: 44, display: 'flex', alignItems: 'center' }}>{item.q}</summary><p className="muted" style={{ lineHeight: 1.7 }}>{item.a}</p></details>)}</div></section>;
}

export function FAQSchema({ items = faq }: { items?: readonly FAQItem[] }) {
  const data = { '@context': 'https://schema.org', '@type': 'FAQPage', mainEntity: items.map((item) => ({ '@type': 'Question', name: item.q, acceptedAnswer: { '@type': 'Answer', text: item.a } })) };
  return <script type="application/ld+json">{serializeStructuredData(data)}</script>;
}
