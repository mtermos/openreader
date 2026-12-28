'use client';

import { useState, type ReactNode } from 'react';
import Link from 'next/link';
import { Listbox } from '@headlessui/react';
import { CheckIcon, ChevronUpDownIcon, FlameIcon, XIcon } from '@/components/icons/Icons';
import {
  Button, SharedListboxButton, SharedListboxOption, SharedListboxOptions, Toolbar, Tooltip, cn, focusRing, motionColors,
} from '@/components/ui';
import { useConfig } from '@/contexts/ConfigContext';
import { useStudyProgress } from '@/contexts/StudyProgressContext';
import { useProgressText } from '@/hooks/useProgressText';
import {
  goalProgressText, listeningTime, milestoneMark, milestoneTitle, progressCount, progressDate, progressNumber, scoreText, studyLanguageText,
} from '@/lib/shared/progress-text';
import {
  LISTENING_GOAL_MINUTES, listeningGoalProgress, type CalendarDay, type MilestoneTrack, type StudySummary,
} from '@/lib/shared/study-progress';
import { DailyReview } from './DailyReview';
import { ProgressRing } from './ProgressRing';
import { StudyCalendar, dayDetail } from './StudyCalendar';

function Card({ title, action, className, children }: { title: string; action?: ReactNode; className?: string; children: ReactNode }) {
  return (
    <section aria-label={title} className={cn('rounded-lg border border-line-soft bg-surface-solid p-4', className)}>
      <div className="mb-3 flex min-h-7 items-center justify-between gap-3">
        <h2 className="text-sm font-semibold text-foreground">{title}</h2>
        {action}
      </div>
      {children}
    </section>
  );
}

function GoalPicker() {
  const { listeningGoalMinutes, updateConfigKey } = useConfig();
  const { language, text } = useProgressText();
  const [failed, setFailed] = useState(false);
  const options = [...new Set<number>([...LISTENING_GOAL_MINUTES, listeningGoalMinutes])].sort((a, b) => a - b);
  const label = (minutes: number) => minutes === 0 ? text('goalOff') : progressCount(language, 'minutes', minutes);
  return (
    <div className="flex items-center gap-2">
      {failed ? <p role="alert" className="text-xs text-danger">{text('goalNotSaved')}</p> : null}
      <Listbox
        value={listeningGoalMinutes}
        onChange={(minutes) => {
          setFailed(false);
          void updateConfigKey('listeningGoalMinutes', minutes).catch(() => setFailed(true));
        }}
      >
        <SharedListboxButton tone="toolbar" aria-label={`${text('dailyGoal')}: ${label(listeningGoalMinutes)}`} className="gap-1 tabular-nums">
          {label(listeningGoalMinutes)}
          <ChevronUpDownIcon className="h-3 w-3 opacity-60" />
        </SharedListboxButton>
        <SharedListboxOptions anchor="bottom end" tone="compact">
          {options.map((minutes) => (
            <SharedListboxOption key={minutes} value={minutes} tone="compact">{label(minutes)}</SharedListboxOption>
          ))}
        </SharedListboxOptions>
      </Listbox>
    </div>
  );
}

function TodayCard({ summary, goalMinutes }: { summary: StudySummary; goalMinutes: number }) {
  const { language, text } = useProgressText();
  const goal = listeningGoalProgress(goalMinutes, summary.today.listenedSeconds);
  const answers = summary.today.answers;
  return (
    <Card title={text('dailyGoal')} action={<GoalPicker />}>
      <div className="flex items-center gap-4">
        {goal ? (
          <ProgressRing fraction={goal.fraction} size={88} stroke={8}>
            {goal.met
              ? <CheckIcon className="h-8 w-8 text-accent" />
              : <span className="text-lg font-semibold tabular-nums text-foreground">{`${Math.floor(goal.fraction * 100)}%`}</span>}
          </ProgressRing>
        ) : null}
        <div className="min-w-0">
          <p className="text-2xl font-semibold text-foreground">
            {goal && !goal.met
              ? goalProgressText(language, goal.heardMinutes, goal.goalMinutes)
              : listeningTime(language, summary.today.listenedSeconds)}
          </p>
          <p className={cn('mt-0.5 text-sm', goal?.met ? 'font-medium text-accent' : 'text-soft')}>
            {goal?.met ? text('goalMet') : text('listenedToday')}
          </p>
          {answers > 0 ? <p className="mt-1 text-xs text-soft">{progressCount(language, 'answers', answers)}</p> : null}
        </div>
      </div>
    </Card>
  );
}

