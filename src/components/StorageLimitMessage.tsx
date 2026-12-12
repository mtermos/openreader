'use client';

import Link from 'next/link';
import { STORAGE_LIMIT_MESSAGES } from '@openreader/runtime-config/compute-limit-broker';

const STORAGE_LIMIT_TEXT = new Set<string>(Object.values(STORAGE_LIMIT_MESSAGES));

/** Shows an error as written, adding the way out when it is a storage cap. */
export function StorageLimitMessage({ message }: { message: string }) {
  if (!STORAGE_LIMIT_TEXT.has(message)) return <>{message}</>;
  return <>
    {message}{' '}
    <Link href="/app/settings?section=storage" className="underline">Free space in Storage</Link>
  </>;
}
