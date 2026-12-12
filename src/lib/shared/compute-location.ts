/**
 * Where the compute worker runs, as the reader should hear it: `cloud` on
 * Vercel (the worker is a hosted service), otherwise `device`. Presentation only.
 */
export type ComputeLocation = 'cloud' | 'device';

/** "Preparing the model in the cloud" / "on this device". */
export function computeLocationPhrase(location: ComputeLocation): string {
  return location === 'cloud' ? 'in the cloud' : 'on this device';
}
