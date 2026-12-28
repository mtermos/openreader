import { NextRequest, NextResponse } from 'next/server';
import { errorResponse } from '@/lib/server/errors/next-response';
import { errorToLog, serverLogger } from '@/lib/server/logger';
import { resolveUserStateScope } from '@/lib/server/user/resolve-state-scope';
import { addStudyEntries, parseStudyEntries, parseStudyToday, readStudySummary } from '@/lib/server/user/study-days';

export const dynamic = 'force-dynamic';

const INVALID_DAY = 'Send today’s date as YYYY-MM-DD.';

/** The owner's study history, summed up as of `?today=YYYY-MM-DD` where they are. */
export async function GET(req: NextRequest) {
  try {
    const scope = await resolveUserStateScope(req);
    if (scope instanceof Response) return scope;
    const today = parseStudyToday(req.nextUrl.searchParams.get('today'));
    if (!today) return NextResponse.json({ error: INVALID_DAY }, { status: 400 });
    return NextResponse.json({ summary: await readStudySummary(scope.ownerUserId, today) });
  } catch (error) {
    serverLogger.error({ event: 'user.study.load.failed', error: errorToLog(error) }, 'Failed to load study progress');
    return errorResponse(error, {
      apiErrorMessage: 'Failed to load study progress',
      normalize: { code: 'USER_STUDY_LOAD_FAILED', errorClass: 'db' },
    });
  }
}

/** Adds listening time and answers, and says what they reached. */
export async function POST(req: NextRequest) {
  try {
    const scope = await resolveUserStateScope(req);
    if (scope instanceof Response) return scope;
    const body = (await req.json().catch(() => null)) as { today?: unknown; entries?: unknown } | null;
    const today = parseStudyToday(body?.today);
    if (!today) return NextResponse.json({ error: INVALID_DAY }, { status: 400 });
    const entries = parseStudyEntries(body?.entries, today);
    if (!entries) return NextResponse.json({ error: 'Send the study time or answers to add.' }, { status: 400 });
    return NextResponse.json(await addStudyEntries(scope.ownerUserId, today, entries));
  } catch (error) {
    serverLogger.error({ event: 'user.study.add.failed', error: errorToLog(error) }, 'Failed to save study progress');
    return errorResponse(error, {
      apiErrorMessage: 'Failed to save study progress',
      normalize: { code: 'USER_STUDY_ADD_FAILED', errorClass: 'db' },
    });
  }
}
