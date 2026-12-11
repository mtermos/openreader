import { randomUUID } from 'node:crypto';
import { eq } from 'drizzle-orm';
import { NextRequest, NextResponse } from 'next/server';
import { db } from '@openreader/database';
import { userPreferences } from '@openreader/database/schema';
import { requireAuthContext } from '@/lib/server/auth/auth';
import { decryptedKeyFor, getAdminProviderBySlug } from '@/lib/server/admin/providers';
import { getRuntimeConfig } from '@/lib/server/admin/settings';
import { consumeComputeUsage } from '@/lib/server/compute-limits/usage';
import { errorResponse } from '@/lib/server/errors/next-response';
import { createRequestLogger } from '@/lib/server/logger';
import {
  apiTranslationUrl,
  normalizeTranslationModel,
  translationFromProvider,
  translationLanguages,
  translationModelReady,
  translationProviderKind,
  translationRequestBody,
  localTranslationUrl,
} from '@/lib/shared/translation-model';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const TEXT_MAX = 2_000;
const REQUEST_MAX = 16_000;
const BODY_MAX = 1_000_000;

async function readRequest(request: NextRequest): Promise<{ text?: unknown; source?: unknown; target?: unknown } | null> {
  const raw = await request.text().catch(() => '');
  if (!raw || raw.length > REQUEST_MAX) return null;
  try {
    const parsed = JSON.parse(raw) as unknown;
    return parsed && typeof parsed === 'object' ? parsed as { text?: unknown } : null;
  } catch {
    return null;
  }
}

function stored(value: unknown): Record<string, unknown> {
  try {
    const parsed = typeof value === 'string' ? JSON.parse(value) : value;
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed as Record<string, unknown> : {};
  } catch {
    return {};
  }
}

function parseJson(raw: string): unknown {
  try { return JSON.parse(raw); } catch { return null; }
}

async function readBounded(response: Response): Promise<string | null> {
  const reader = response.body?.getReader();
  if (!reader) return null;
  const chunks: Uint8Array[] = [];
  let size = 0;
  while (size <= BODY_MAX) {
    const step = await reader.read();
    if (step.done) break;
    size += step.value.byteLength;
    if (size > BODY_MAX) {
      await reader.cancel();
      return null;
    }
    chunks.push(step.value);
  }
  const merged = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) {
    merged.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return new TextDecoder().decode(merged);
}

/**
 * Translates one passage with the account's translation model.
 *
 * A local model is a loopback address of the server, so only an administrator
 * may have the server call it: on a shared install any other account could use
 * it to reach services beside the app. An API model spends the shared provider
 * key, so it needs a full account and its characters count against the same
 * limit as speech. The key stays in this process and is never in the response.
 */
