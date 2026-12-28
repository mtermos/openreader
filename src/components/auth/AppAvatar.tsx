/** A neutral letter: OpenReader cannot confirm who made an app, so it shows no app-supplied image. */
export function AppAvatar({ name }: { name: string }) {
  return <span aria-hidden="true" className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-md border border-line bg-surface-sunken text-sm font-semibold text-soft">{Array.from(name.trim())[0]?.toUpperCase() ?? '?'}</span>;
}
