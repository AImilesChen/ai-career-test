import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import ResumeTemplatesPage from './page';

describe('Resume Templates contextual conversion', () => {
  it('offers seven visibly distinct, ATS-safe layouts while keeping builder access honest', () => {
    const html = renderToStaticMarkup(<ResumeTemplatesPage />);

    expect(html).toContain('Preview for free, then build privately');
    expect(html.match(/data-access-state="free"/g)).toHaveLength(1);
    expect(html.match(/data-access-state="sign-in"/g)).toHaveLength(7);
    expect(html.match(/data-access-state="plan-included"/g)).toHaveLength(7);
    expect(html.match(/Included in Resume Direction Pack/g)).toHaveLength(7);
    expect(html.match(/data-template-id=/g)).toHaveLength(7);
    expect(html.match(/<span>ATS-friendly<\/span>/g)).toHaveLength(7);
    expect(html.match(/View full preview/g)).toHaveLength(7);
    expect(html).toContain('Jordan Lee');
    expect(html).toContain('Senior Product Manager');
    expect(html).toContain('EXPERIENCE');
    for (const template of ['Modern Professional', 'Classic Business', 'Minimal Elegant', 'Executive', 'Tech Compact', 'Career Switcher', 'Graduate']) {
      expect(html).toContain(`Use ${template}`);
    }
  });
});
