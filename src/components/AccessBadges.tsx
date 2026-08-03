'use client';

import { useSessionState } from './SessionProvider';

type AccessBadgesProps = {
  free?: boolean;
  signIn?: boolean;
  plan?: 'Full Career Report' | 'Resume Direction Pack' | 'eligible plan';
  className?: string;
};

export function AccessBadges({ free = false, signIn = false, plan, className = '' }: AccessBadgesProps) {
  const { session, status } = useSessionState();
  if (!free && !signIn && !plan) return null;

  const user = status === 'ready' ? session?.user : null;
  let gatedLabel: string | null = null;
  let gatedState = 'plan-required';
  if (status === 'ready' && (signIn || plan)) {
    if (!user) {
      gatedLabel = plan ? `Sign in · ${plan === 'eligible plan' ? 'Eligible plan' : plan}` : 'Sign in to continue';
      gatedState = 'sign-in';
    } else if (plan === 'Resume Direction Pack') {
      const access = session?.access?.resumeDirectionPack ?? 'required';
      gatedLabel = access === 'active' ? null : access === 'activation_required' ? 'Activate included 90-day plan' : 'Resume Direction Pack required';
      gatedState = access === 'activation_required' ? 'activation-required' : 'plan-required';
    } else if (plan) {
      gatedLabel = `${plan === 'eligible plan' ? 'Eligible plan' : plan} required`;
    }
  }

  if (!free && !gatedLabel) return null;

  return (
    <span className={`access-badges ${className}`.trim()}>
      {free && <span className="access-badge access-badge-free" data-access-state="free">Free</span>}
      {gatedLabel && <span className="access-badge access-badge-plan" data-access-state={gatedState}>{gatedLabel}</span>}
    </span>
  );
}
