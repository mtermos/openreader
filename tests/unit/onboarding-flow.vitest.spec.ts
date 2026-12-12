import { describe, expect, test } from 'vitest';

import { createCoalescedAsyncRunner, resolveNextOnboardingStep } from '../../src/lib/client/onboarding-flow';

describe('onboarding flow resolver', () => {
  test('resolves the admin setup check after voices and before the changelog', () => {
    const snapshot = { voicesPending: true, setupPending: true, changelogPending: true };
    expect(resolveNextOnboardingStep(snapshot)).toBe('voices');
    expect(resolveNextOnboardingStep({ ...snapshot, voicesPending: false })).toBe('setup');
    expect(resolveNextOnboardingStep({ ...snapshot, voicesPending: false, setupPending: false })).toBe('changelog');
  });

  test('resolves done when no steps are pending', () => {
    expect(resolveNextOnboardingStep({ voicesPending: false, setupPending: false, changelogPending: false })).toBe('done');
  });
});

describe('coalesced onboarding runner', () => {
  test('coalesces concurrent triggers into one extra rerun', async () => {
    let runs = 0;
    let nestedRequested = false;

    const run = createCoalescedAsyncRunner(async () => {
      runs += 1;
      if (!nestedRequested) {
        nestedRequested = true;
        await run();
      }
    });

    await run();
    expect(runs).toBe(2);
  });

  test('does not rerun when no trigger arrives during execution', async () => {
    let runs = 0;
    const run = createCoalescedAsyncRunner(async () => {
      runs += 1;
    });

    await run();
    expect(runs).toBe(1);
  });
});
