'use client';

import { usePathname } from 'next/navigation';
import { ButtonLink } from '@/components/ui';
import { AuthCard } from '@/components/auth/AuthCard';
import { signInPathFor } from '@/lib/shared/sign-in-return';

/**
 * A link this session can't open. A missing item and another account's look
 * the same, so a visitor without a session signs in and the owner goes back to
 * the library.
 */
export function AccessRequiredCard({ subject, accountName }: { subject: 'audiobook' | 'document'; accountName: string | null }) {
  const pathname = usePathname();

  if (!accountName) {
    return <AuthCard title={subject === 'audiobook' ? 'Sign in to download this audiobook' : 'Sign in to open this document'}>
      <ButtonLink href={signInPathFor(pathname)} variant="primary" className="w-full">Sign in</ButtonLink>
    </AuthCard>;
  }
  return <AuthCard title={`Can’t open this ${subject}`} description={`It was deleted, or ${accountName} doesn’t have access.`}>
    <ButtonLink href="/app" variant="primary" className="w-full">Back to library</ButtonLink>
  </AuthCard>;
}
