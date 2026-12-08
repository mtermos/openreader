'use client';

import { useEffect, type RefObject } from 'react';
import { attachFalseFriends } from '@/lib/client/false-friends';

/** Show French false-friend warnings while the pointer is on a rendered book. */
export function useFalseFriends(active: boolean, rootRef: RefObject<HTMLElement | null>) {
  useEffect(() => {
    const root = rootRef.current;
    if (!active || !root) return;
    return attachFalseFriends(root);
  }, [active, rootRef]);
}