export async function POST(request: NextRequest) {
  const { logger } = createRequestLogger({ route: '/api/translate', request });
  try {
    const ctx = await requireAuthContext(request);
    if (ctx instanceof Response) return ctx;
    const body = await readRequest(request);
    const text = typeof body?.text === 'string' ? body.text.trim() : '';
    const languages = translationLanguages(body?.source, body?.target);
    if (!text || text.length > TEXT_MAX || !languages) {
      return NextResponse.json({ error: 'Invalid request payload' }, { status: 400 });
    }

    const [row] = await db.select({ dataJson: userPreferences.dataJson }).from(userPreferences)
      .where(eq(userPreferences.userId, ctx.userId as string)).limit(1);
    const model = normalizeTranslationModel(stored(row?.dataJson).translationModel);
    if (!translationModelReady(model)) {
      return NextResponse.json({ error: 'Choose a translation model first.', code: 'TRANSLATION_MODEL_UNSET' }, { status: 409 });
    }

    const user = ctx.user as { isAdmin?: boolean | null; isAnonymous?: boolean | null } | null;
    const local = model.placement === 'local';
    if (local && !user?.isAdmin) {
      return NextResponse.json({
        error: 'Only an administrator can use a model on the server. Choose a provider instead.',
        code: 'TRANSLATION_LOCAL_ADMIN_ONLY',
      }, { status: 403 });
    }
    if (!local && user?.isAnonymous) {
      return NextResponse.json({
        error: 'Sign in to translate with a provider.',
        code: 'TRANSLATION_ACCOUNT_REQUIRED',
      }, { status: 403 });
    }
    let url: string | null = null;
    let style: 'openai' | 'google' = 'openai';
    let apiKey = '';
    if (local) {
      url = localTranslationUrl(model.baseUrl);
    } else {
      const provider = await getAdminProviderBySlug(model.providerRef);
      const providerStyle = provider?.enabled ? translationProviderKind(provider.providerType) : null;
      if (!provider || !providerStyle) {
        return NextResponse.json({ error: 'That translation provider is not available.', code: 'TRANSLATION_PROVIDER_UNAVAILABLE' }, { status: 409 });
      }
      style = providerStyle;
      url = apiTranslationUrl(provider.providerType, model.model, provider.baseUrl);
      apiKey = await decryptedKeyFor(provider);
      if (!apiKey && provider.providerType !== 'custom-openai') {
        return NextResponse.json({ error: 'That provider has no API key.', code: 'TRANSLATION_KEY_MISSING' }, { status: 409 });
      }
    }
    if (!url) return NextResponse.json({ error: 'The translation model is not reachable.' }, { status: 400 });

    const headers: Record<string, string> = { 'content-type': 'application/json' };
    if (apiKey && style === 'google') headers['x-goog-api-key'] = apiKey;
    else if (apiKey) headers.authorization = `Bearer ${apiKey}`;
    if (!local) {
      const { computeLimitPolicies: policy } = await getRuntimeConfig();
      const usage = await consumeComputeUsage({
        policy,
        action: 'tts_synthesis',
        metric: 'characters',
        units: text.length,
        eventKey: `translate:v1:${randomUUID()}`,
        subject: { userId: ctx.userId as string, isAnonymous: false },
      });
      if (!usage.allowed) {
        return NextResponse.json({
          error: 'Translation is temporarily limited. Please try again shortly.',
          code: 'COMPUTE_USAGE_LIMITED',
          retryAfterMs: usage.retryAfterMs,
        }, {
          status: 429,
          headers: { 'Retry-After': String(Math.max(1, Math.ceil(usage.retryAfterMs / 1000))) },
        });
      }
    }

    // The upstream status is logged, never returned: for a loopback address it
    // would tell the caller which ports answer.
    let raw: string | null = null;
    try {
      const response = await fetch(url, {
        method: 'POST',
        redirect: 'error',
        signal: AbortSignal.timeout(20_000),
        headers,
        body: JSON.stringify(translationRequestBody(style, model.model, text, languages.source, languages.target)),
      });
      if (!response.ok) {
        logger.warn({ event: 'translate.upstream', placement: model.placement, status: response.status }, 'Translation model refused the request');
        return NextResponse.json({ error: 'The translation model refused the request.' }, { status: 502 });
      }
      raw = await readBounded(response);
    } catch (error) {
      logger.warn({ event: 'translate.unreachable', placement: model.placement, name: error instanceof Error ? error.name : 'Error' }, 'Translation model did not answer');
      return NextResponse.json({ error: 'Translation is unavailable right now.' }, { status: 502 });
    }
    const translation = raw ? translationFromProvider(style, parseJson(raw)) : null;
    if (!translation) return NextResponse.json({ error: 'The translation model returned nothing.' }, { status: 502 });
    return NextResponse.json({ translation });
  } catch (error) {
    return errorResponse(error, {
      logger,
      event: 'translate.failed',
      msg: 'Translation request failed',
      apiErrorMessage: 'Translation is unavailable right now.',
    });
  }
}
