'use client';

import {
  Fragment,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ComponentType,
  type MouseEvent,
  type ReactNode,
} from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import toast from 'react-hot-toast';
import { DocumentHeaderMenu } from '@/components/documents/DocumentHeaderMenu';
import { LanguageSwitch } from '@/components/reader/LanguageSwitch';
import { useLatestRef } from '@/hooks/useLatestRef';
import { useConfig } from '@/contexts/ConfigContext';
import { useFeatureFlag } from '@/contexts/RuntimeConfigContext';
import { useTTS, useTTSPlaybackProgress } from '@/contexts/TTSContext';
import { useReaderBootstrap } from '@/hooks/useReaderBootstrap';
import { useReaderPresence } from '@/hooks/useReaderPresence';
import { useReaderSurfaceAdoption } from '@/hooks/useReaderSurfaceAdoption';
import { readerSurfaceKey } from '@/lib/client/reader-readiness/surface-key';
import { playbackPlanIdentity } from '@/lib/shared/playback-plan';
import { sharesWithApps } from '@/lib/shared/reader-sharing';
import { cachedListeningRemainingMs } from '@/lib/shared/listening-time';
import { chapterStartPosition, paragraphStartPosition } from '@/lib/shared/language-editions';
import { linkedSegment, readerLinkFromParams, readingPositionAt } from '@/lib/shared/reading-position';
import type {
  ReaderBootstrapRestart,
  ReaderPayload,
} from '@/types/reader-bootstrap';
import type { ReaderDocument } from '@/types/documents';
import type { ReaderType } from '@/types/user-state';
import { HearLinkedSentence } from './HearLinkedSentence';
import { ReaderHeader } from './ReaderHeader';
import { ReaderSharingControl } from './ReaderSharingControl';
import { ReaderAppearanceProvider } from '@/contexts/ReaderAppearanceContext';
import { SplitReadingProvider } from '@/contexts/SplitReadingContext';
import { ReaderError, ReaderLoader, ReaderReplanStatus } from './ReaderLoader';
import { AccessRequiredCard } from '@/components/auth/AccessRequiredCard';
import { useAuthSession } from '@/hooks/useAuthSession';
import { useStudyProgress } from '@/contexts/StudyProgressContext';
import { startListeningClock } from '@/lib/client/study/listening-clock';
import { studyLanguage } from '@/lib/shared/study-progress';

/** How often listening time is saved while playing. It is also saved when playback stops. */
const LISTENING_FLUSH_MS = 30_000;

export type ReaderRendererProps<T extends ReaderType> = {
  payload: Extract<ReaderPayload, { readerType: T }>;
  document: Extract<ReaderDocument, { type: T }>;
  rendererReady: boolean;
  restartBootstrap: (command: ReaderBootstrapRestart) => void;
  headerActions: HTMLElement | null;
  onReady: () => void;
  onError: (error: Error) => void;
};

/** Counts the time audio was really playing, not preparing or buffering. */
function RecordListening() {
  const { isPlaying, playbackPhase, resolvedLanguage } = useTTS();
  const { recorder } = useStudyProgress();
  const language = studyLanguage(resolvedLanguage);
  const listening = isPlaying && playbackPhase === 'playing';
  useEffect(() => {
    if (!listening) return undefined;
    const stop = startListeningClock((seconds) => recorder.listened(language, seconds));
    const timer = window.setInterval(() => { void recorder.flush(); }, LISTENING_FLUSH_MS);
    return () => {
      window.clearInterval(timer);
      stop();
      void recorder.flush();
    };
  }, [language, listening, recorder]);
  return null;
}

function SaveReadingProgress({
  documentId,
  rendererReady,
  scheduleProgress,
}: {
  documentId: string | undefined;
  rendererReady: boolean;
  scheduleProgress: ReturnType<typeof useReaderBootstrap>['scheduleProgress'];
}) {
  const { currentSentenceOrdinal, playbackSegments } = useTTS();
  const { playbackSeekLayout, playbackTimeSec } = useTTSPlaybackProgress();
  const playbackTimeSecRef = useLatestRef(playbackTimeSec);
  useEffect(() => {
    if (!documentId || !rendererReady || currentSentenceOrdinal === null) return;
    const position = readingPositionAt(playbackSegments, currentSentenceOrdinal);
    if (!position) return;
    // A cursor window is shorter than the plan. Only a grid with one slot per
    // sentence knows the cached audio outside that window.
    const coversDocument = playbackSeekLayout !== null
      && playbackSegments.length > 0
      && playbackSeekLayout.segments.length === playbackSegments.length;
    const cachedRemainingMs = coversDocument
      ? cachedListeningRemainingMs(playbackSeekLayout.segments, playbackTimeSecRef.current * 1000)
      : undefined;
    scheduleProgress({
      documentId,
      ...position,
      ...(cachedRemainingMs !== undefined ? { cachedRemainingMs } : {}),
    });
  }, [currentSentenceOrdinal, documentId, playbackSegments, playbackSeekLayout, playbackTimeSecRef, rendererReady, scheduleProgress]);
  return null;
}

