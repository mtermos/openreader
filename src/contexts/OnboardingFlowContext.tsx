'use client';

import { useRouter } from 'next/navigation';
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { ChangelogModal } from '@/components/settings/ChangelogModal';
import { useLocalVoices } from '@/components/admin/useLocalVoices';
import { VoicesSetupModal } from '@/components/admin/VoicesSetupModal';
import { SetupCheckModal } from '@/components/admin/SetupCheckModal';
import { useSystemCheck } from '@/components/admin/useSystemCheck';
import { useSharedProviders } from '@/hooks/useSharedProviders';
import { useAuthSession } from '@/hooks/useAuthSession';
import { useRuntimeConfig } from '@/contexts/RuntimeConfigContext';
import { postChangelogVersionCheck } from '@/lib/client/api/user-state';
import { scheduleChangelogCheck } from '@/lib/client/changelog-check';
import { createCoalescedAsyncRunner, resolveNextOnboardingStep } from '@/lib/client/onboarding-flow';
import { useOnboardingState } from '@/hooks/useOnboardingState';
import { isLocalTtsProviderType } from '@openreader/tts/provider-catalog';

type BlockingModal = 'voices' | 'setup';

type OnboardingFlowContextValue = {
  openChangelog: () => void;
};

const OnboardingFlowContext = createContext<OnboardingFlowContextValue | null>(null);

