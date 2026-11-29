'use client';

import { useEffect } from 'react';
import { useSession } from 'next-auth/react';
import { hasInternalTrafficCookie, internalTrafficCookie, isInternalRole } from '@/lib/internal-traffic';

/** Yonetici oturumunda dahili trafik cerezini yazar (kural: lib/internal-traffic.ts). Hicbir sey cizmez. */
export function InternalTrafficMark() {
  const { data } = useSession();
  const role = (data?.user as { role?: unknown } | undefined)?.role;
  useEffect(() => {
    if (!isInternalRole(role)) return;
    try {
      if (!hasInternalTrafficCookie(document.cookie)) document.cookie = internalTrafficCookie(location.protocol === 'https:');
    } catch {
      /* cerez erisimi kapaliysa isaret yazilmaz; olcum etkilenmez */
    }
  }, [role]);
  return null;
}
