'use client';

import { useState, type FormEvent } from 'react';
import toast from 'react-hot-toast';
import { PencilIcon, UserIcon, XIcon } from '@/components/icons/Icons';
import { Button, Field, Input } from '@/components/ui';
import { useAuthConfig } from '@/contexts/AuthRateLimitContext';
import { useAuthSession } from '@/hooks/useAuthSession';
import { getAuthClient } from '@/lib/client/auth-client';

/**
 * The owner's Profile. The owner has no password and no deliverable email, so
 * only the display name is shown.
 */
export function AccountSecurityPanel() {
  const { data: session } = useAuthSession();
  const { baseUrl } = useAuthConfig();
  const user = session?.user;
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [editing, setEditing] = useState(false);

  // The name field follows the account's saved name.
  const [nameSource, setNameSource] = useState<{ id?: string; name?: string } | null>(null);
  if (nameSource?.id !== user?.id || nameSource?.name !== user?.name) {
    setNameSource({ id: user?.id, name: user?.name });
    setName(user?.name ?? '');
  }

  if (!user) return null;
  const authClient = getAuthClient(baseUrl);

  const toggleEditing = () => {
    setError(null);
    if (editing) setName(user.name ?? '');
    setEditing(!editing);
  };

  const saveName = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const nextName = name.trim();
    if (!nextName || nextName.length > 100) return setError('Display name must be between 1 and 100 characters.');
    setBusy(true); setError(null);
    try {
      const result = await authClient.updateUser({ name: nextName });
      if (result.error) throw new Error(result.error.message || 'Unable to update your name.');
      toast.success('Display name updated');
      setEditing(false);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Unable to update your name.');
    } finally { setBusy(false); }
  };

  return (
    <div className="space-y-3">
      {error ? <p role="alert" className="rounded-md border border-danger bg-danger-wash px-3 py-2 text-xs text-danger">{error}</p> : null}

      <section className="rounded-lg border border-line bg-background" aria-label="Profile">
        <div className="px-4 py-3.5 sm:px-5">
          <div className="flex items-center justify-between gap-3">
            <div className="flex min-w-0 items-center gap-3">
              <span className="grid h-9 w-9 shrink-0 place-items-center rounded-lg bg-accent-wash text-accent">
                <UserIcon className="h-4 w-4" aria-hidden="true" />
              </span>
              <div className="min-w-0">
                <h3 className="text-sm font-semibold text-foreground">Display name</h3>
                <div className="mt-0.5 flex flex-wrap items-center gap-2 text-xs text-soft">
                  <span className="truncate text-foreground">{user.name || 'Not set'}</span>
                </div>
              </div>
            </div>
            <div className="shrink-0">
              {editing ? (
                <Button type="button" size="sm" variant="ghost" onClick={toggleEditing} aria-label="Cancel editing name">
                  <XIcon className="h-3.5 w-3.5" aria-hidden="true" />
                </Button>
              ) : (
                <Button type="button" size="sm" variant="outline" onClick={toggleEditing} className="gap-1.5">
                  <PencilIcon className="h-3.5 w-3.5" aria-hidden="true" />
                  Edit
                </Button>
              )}
            </div>
          </div>
          {editing ? (
            <div className="mt-3 sm:pl-12">
              <form onSubmit={saveName} className="flex flex-col gap-2 sm:flex-row sm:items-end">
                <Field className="min-w-0 flex-1">
                  <Input aria-label="Display name" value={name} onChange={(event) => setName(event.target.value)} maxLength={100} autoComplete="name" autoFocus />
                </Field>
                <Button type="submit" size="sm" variant="primary" disabled={busy || !name.trim() || name.trim() === user.name}>
                  {busy ? 'Saving…' : 'Save'}
                </Button>
              </form>
            </div>
          ) : null}
        </div>
      </section>
    </div>
  );
}
