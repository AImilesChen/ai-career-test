export interface ResourceOwner {
  sessionId: string | null;
  userId: string | null;
}

export interface SessionIdentity {
  id: string;
  userId: string | null;
}

export function resourceOwnedBySession(resource: ResourceOwner, session: SessionIdentity): boolean {
  if (session.userId && resource.userId) return session.userId === resource.userId;
  return session.id === resource.sessionId;
}
