import { eq } from 'drizzle-orm';
import { NextRequest, NextResponse } from 'next/server';
import { db } from '@openreader/database';
import { userPreferences } from '@openreader/database/schema';
import { requireAuthContext } from '@/lib/server/auth/auth';
import { decryptedKeyFor, getAdminProviderBySlug } from '@/lib/server/admin/providers';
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
const BODY_MAX = 1_000_000;

function stored(value: unknown): Record<string, unknown> {
  try {
    const parsed = typeof value === 'string' ? JSON.parse(value) : value;
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed as Record<string, unknown> : {};
  } catch {
    return {};
  }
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
 * Translates one passage with the account's translation model. A local model
 * is called on this machine with no key. An API model uses the saved provider
 * key, which stays in this process and is never written to the response.
 */
export async function POST(request: NextRequest) {
  const { logger } = createRequestLogger({ route: '/api/translate', request });
  try {
    const ctx = await requireAuthContext(request);
    if (ctx instanceof Response) return ctx;
    const body = await request.json().catch(() => null) as { text?: unknown; source?: unknown; target?: unknown } | null;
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

    const local = model.placement === 'local';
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
    const response = await fetch(url, {
      method: 'POST',
      redirect: 'error',
      signal: AbortSignal.timeout(20_000),
      headers,
      body: JSON.stringify(translationRequestBody(style, model.model, text, languages.source, languages.target)),
    });
    if (!response.ok) {
      logger.warn({ event: 'translate.upstream', placement: model.placement, status: response.status }, 'Translation model refused the request');
      return NextResponse.json({ error: `Translation failed (${response.status}).` }, { status: 502 });
    }
    const raw = await readBounded(response);
    const translation = raw ? translationFromProvider(style, JSON.parse(raw) as unknown) : null;
    if (!translation) return NextResponse.json({ error: 'The translation model returned nothing.' }, { status: 502 });
    return NextResponse.json({ translation });
  } catch (error) {
    logger.warn({ event: 'translate.failed', name: error instanceof Error ? error.name : 'Error' }, 'Translation request failed');
    return NextResponse.json({ error: 'Translation is unavailable right now.' }, { status: 502 });
  }
}
