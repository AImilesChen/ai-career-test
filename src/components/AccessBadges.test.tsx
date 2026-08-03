import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { AccessBadges } from './AccessBadges';
import { SessionProvider } from './SessionProvider';
import type { Session } from '@/lib/api';

function renderBadges(session: Session, props: React.ComponentProps<typeof AccessBadges> = { signIn: true, plan: 'Resume Direction Pack' }) {
  return render(<SessionProvider initialSession={session}><AccessBadges {...props} /></SessionProvider>);
}

describe('access badges', () => {
  it('uses one concise access label for signed-out users', () => {
    renderBadges({ user: null, access: { resumeDirectionPack: 'required' } });
    expect(screen.getByText('Sign in · Resume Direction Pack')).toBeInTheDocument();
    expect(screen.queryByText('Sign in required')).not.toBeInTheDocument();
    expect(screen.queryByText('Included in Resume Direction Pack')).not.toBeInTheDocument();
  });

  it('removes sign-in copy and shows only the missing entitlement for signed-in users', () => {
    renderBadges({ user: { id: 'user-1', email: 'owner@example.com' }, access: { resumeDirectionPack: 'required' } });
    expect(screen.getByText('Resume Direction Pack required')).toBeInTheDocument();
    expect(screen.queryByText(/sign in/i)).not.toBeInTheDocument();
  });

  it('hides redundant gated-access copy when the signed-in user has active access', () => {
    const { container } = renderBadges({ user: { id: 'user-1', email: 'owner@example.com' }, access: { resumeDirectionPack: 'active' } });
    expect(container).toBeEmptyDOMElement();
  });

  it('shows the included activation step without repeating sign-in or pack copy', () => {
    renderBadges({ user: { id: 'user-1', email: 'owner@example.com' }, access: { resumeDirectionPack: 'activation_required' } });
    expect(screen.getByText('Activate included 90-day plan')).toBeInTheDocument();
    expect(screen.queryByText(/sign in/i)).not.toBeInTheDocument();
  });

  it('keeps free access visible without loading account state', () => {
    renderBadges({ user: null, access: { resumeDirectionPack: 'required' } }, { free: true });
    expect(screen.getByText('Free')).toBeInTheDocument();
  });
});