export function OnboardingFlowProvider({ children }: { children: ReactNode }) {
  const { data: session, isPending: isSessionPending } = useAuthSession();
  const runtimeConfig = useRuntimeConfig();
  const router = useRouter();
  const user = session?.user as { id?: string; isAdmin?: boolean } | undefined;
  const userId = user?.id ?? null;

  const { query: onboardingQuery, mutation: onboardingMutation } = useOnboardingState();
  const saveOnboarding = onboardingMutation.mutate;

  // There is no usable voice until Kokoro is downloaded or a voice service is
  // added. Derived from that state alone, so the step returns on the next
  // launch while it is still true (an interrupted download, say).
  const offerVoices = Boolean(user?.isAdmin);
  const voices = useLocalVoices({ enabled: offerVoices });
  const { providers: sharedProviders, isLoading: sharedProvidersLoading } = useSharedProviders();
  const voicesLoading = offerVoices && (voices.isPending || sharedProvidersLoading);
  const voicesNeeded = offerVoices && Boolean(voices.status) && !voices.error
    && !voices.installed && !voices.downloading && !voices.status?.downloading
    && !sharedProviders.some((provider) => !isLocalTtsProviderType(provider.providerType));
  const voicesHandledRef = useRef(false);

  // Admins get the system check once per app version, including the first
  // administrator right after activation. It only interrupts when something
  // needs fixing.
  const { appVersion } = runtimeConfig;
  const setupCheckDue = Boolean(user?.isAdmin) && onboardingQuery.data !== undefined
    && onboardingQuery.data.setupCheckSeenVersion !== appVersion;
  const setupCheck = useSystemCheck({ enabled: setupCheckDue });
  const setupProblems = useMemo(
    () => setupCheck.data?.filter((item) => item.status !== 'ok') ?? [],
    [setupCheck.data],
  );
  const setupCheckLoading = setupCheckDue && !setupCheck.data && !setupCheck.error;
  // A clean or dismissed check is recorded as seen. This mount remembers it per
  // admin and version even if that save fails, so the dialog never returns and
  // the save is not resent; the stored version then makes it run again on the
  // next load. A failed check records nothing and also runs again next load.
  const setupCheckKey = `${userId}:${appVersion}`;
  const [setupCheckDismissedKey, setSetupCheckDismissedKey] = useState<string | null>(null);
  const setupCheckPending = setupCheckDue && setupCheckDismissedKey !== setupCheckKey && setupProblems.length > 0;
  const setupCheckAutoSavedRef = useRef<string | null>(null);
  useEffect(() => {
    if (!setupCheckDue || !setupCheck.data || setupProblems.length > 0) return;
    if (setupCheckAutoSavedRef.current === setupCheckKey) return;
    setupCheckAutoSavedRef.current = setupCheckKey;
    saveOnboarding({ setupCheckSeenVersion: appVersion });
  }, [appVersion, saveOnboarding, setupCheck.data, setupCheckDue, setupCheckKey, setupProblems.length]);
  const [activeBlockingModal, setActiveBlockingModal] = useState<BlockingModal | null>(null);
  const [isChangelogOpen, setIsChangelogOpen] = useState(false);

  const pendingChangelogOpenRef = useRef(false);
  const changelogVersionCheckKeyRef = useRef<string | null>(null);
  const changelogVersionCheckInFlightRef = useRef<string | null>(null);
  const currentUserIdRef = useRef(userId);

  const runOnceFlowRef = useRef<() => Promise<void>>(async () => {});

  const flowRunnerRef = useRef<(() => Promise<void>) | null>(null);
  const runFlow = useCallback(() => {
    flowRunnerRef.current ??= createCoalescedAsyncRunner(() => runOnceFlowRef.current());
    return flowRunnerRef.current();
  }, []);

  const runOnceFlow = useCallback(async () => {
    // Wait until the onboarding state has loaded, so no step flashes on first
    // paint and then closes once the real state arrives.
    if (onboardingQuery.data === undefined) {
      return;
    }

    // Decide the voices and setup steps only once their inputs have loaded, so
    // they never open over the changelog.
    if (voicesLoading || setupCheckLoading) return;

    const nextStep = resolveNextOnboardingStep({
      // Once open, the step stays until the owner chooses, even as the
      // download it started changes what voicesNeeded reads.
      voicesPending: !voicesHandledRef.current && (activeBlockingModal === 'voices' || voicesNeeded),
      setupPending: setupCheckPending,
      changelogPending: pendingChangelogOpenRef.current,
    });

    const nextBlockingModal = nextStep === 'voices' || nextStep === 'setup' ? nextStep : null;
    // Close the current step first; the flow runs again once none is open.
    if (activeBlockingModal !== null && activeBlockingModal !== nextBlockingModal) {
      setActiveBlockingModal(null);
      return;
    }

    if (nextStep === 'voices') {
      setActiveBlockingModal('voices');
      return;
    }

    if (nextStep === 'setup') {
      setActiveBlockingModal('setup');
      return;
    }

    if (nextStep === 'changelog') {
      pendingChangelogOpenRef.current = false;
      setIsChangelogOpen(true);
    }
  }, [activeBlockingModal, onboardingQuery.data, setupCheckLoading, setupCheckPending, voicesLoading, voicesNeeded]);

  useEffect(() => {
    const previousUserId = currentUserIdRef.current;
    currentUserIdRef.current = userId;
    if (previousUserId !== userId) {
      // Choices made this session belong to the account that made them.
      voicesHandledRef.current = false;
    }
  }, [userId]);

  useEffect(() => {
    runOnceFlowRef.current = runOnceFlow;
  }, [runOnceFlow]);

  // A closed step lets the flow present the next one.
  useEffect(() => {
    if (activeBlockingModal === null) void runFlow();
  }, [activeBlockingModal, runFlow]);

  const handleVoicesChosen = useCallback((useService: boolean) => {
    voicesHandledRef.current = true;
    setActiveBlockingModal(null);
    if (useService) router.push('/app/settings?section=providers');
  }, [router]);

  const handleSetupCheckClosed = useCallback((openMaintenance: boolean) => {
    setSetupCheckDismissedKey(setupCheckKey);
    saveOnboarding({ setupCheckSeenVersion: appVersion });
    setActiveBlockingModal(null);
    if (openMaintenance) router.push('/app/settings?section=maintenance');
  }, [appVersion, router, saveOnboarding, setupCheckKey]);

  useEffect(() => {
    void runFlow();
  }, [onboardingQuery.data, runFlow, setupCheckLoading, setupCheckPending, userId, voicesLoading, voicesNeeded]);

  useEffect(() => {
    return scheduleChangelogCheck({
      isSessionPending,
      sessionUserId: userId,
      appVersion: runtimeConfig.appVersion,
      completedRef: changelogVersionCheckKeyRef,
      inFlightRef: changelogVersionCheckInFlightRef,
      postCheck: async (currentVersion) => postChangelogVersionCheck(currentVersion),
      onShouldOpen: () => {
        pendingChangelogOpenRef.current = true;
        void runFlow();
      },
      delayMs: 120,
      retryDelayMs: 400,
    });
  }, [isSessionPending, runFlow, runtimeConfig.appVersion, userId]);

  const contextValue = useMemo<OnboardingFlowContextValue>(() => ({
    openChangelog: () => setIsChangelogOpen(true),
  }), []);

  return (
    <OnboardingFlowContext.Provider value={contextValue}>
      {children}
      <VoicesSetupModal
        isOpen={activeBlockingModal === 'voices'}
        voices={voices}
        onContinue={() => handleVoicesChosen(false)}
        onUseService={() => handleVoicesChosen(true)}
      />
      <SetupCheckModal
        isOpen={activeBlockingModal === 'setup'}
        problems={setupProblems}
        onClose={() => handleSetupCheckClosed(false)}
        onOpenMaintenance={() => handleSetupCheckClosed(true)}
      />
      <ChangelogModal
        open={isChangelogOpen}
        onClose={() => setIsChangelogOpen(false)}
      />
    </OnboardingFlowContext.Provider>
  );
}

export function useOnboardingFlow() {
  const context = useContext(OnboardingFlowContext);
  if (!context) {
    throw new Error('useOnboardingFlow must be used inside OnboardingFlowProvider');
  }
  return context;
}
