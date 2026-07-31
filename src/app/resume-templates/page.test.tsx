import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import ResumeTemplatesPage from './page';

describe('Resume Templates contextual conversion', () => {
  it('keeps previews free while labeling builder access on every template choice', () => {
    const html = renderToStaticMarkup(<ResumeTemplatesPage />);

    expect(html).toContain('Preview for free, then build privately');
    expect(html.match(/data-access-state="free"/g)).toHaveLength(1);
    expect(html.match(/data-access-state="sign-in"/g)).toHaveLength(3);
    expect(html.match(/data-access-state="plan-included"/g)).toHaveLength(3);
    expect(html.match(/Included in Resume Direction Pack/g)).toHaveLength(3);
    for (const template of ['Modern', 'Classic', 'Minimal']) {
      expect(html).toContain(`Use ${template}`);
    }
  });
});
