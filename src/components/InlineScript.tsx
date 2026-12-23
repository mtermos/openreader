'use client';

/**
 * Boot script for the initial document.
 *
 * The server response uses an executable type so the browser runs the script
 * while parsing HTML. A client render uses an inert type, which is how React 19
 * accepts the tag without the "script while rendering" console error.
 */
export function InlineScript({ html }: { html: string }) {
  return (
    <script
      type={typeof window === 'undefined' ? 'text/javascript' : 'text/plain'}
      suppressHydrationWarning
      dangerouslySetInnerHTML={{ __html: html }}
    />
  );
}
