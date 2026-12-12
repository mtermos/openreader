'use client';

import { useAuthRateLimit, formatCharCount } from '@/contexts/AuthRateLimitContext';

interface RateLimitBannerProps {
  className?: string;
}

export function RateLimitBanner({ className = '' }: RateLimitBannerProps) {
  const { status, isAtLimit, timeUntilReset } = useAuthRateLimit();

  if (!status || !isAtLimit) {
    return null;
  }

  return (
    <div className={`bg-accent-wash border border-accent-line rounded-lg px-3 py-2 ${className}`}>
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
        <div className="text-xs sm:text-sm">
          <span className="font-medium text-accent ">
            Daily TTS limit reached.
          </span>
          <span className="text-accent  ml-1.5">
            {`Used ${formatCharCount(status.currentCount)} / ${formatCharCount(status.limit ?? 0)} characters.`}
            {' Cached audio remains available; new generation resumes in '}{timeUntilReset}.
          </span>
        </div>
      </div>
    </div>
  );
}
