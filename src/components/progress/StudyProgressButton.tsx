'use client';

import Link from 'next/link';
import { FlameIcon } from '@/components/icons/Icons';
import { Tooltip, cn, toolbarButtonStyles } from '@/components/ui';
import { useStudyProgress } from '@/contexts/StudyProgressContext';
import { useProgressText } from '@/hooks/useProgressText';
import { goalProgressText, progressCount } from '@/lib/shared/progress-text';
import { listeningGoalProgress } from '@/lib/shared/study-progress';
import { ProgressRing } from './ProgressRing';

/** Today's goal and the streak in the library toolbar. Opens the progress page. */
export function StudyProgressButton() {
  const { goalMinutes, summary } = useStudyProgress();
  const { language, text } = useProgressText();
  const goal = summary ? listeningGoalProgress(goalMinutes, summary.today.listenedSeconds) : null;
  const streak = summary?.streak;
  const goalText = goal ? goalProgressText(language, goal.heardMinutes, goal.goalMinutes) : null;
  const label = [
    text('progress'),
    goalText,
    streak && streak.current > 0 ? progressCount(language, 'dayStreak', streak.current) : null,
  ].filter(Boolean).join(language === 'ar' ? '، ' : ', ');

  return (
    <Tooltip label={text('openProgress')}>
      <Link href="/app/progress" aria-label={label} className={cn(toolbarButtonStyles(), 'shrink-0 gap-2 tabular-nums')}>
        {goal ? (
          <span className="inline-flex items-center gap-1.5">
            <ProgressRing fraction={goal.fraction} size={16} stroke={2.5} />
            <span className={cn('hidden lg:inline', goal.met && 'text-accent')}>{goalText}</span>
          </span>
        ) : null}
        <span className={cn('inline-flex items-center gap-1', streak?.todayCounts ? 'text-accent' : 'text-soft')}>
          <FlameIcon className="h-4 w-4" fill={streak?.todayCounts ? 'currentColor' : 'none'} />
          {streak?.current ?? 0}
        </span>
      </Link>
    </Tooltip>
  );
}
