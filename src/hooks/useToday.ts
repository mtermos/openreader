'use client';

import { useEffect, useState } from 'react';
import { calendarDay } from '@/lib/shared/calendar-day';

/** The reader's calendar day. A page left open moves on at midnight, or when it is looked at again. */
export function useToday(): string {
  const [today, setToday] = useState(() => calendarDay(new Date()));
  useEffect(() => {
    let timer: number | undefined;
    const update = () => {
      window.clearTimeout(timer);
      const now = new Date();
      setToday(calendarDay(now));
      const midnight = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1).getTime();
      timer = window.setTimeout(update, midnight - now.getTime() + 500);
    };
    update();
    // Timers do not run while the computer sleeps.
    document.addEventListener('visibilitychange', update);
    window.addEventListener('focus', update);
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener('visibilitychange', update);
      window.removeEventListener('focus', update);
    };
  }, []);
  return today;
}
