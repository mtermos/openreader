'use client';

import { useMemo, useState, type KeyboardEvent } from 'react';
import { cn, focusRing } from '@/components/ui';
import { useProgressText } from '@/hooks/useProgressText';
import { calendarDaysBetween } from '@/lib/shared/calendar-day';
import { listeningTime, progressCount, progressDate, progressText } from '@/lib/shared/progress-text';
import type { InterfaceLanguage } from '@/lib/shared/interface-language';
import type { CalendarDay } from '@/lib/shared/study-progress';

/** One hue, light to full, by minutes heard. */
const LEVELS = [
  'bg-[color-mix(in_srgb,var(--accent)_30%,var(--surface-solid))]',
  'bg-[color-mix(in_srgb,var(--accent)_52%,var(--surface-solid))]',
  'bg-[color-mix(in_srgb,var(--accent)_76%,var(--surface-solid))]',
  'bg-accent',
] as const;

function cellClass(day: CalendarDay): string {
  if (day.state === 'rest') return 'border border-dashed border-accent';
  if (day.state === 'none') return 'bg-surface-sunken ring-1 ring-inset ring-line-soft';
  const minutes = day.listenedSeconds / 60;
  return LEVELS[minutes < 10 ? 0 : minutes < 30 ? 1 : minutes < 60 ? 2 : 3];
}

/** What happened on one day, such as "25 min, 6 answers". */
export function dayDetail(language: InterfaceLanguage, day: CalendarDay): string {
  const parts = [
    day.listenedSeconds >= 60 ? listeningTime(language, day.listenedSeconds) : null,
    day.answers > 0 ? progressCount(language, 'answers', day.answers) : null,
  ].filter(Boolean);
  if (parts.length > 0) return parts.join(language === 'ar' ? '، ' : ', ');
  if (day.state === 'rest') return progressText(language, 'restDay');
  return progressText(language, day.state === 'counted' ? 'beforeMinutes' : 'nothingThatDay');
}

/**
 * Half a year of days, a column a week. One tab stop: arrow keys move through
 * the days, and the line below names the chosen one.
 */
export function StudyCalendar({ days }: { days: readonly CalendarDay[] }) {
  const { language, direction, text } = useProgressText();
  const [chosenDay, setChosenDay] = useState<string | null>(null);
  const last = days.length - 1;
  const chosenIndex = chosenDay && days[0] ? calendarDaysBetween(days[0].day, chosenDay) : last;
  const index = chosenIndex >= 0 && chosenIndex <= last ? chosenIndex : last;
  const chosen = days[index];

  const months = useMemo(() => {
    const labels: Array<{ column: number; label: string }> = [];
    for (let column = 0; column * 7 < days.length; column += 1) {
      const first = days.slice(column * 7, column * 7 + 7).find((day) => day.day.endsWith('-01'));
      // A label needs a few columns of its own before the edge.
      if (first && (column + 2) * 7 < days.length) labels.push({ column, label: progressDate(language, first.day, { month: 'short' }) });
    }
    return labels;
  }, [days, language]);

  if (!chosen) return null;
  const onKeyDown = (event: KeyboardEvent) => {
    const week = direction === 'rtl' ? -7 : 7;
    const step = { ArrowUp: -1, ArrowDown: 1, ArrowLeft: -week, ArrowRight: week, Home: -last, End: last }[event.key];
    if (step === undefined) return;
    event.preventDefault();
    const next = days[Math.min(last, Math.max(0, index + step))];
    if (next) setChosenDay(next.day);
  };
  const describe = `${progressDate(language, chosen.day, { weekday: 'long', day: 'numeric', month: 'long' })}${language === 'fr' ? ' :' : ':'} ${dayDetail(language, chosen)}`;

  return (
    <div>
      <div aria-hidden className="grid h-4 text-[10px] leading-4 text-faint" style={{ gridTemplateColumns: `repeat(${Math.ceil(days.length / 7)}, minmax(0, 1fr))` }}>
        {months.map((month) => (
          <span key={month.column} className="whitespace-nowrap" style={{ gridColumnStart: month.column + 1, gridRowStart: 1 }}>{month.label}</span>
        ))}
      </div>
      <div
        role="slider"
        tabIndex={0}
        aria-label={text('history')}
        aria-valuemin={0}
        aria-valuemax={last}
        aria-valuenow={index}
        aria-valuetext={describe}
        onKeyDown={onKeyDown}
        className={cn('mt-1 grid grid-flow-col grid-rows-7 gap-[2px] rounded-sm sm:gap-[3px]', focusRing)}
        style={{ gridAutoColumns: 'minmax(0, 1fr)' }}
      >
        {days.map((day, position) => (
          <span
            key={day.day}
            data-day={day.day}
            data-state={day.state}
            onPointerEnter={() => setChosenDay(day.day)}
            onPointerDown={() => setChosenDay(day.day)}
            className={cn('aspect-square rounded-xs', cellClass(day), position === index && 'outline-2 outline-foreground')}
          />
        ))}
      </div>
      <div className="mt-3 flex flex-wrap items-center justify-between gap-x-4 gap-y-2 text-xs text-soft">
        <p className="text-foreground first-letter:uppercase">{describe}</p>
        <p aria-hidden className="flex items-center gap-1">
          {text('less')}
          {LEVELS.map((level) => <span key={level} className={cn('h-2.5 w-2.5 rounded-xs', level)} />)}
          {text('more')}
          <span className="ms-2 h-2.5 w-2.5 rounded-xs border border-dashed border-accent" />
          {text('restDay')}
        </p>
      </div>
    </div>
  );
}