export function ReaderShell<T extends ReaderType>({
  documentId,
  readerType,
  renderer: Renderer,
}: {
  documentId: string | undefined;
  readerType: T;
  renderer: ComponentType<ReaderRendererProps<T>>;
}) {
  const bootstrap = useReaderBootstrap(documentId);
  const { data: session } = useAuthSession();
  const { result } = bootstrap;
  const {
    initializeReaderSession,
    adoptReplannedPlaybackPlan,
    playbackPlanKey,
    playbackPlanPayload,
    stop,
  } = useTTS();
  const router = useRouter();
  // A link such as a search match opens at one sentence (`?at=<segmentKey>`),
  // the first sentence on a PDF page (`?page=<n>`), another edition's chapter
  // (`?chapter=<n>`), or a translated copy's paragraph (`?paragraph=<n>`), both
  // counted from 1. `?hear=1` starts narration at the linked sentence.
  // It holds through retries until a renderer is ready, then belongs to that
  // attempt alone and leaves the address, so a reparse or reload resumes from
  // the saved position the cursor has written since.
  const searchParams = useSearchParams();
  const [link, setLink] = useState(() => ({ target: readerLinkFromParams(searchParams), attemptKey: null as string | null }));
  const [hearLink] = useState(() => searchParams.get('hear') === '1');
  const canExportAudiobook = useFeatureFlag('enableAudiobookExport');
  const {
    disableProgressPersistence,
    enableProgressPersistence,
    restart: restartBootstrapQuery,
    scheduleProgress,
  } = bootstrap;
  const surfaceKey = result.status === 'ready'
    ? readerSurfaceKey(result.payload)
    : documentId ?? '';
  const [readyAttemptKey, setReadyAttemptKey] = useState<string | null>(null);
  const [rendererFailure, setRendererFailure] = useState<{
    attemptKey: string;
    error: Error;
  } | null>(null);
  const [rendererAttempt, setRendererAttempt] = useState(0);
  const [headerActions, setHeaderActions] = useState<HTMLDivElement | null>(null);
  const [splitControls, setSplitControls] = useState<HTMLDivElement | null>(null);
  const advanceRendererAttempt = useCallback(() => {
    setRendererAttempt((current) => current + 1);
  }, []);
  const restartBootstrap = useCallback((command: ReaderBootstrapRestart) => {
    disableProgressPersistence();
    setReadyAttemptKey(null);
    setRendererFailure(null);
    restartBootstrapQuery(command);
    advanceRendererAttempt();
  }, [advanceRendererAttempt, disableProgressPersistence, restartBootstrapQuery]);
  const attemptKey = `${surfaceKey}:${rendererAttempt}`;
  const rendererReady = readyAttemptKey === attemptKey;
  const linkTarget = link.attemptKey === null || link.attemptKey === attemptKey ? link.target : null;
  const readyPayload = result.status === 'ready' && result.payload.readerType === readerType
    ? result.payload as Extract<ReaderPayload, { readerType: T }>
    : null;
  const linkedPosition = useMemo(() => {
    if (!readyPayload || !linkTarget) return null;
    const fromSentence = linkedSegment(readyPayload.plan.segments, linkTarget);
    const fromChapter = linkTarget.chapter == null ? null : chapterStartPosition(
      readyPayload.plan.segments,
      readyPayload.plan.outline ?? [],
      readyPayload.document.name,
      linkTarget.chapter,
    );
    const fromParagraph = linkTarget.paragraph == null ? null
      : paragraphStartPosition(readyPayload.plan.segments, linkTarget.paragraph);
    return fromSentence ?? fromChapter ?? fromParagraph;
  }, [linkTarget, readyPayload]);
  const payload = useMemo(() => (readyPayload && linkedPosition
    ? { ...readyPayload, initialPosition: linkedPosition }
    : readyPayload), [linkedPosition, readyPayload]);
  const hearSegmentKey = hearLink ? linkedPosition?.segmentKey ?? null : null;
  const sourceDocument = bootstrap.documentSource.status === 'ready'
    && bootstrap.documentSource.document.type === readerType
    ? bootstrap.documentSource.document as Extract<ReaderDocument, { type: T }>
    : null;
  const adoption = useReaderSurfaceAdoption({
    attemptKey,
    enabled: Boolean(payload && sourceDocument),
    adopt: () => {
      if (!payload) return;
      initializeReaderSession({
        readerType,
        documentLanguage: payload.document.language ?? null,
        settings: payload.settings,
        plan: payload.plan,
        playback: payload.playback,
        initialPosition: payload.initialPosition,
        onSettingsSaved: bootstrap.acknowledgeSettings,
      });
    },
  });
  // Each later ready result for the same surface (a re-plan) swaps its plan into
  // the mounted reader. The initial adoption above owns the first result.
  const adoptedReadyVersionRef = useRef<{ attemptKey: string; version: number } | null>(null);
  const adoptedSurface = Boolean(payload) && adoption.adoptedAttemptKey === attemptKey;
  const readyVersion = bootstrap.readyVersion;
  const replanning = bootstrap.replanning;
  const replannedPlan = payload?.plan;
  const replannedSettings = payload?.settings;
  const replannedPlayback = payload?.playback;
  const replannedDocumentLanguage = payload?.document.language ?? null;
  useEffect(() => {
    if (!adoptedSurface || replanning || !replannedPlan || !replannedSettings || !replannedPlayback) return;
    const adopted = adoptedReadyVersionRef.current;
    if (adopted?.attemptKey !== attemptKey) {
      adoptedReadyVersionRef.current = { attemptKey, version: readyVersion };
      return;
    }
    if (adopted.version === readyVersion) return;
    adoptedReadyVersionRef.current = { attemptKey, version: readyVersion };
    if (playbackPlanKey === playbackPlanIdentity(replannedPlan)
      && JSON.stringify(playbackPlanPayload) === JSON.stringify(replannedPlayback.request)) return;
    adoptReplannedPlaybackPlan({ settings: replannedSettings, plan: replannedPlan, playback: replannedPlayback, documentLanguage: replannedDocumentLanguage });
  }, [
    adoptReplannedPlaybackPlan,
    adoptedSurface,
    attemptKey,
    playbackPlanKey,
    playbackPlanPayload,
    readyVersion,
    replannedPlan,
    replannedSettings,
    replannedDocumentLanguage,
    replannedPlayback,
    replanning,
  ]);
  const initializationError = adoption.failure?.attemptKey === attemptKey
    ? adoption.failure.error
    : null;
  const rendererError = rendererFailure?.attemptKey === attemptKey
    ? rendererFailure.error
    : initializationError;

  useEffect(() => {
    disableProgressPersistence();
  }, [attemptKey, disableProgressPersistence]);

  // Reading progress is the committed playback cursor, for every reader type.
  // Persistence is enabled only once the renderer has placed the saved
  // position, so startup never overwrites it.
  const { readerSharing } = useConfig();
  const shareWithApps = sharesWithApps(payload?.settings.shareWithApps, readerSharing);
  const presence = useReaderPresence({ documentId, readerType, active: rendererReady, shared: shareWithApps });
  const setShareWithApps = (share: boolean) => {
    void bootstrap.updateReaderSettings({ shareWithApps: share })
      // Publishing resumes only once the server allows it.
      .then(() => { if (share) presence.clearWithheld(); })
      .catch(() => toast.error(share ? 'Could not share this document' : 'Could not stop sharing this document'));
  };

  const handleReady = useCallback(() => {
    setReadyAttemptKey(attemptKey);
    setLink(current => (current.target && current.attemptKey === null ? { target: current.target, attemptKey } : current));
    const url = new URL(window.location.href);
    const linkParams = ['at', 'page', 'chapter', 'paragraph', 'hear'];
    if (linkParams.some((name) => url.searchParams.has(name))) {
      for (const name of linkParams) url.searchParams.delete(name);
      window.history.replaceState(window.history.state, '', url);
    }
    setRendererFailure(null);
    enableProgressPersistence();
  }, [attemptKey, enableProgressPersistence]);

  const handleError = useCallback((error: Error) => {
    // The shell owns initial reveal only. Renderer mechanics after the first
    // usable surface must not restart bootstrap or hide an established reader.
    if (readyAttemptKey === attemptKey) return;
    disableProgressPersistence();
    setRendererFailure({ attemptKey, error });
  }, [attemptKey, disableProgressPersistence, readyAttemptKey]);

  const retryRenderer = useCallback(() => {
    disableProgressPersistence();
    setReadyAttemptKey(null);
    setRendererFailure(null);
    advanceRendererAttempt();
  }, [advanceRendererAttempt, disableProgressPersistence]);

  const navigatingBackRef = useRef(false);
  const backToDocuments = useCallback((event: MouseEvent) => {
    event.preventDefault();
    if (navigatingBackRef.current) return;
    navigatingBackRef.current = true;
    disableProgressPersistence();
    stop();
    router.push('/app');
  }, [disableProgressPersistence, router, stop]);

  // One header survives every startup/renderer transition. Replacing the
  // loading header during a pointer press can discard its eventual click.
  const canMountRenderer = payload && sourceDocument
    && adoption.adoptedAttemptKey === attemptKey && !initializationError;
  let status: ReactNode = null;
  if (result.status === 'pending') {
    status = <ReaderLoader progress={result.progress} />;
  } else if (result.status === 'error' && result.notFound) {
    status = <AccessRequiredCard subject="document" accountName={session?.user ? session.user.name : null} />;
  } else if (result.status === 'error') {
    status = (
      <ReaderError
        error={bootstrap.retryError ?? new Error(result.message)}
        onRetry={result.retryable ? () => void bootstrap.retry() : undefined}
        retrying={bootstrap.retrying}
      />
    );
  } else if (result.payload.readerType !== readerType) {
    status = (
      <ReaderError
        error={new Error(`Expected a ${readerType.toUpperCase()} document, received ${result.payload.readerType}.`)}
      />
    );
  } else if (bootstrap.documentSource.status === 'error') {
    status = (
      <ReaderError
        error={bootstrap.documentSource.error}
        onRetry={() => void bootstrap.retryDocumentSource()}
      />
    );
  } else if (bootstrap.documentSource.status !== 'ready') {
    status = <ReaderLoader />;
  } else if (!sourceDocument) {
    status = (
      <ReaderError
        error={new Error(`Expected ${readerType.toUpperCase()} source data, received ${bootstrap.documentSource.document.type}.`)}
      />
    );
  } else if (initializationError) {
    status = <ReaderError error={initializationError} onRetry={retryRenderer} />;
  } else if (!canMountRenderer || !rendererReady || rendererError) {
    status = rendererError
      ? <ReaderError error={rendererError} onRetry={retryRenderer} />
      : <ReaderLoader />;
  }

  return (
    <div className="flex h-dvh flex-col">
      <ReaderHeader
        title={payload?.document.name}
        right={result.status === 'error' && result.notFound ? null : (
          <div ref={setHeaderActions} className="contents">
            <div ref={setSplitControls} className="contents" />
            {documentId && payload && rendererReady ? (
              <LanguageSwitch documentId={documentId} outline={payload.plan.outline ?? []} title={payload.document.name} />
            ) : null}
            {presence.sharingAvailable ? (
              <ReaderSharingControl apps={presence.apps} sharing={shareWithApps && !presence.withheld} onSharingChange={setShareWithApps} />
            ) : null}
            {!canMountRenderer || !rendererReady ? <DocumentHeaderMenu showAudiobookExport={canExportAudiobook} /> : null}
          </div>
        )}
        onBackToDocuments={backToDocuments}
      />
      <SaveReadingProgress documentId={documentId} rendererReady={rendererReady} scheduleProgress={scheduleProgress} />
      <RecordListening />
      <HearLinkedSentence enabled={rendererReady} segmentKey={hearSegmentKey} />
      {rendererReady && (bootstrap.replanning || bootstrap.replanError) ? (
        <ReaderReplanStatus
          error={bootstrap.replanError}
          onRetry={() => void bootstrap.retry()}
        />
      ) : null}
      <div className="relative min-h-0 flex-1">
        {canMountRenderer ? (
          <div
            className={rendererReady ? undefined : 'pointer-events-none opacity-0'}
            aria-hidden={!rendererReady}
          >
            <Fragment key={attemptKey}>
              <ReaderAppearanceProvider readerType={readerType} settings={payload.settings} update={bootstrap.updateReaderSettings}>
                <SplitReadingProvider controlsHost={splitControls}>
                  <Renderer
                    payload={payload}
                    document={sourceDocument}
                    rendererReady={rendererReady}
                    restartBootstrap={restartBootstrap}
                    headerActions={headerActions}
                    onReady={handleReady}
                    onError={handleError}
                  />
                </SplitReadingProvider>
              </ReaderAppearanceProvider>
            </Fragment>
          </div>
        ) : null}
        {status ? <div className="absolute inset-0 grid">{status}</div> : null}
      </div>
    </div>
  );
}
