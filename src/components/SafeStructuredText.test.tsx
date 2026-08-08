import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { SafeStructuredText } from './SafeStructuredText';

describe('SafeStructuredText', () => {
  it('renders a restricted professional structure without exposing Markdown markers', () => {
    const { container } = render(<SafeStructuredText value={`**Recommendation:**\nFocus on one **adjacent role** and show the *outcome*.\n\n**3 Practical Next Steps:**\n1. Compare daily tasks\n2. Build one proof project\n3. Review the evidence\n\n- Keep claims truthful\n- Check each result`} />);

    expect(screen.getByRole('heading', { name: 'Recommendation:' })).toBeInTheDocument();
    expect(screen.getByText('adjacent role', { selector: 'strong' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: '3 Practical Next Steps:' })).toBeInTheDocument();
    expect(container.querySelectorAll('ol > li')).toHaveLength(3);
    expect(container.querySelectorAll('ul > li')).toHaveLength(2);
    expect(container).not.toHaveTextContent('**');
    expect(container).not.toHaveTextContent('*outcome*');
    expect(screen.getByText(/show the outcome/)).toBeInTheDocument();
  });

  it('never creates HTML, links, images, or executable nodes from generated text', () => {
    const { container } = render(<SafeStructuredText value={'<script>alert(1)</script> [external site](https://example.com) ![tracking](https://example.com/pixel.png)'} />);

    expect(container.querySelector('script')).not.toBeInTheDocument();
    expect(container.querySelector('a')).not.toBeInTheDocument();
    expect(container.querySelector('img')).not.toBeInTheDocument();
    expect(screen.getByText(/<script>alert\(1\)<\/script>/)).toBeInTheDocument();
    expect(screen.getByText(/external site tracking/)).toBeInTheDocument();
  });
});