function WeekStrip({ days }: { days: readonly CalendarDay[] }) {
  const { language, text } = useProgressText();
  return (
    <ol className="mt-4 grid grid-cols-7 gap-1">
      {days.map((day, index) => {
        const isToday = index === days.length - 1;
        const status = day.state === 'counted' ? text('counted') : day.state === 'rest' ? text('restDay') : isToday ? text('notCounted') : text('nothingThatDay');
        return (
          <li key={day.day} className="flex flex-col items-center gap-1" title={dayDetail(language, day)}>
            <span className="sr-only">{`${progressDate(language, day.day, { weekday: 'long' })}: ${status}`}</span>
            <span aria-hidden className={cn('text-[11px]', isToday ? 'font-semibold text-foreground' : 'text-soft')}>
              {progressDate(language, day.day, { weekday: language === 'ar' ? 'narrow' : 'short' }).replace('.', '')}
            </span>
            <span
              aria-hidden
              className={cn(
                'grid h-7 w-7 place-items-center rounded-full',
                day.state === 'counted' && 'bg-accent text-background',
                day.state === 'rest' && 'border border-dashed border-accent text-accent',
                day.state === 'none' && (isToday ? 'border-2 border-line-strong' : 'bg-surface-sunken'),
              )}
            >
              {day.state === 'counted' ? <CheckIcon className="h-4 w-4" /> : day.state === 'rest' ? <span className="h-0.5 w-2.5 rounded-full bg-accent" /> : null}
            </span>
          </li>
        );
      })}
    </ol>
  );
}

function StreakCard({ summary }: { summary: StudySummary }) {
  const { language, text } = useProgressText();
  const { streak } = summary;
  const message = streak.todayCounts ? 'streakSafe' : streak.current > 0 ? 'streakWaiting' : 'streakNone';
  return (
    <Card
      title={text('streak')}
      action={streak.best > 0 ? <span className="text-xs text-soft">{progressCount(language, 'best', streak.best)}</span> : null}
    >
      <div className="flex items-center gap-3">
        <FlameIcon className={cn('h-9 w-9 shrink-0', streak.todayCounts ? 'text-accent' : 'text-faint')} fill={streak.todayCounts ? 'currentColor' : 'none'} />
        <p className="flex items-baseline gap-1.5">
          <span className="text-3xl font-semibold leading-none text-foreground">{progressNumber(language, streak.current)}</span>
          <span className="text-sm text-soft">{progressCount(language, 'dayUnit', streak.current)}</span>
        </p>
      </div>
      <p className="mt-2 text-sm text-soft">{text(message)}</p>
      <WeekStrip days={summary.calendar.slice(-7)} />
      <p className="mt-3 border-t border-line-soft pt-3 text-xs leading-5 text-soft">
        {streak.restDays > 0 ? (
          <span className="font-medium text-foreground">{`${progressCount(language, 'restDaysReady', streak.restDays)}. `}</span>
        ) : null}
        {text('restDaysHint')}
        {streak.nextRestDayIn !== null ? ` ${progressCount(language, 'nextRestDay', streak.nextRestDayIn)}.` : ''}
      </p>
    </Card>
  );
}

function Totals({ totals }: { totals: StudySummary['totals'] }) {
  const { language, text } = useProgressText();
  const entries = [
    { label: text('daysStudied'), value: progressNumber(language, totals.days) },
    { label: text('timeListened'), value: listeningTime(language, totals.listenedSeconds) },
    { label: text('rightAnswers'), value: totals.answers > 0 ? scoreText(language, totals.correctAnswers, totals.answers) : progressNumber(language, 0) },
  ];
  return (
    <dl className="flex flex-1 flex-wrap gap-x-6 gap-y-3 border-line-soft max-md:border-t max-md:pt-3 md:flex-col md:justify-center md:gap-4 md:border-s md:ps-6">
      {entries.map((entry) => (
        <div key={entry.label} className="flex flex-col-reverse">
          <dt className="text-xs text-soft">{entry.label}</dt>
          <dd className="text-lg font-semibold text-foreground">{entry.value}</dd>
        </div>
      ))}
    </dl>
  );
}

