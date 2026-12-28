export type OnboardingStep = 'voices' | 'setup' | 'changelog' | 'done';

export type OnboardingStepSnapshot = {
  /** No usable voice yet: Kokoro not downloaded and no voice service. */
  voicesPending: boolean;
  /** An admin's once-per-version system check found something to fix. */
  setupPending: boolean;
  changelogPending: boolean;
};

export function resolveNextOnboardingStep(snapshot: OnboardingStepSnapshot): OnboardingStep {
  if (snapshot.voicesPending) {
    return 'voices';
  }

  if (snapshot.setupPending) {
    return 'setup';
  }

  if (snapshot.changelogPending) {
    return 'changelog';
  }

  return 'done';
}

export function createCoalescedAsyncRunner(runOnce: () => Promise<void>): () => Promise<void> {
  let running = false;
  let rerunRequested = false;

  return async () => {
    if (running) {
      rerunRequested = true;
      return;
    }

    running = true;
    try {
      do {
        rerunRequested = false;
        await runOnce();
      } while (rerunRequested);
    } finally {
      running = false;
    }
  };
}
