interface PremiumSource {
  untilPremium: Date | null;
  company?: { status: string; packageExpiresAt: Date | null } | null;
}

export function isPremiumActive(u: PremiumSource, now = new Date()): boolean {
  if (u.untilPremium && u.untilPremium > now) return true;
  const c = u.company;
  return (
    !!c &&
    c.status === 'APPROVED' &&
    !!c.packageExpiresAt &&
    c.packageExpiresAt > now
  );
}