function LanguagesCard({ summary }: { summary: StudySummary }) {
  const { language, text } = useProgressText();
  const longest = Math.max(1, ...summary.languages.map((entry) => entry.listenedSeconds));
  return (
    <Card title={text('byLanguage')}>
      {summary.languages.length === 0 ? <p className="text-sm text-soft">{text('noLanguages')}</p> : (
        <ul className="space-y-3">
          {summary.languages.map((entry) => (
            <li key={entry.language}>
              <div className="flex items-baseline justify-between gap-3 text-sm">
                <span className="text-foreground">{studyLanguageText(language, entry.language)}</span>
                <span className="text-xs text-soft">
                  {[
                    entry.listenedSeconds >= 60 || entry.answers === 0 ? listeningTime(language, entry.listenedSeconds) : null,
                    entry.answers > 0 ? progressCount(language, 'answers', entry.answers) : null,
                  ].filter(Boolean).join(' · ')}
                </span>
              </div>
              <div aria-hidden className="mt-1.5 h-2 overflow-hidden rounded-full bg-[color-mix(in_srgb,var(--foreground)_9%,var(--surface-solid))]">
                <div className="h-full rounded-full bg-accent" style={{ width: `${(entry.listenedSeconds / longest) * 100}%` }} />
              </div>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}

function MilestoneRow({ milestone }: { milestone: MilestoneTrack }) {
  const { language, text } = useProgressText();
  const latest = milestone.reached[milestone.reached.length - 1];
  const value = progressNumber(language, milestone.value, milestone.kind === 'listening' && milestone.value < 10 ? 1 : 0);
  return (
    <li>
      <div className="flex items-baseline justify-between gap-3 text-sm">
        <span className="text-foreground">{milestoneTitle(language, milestone.kind)}</span>
        <span className="text-xs tabular-nums text-soft">
          {milestone.next === null ? text('allReached') : `${value} / ${milestoneMark(language, milestone.kind, milestone.next)}`}
        </span>
      </div>
      <div aria-hidden className="mt-1.5 h-2 overflow-hidden rounded-full bg-[color-mix(in_srgb,var(--foreground)_9%,var(--surface-solid))]">
        <div className="h-full rounded-full bg-accent" style={{ width: `${milestone.next === null ? 100 : Math.min(100, (milestone.value / milestone.next) * 100)}%` }} />
      </div>
      {latest ? (
        <p className="mt-1.5 flex items-center gap-1 text-xs text-soft">
          <CheckIcon className="h-3.5 w-3.5 text-accent" />
          {`${milestoneMark(language, milestone.kind, latest.mark)} · ${progressDate(language, latest.day, { day: 'numeric', month: 'short', year: 'numeric' })}`}
        </p>
      ) : null}
    </li>
  );
}

export function ProgressPage() {
  const { failed, goalMinutes, retry, summary } = useStudyProgress();
  const { language, direction, text } = useProgressText();
  return (
    <div lang={language} dir={direction} className="flex h-full min-h-0 w-full flex-col overflow-hidden bg-surface-sunken">
      <Toolbar className="shrink-0">
        <div className="flex min-w-0 items-center gap-2">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/icon.svg" alt="" className="h-5 w-5 shrink-0" aria-hidden="true" />
          <h1 className="truncate text-sm font-bold tracking-tight text-foreground">{text('progress')}</h1>
        </div>
        <div className="min-w-0 flex-1" />
        <Tooltip label={text('closeProgress')}>
          <Link
            href="/app"
            aria-label={text('closeProgress')}
            className={cn('inline-flex h-7 w-7 items-center justify-center rounded-md text-soft hover:bg-accent-wash hover:text-accent', focusRing, motionColors)}
          >
            <XIcon className="h-4 w-4" />
          </Link>
        </Tooltip>
      </Toolbar>
      <div id="main-content" tabIndex={-1} className="min-h-0 flex-1 overflow-y-auto focus:outline-hidden">
        <div className="mx-auto w-full max-w-4xl space-y-4 p-3 pb-[max(1.5rem,env(safe-area-inset-bottom))] sm:p-5 lg:p-8">
          {summary ? (
            <>
              <div className="grid items-start gap-4 md:grid-cols-2">
                <div className="space-y-4">
                  <TodayCard summary={summary} goalMinutes={goalMinutes} />
                  <DailyReview />
                </div>
                <StreakCard summary={summary} />
              </div>
              <Card title={text('history')}>
                <p className="-mt-2 mb-3 text-xs text-soft">{text('historyHint')}</p>
                <div className="flex flex-col gap-4 md:flex-row md:gap-8">
                  <div className="min-w-0 md:w-[36rem]"><StudyCalendar days={summary.calendar} /></div>
                  <Totals totals={summary.totals} />
                </div>
              </Card>
              <div className="grid items-start gap-4 md:grid-cols-2">
                <LanguagesCard summary={summary} />
                <Card title={text('milestones')}>
                  <ul className="space-y-4">
                    {summary.milestones.map((milestone) => <MilestoneRow key={milestone.kind} milestone={milestone} />)}
                  </ul>
                </Card>
              </div>
            </>
          ) : failed ? (
            <div role="alert" className="flex flex-col items-center gap-3 py-16 text-sm text-soft">
              <p>{text('loadFailed')}</p>
              <Button onClick={retry}>{text('retry')}</Button>
            </div>
          ) : (
            <div aria-busy="true" className="grid gap-4 md:grid-cols-2">
              {[0, 1, 2, 3].map((item) => <div key={item} className="h-44 animate-pulse rounded-lg bg-surface motion-reduce:animate-none" />)}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
