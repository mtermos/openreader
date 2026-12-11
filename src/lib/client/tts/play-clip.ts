/**
 * Plays one spoken clip beside the document timeline. The element is handed to
 * `audioRef` so the caller can stop it, and the object URL never outlives it.
 */
export function playAudioClip(
  blob: Blob,
  rate: number,
  signal: AbortSignal,
  audioRef: { current: HTMLAudioElement | null },
): Promise<void> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(blob);
    const audio = new Audio(url);
    audio.playbackRate = rate;
    audioRef.current = audio;
    let settled = false;
    const finish = (error?: unknown) => {
      if (settled) return;
      settled = true;
      URL.revokeObjectURL(url);
      if (audioRef.current === audio) audioRef.current = null;
      if (error) reject(error);
      else resolve();
    };
    const onAbort = () => {
      audio.pause();
      finish(new DOMException('aborted', 'AbortError'));
    };
    signal.addEventListener('abort', onAbort, { once: true });
    audio.onended = () => {
      signal.removeEventListener('abort', onAbort);
      finish();
    };
    audio.onerror = () => {
      signal.removeEventListener('abort', onAbort);
      finish(new Error('playback'));
    };
    void audio.play().catch((error) => {
      signal.removeEventListener('abort', onAbort);
      finish(error);
    });
  });
}
