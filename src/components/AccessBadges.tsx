type AccessBadgesProps = {
  free?: boolean;
  signIn?: boolean;
  plan?: 'Full Career Report' | 'Resume Direction Pack' | 'eligible plan';
  className?: string;
};

export function AccessBadges({ free = false, signIn = false, plan, className = '' }: AccessBadgesProps) {
  if (!free && !signIn && !plan) return null;

  return (
    <span className={`access-badges ${className}`.trim()}>
      {free && <span className="access-badge access-badge-free" data-access-state="free">Free</span>}
      {signIn && <span className="access-badge access-badge-sign-in" data-access-state="sign-in">Sign in required</span>}
      {plan && <span className="access-badge access-badge-plan" data-access-state="plan-included">Included in {plan}</span>}
    </span>
  );
}
