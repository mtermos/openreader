import { redirect } from 'next/navigation';
import { LOCAL_SESSION_URL } from '@/lib/shared/sign-in-return';

/**
 * There is no sign-in form: this app has one owner, and a browser on this
 * computer becomes that owner by opening it. Every path that used to lead
 * here (expired sessions, return links, OAuth authorizations) keeps its query
 * and continues through the local session endpoint.
 */
export default async function SignInPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const query = new URLSearchParams();
  for (const [name, value] of Object.entries(await searchParams)) {
    for (const item of Array.isArray(value) ? value : value === undefined ? [] : [value]) query.append(name, item);
  }
  const search = query.toString();
  redirect(search ? `${LOCAL_SESSION_URL}?${search}` : LOCAL_SESSION_URL);
}
