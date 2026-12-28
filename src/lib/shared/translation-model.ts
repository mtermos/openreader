/**
 * `builtin` is the offline translator in the compute worker, the default.
 * `local` is a loopback OpenAI-compatible server, `api` a shared provider.
 */
export type TranslationPlacement = 'builtin' | 'local' | 'api';

/** The built-in translators: small and quick, or a larger model where it is better. */
export type OfflineTranslator = 'opus-mt' | 'nllb-200';

export type TranslationModel = {
  placement: TranslationPlacement;
  /** Used when placement is builtin, and always for translated copies of a book. */
  offline: OfflineTranslator;
  /** The same model id is used on this machine and with an API key. Unused by the built-in translator. */
  model: string;
  /** Shared provider whose key is used when placement is api. */
  providerRef: string;
  /** Loopback OpenAI-compatible server used when placement is local. */
  baseUrl: string;
};

export type TranslationLanguage = 'en' | 'fr' | 'ar';
export type TranslationStyle = 'openai' | 'google';

const SLUG = /^[a-z0-9](?:[a-z0-9-]{0,62}[a-z0-9])?$/;
const MODEL_ID = /^[A-Za-z0-9][A-Za-z0-9._:/-]{0,119}$/;
const NAMES: Record<TranslationLanguage, string> = { en: 'English', fr: 'French', ar: 'Arabic' };

export function normalizeTranslationModel(value: unknown): TranslationModel {
  const record = value && typeof value === 'object' ? value as Record<string, unknown> : {};
  const model = typeof record.model === 'string' && MODEL_ID.test(record.model.trim()) && !record.model.includes('..')
    ? record.model.trim()
    : '';
  // Nothing chosen, or a model on this machine with no model named, is the
  // built-in translator; a provider choice is kept even before its model is typed.
  const placement: TranslationPlacement = record.placement === 'api'
    ? 'api'
    : record.placement === 'local' && model ? 'local' : 'builtin';
  const providerRef = typeof record.providerRef === 'string' && SLUG.test(record.providerRef) ? record.providerRef : '';
  const rawUrl = typeof record.baseUrl === 'string' ? record.baseUrl.trim().slice(0, 200) : '';
  return {
    placement,
    offline: record.offline === 'nllb-200' ? 'nllb-200' : 'opus-mt',
    model,
    providerRef,
    baseUrl: localTranslationUrl(rawUrl) ? rawUrl : '',
  };
}

export function translationModelReady(model: TranslationModel): boolean {
  if (model.placement === 'builtin') return true;
  if (!model.model) return false;
  if (model.placement === 'local') return localTranslationUrl(model.baseUrl) !== null;
  return model.providerRef.length > 0;
}

export function translationLanguages(source: unknown, target: unknown): { source: TranslationLanguage; target: TranslationLanguage } | null {
  const from = source === 'en' || source === 'fr' || source === 'ar' ? source : null;
  const to = target === 'en' || target === 'fr' || target === 'ar' ? target : null;
  if (!from || !to || from === to) return null;
  return { source: from, target: to };
}

function loopback(hostname: string): boolean {
  const host = hostname.toLowerCase().replace(/^\[|\]$/g, '');
  return host === 'localhost' || host === '127.0.0.1' || host === '::1';
}

/** A chat-completions URL on this machine. Any other host is refused. */
export function localTranslationUrl(baseUrl: string | null | undefined): string | null {
  if (!baseUrl) return null;
  let url: URL;
  try { url = new URL(baseUrl); } catch { return null; }
  if (url.username || url.password || url.search || url.hash) return null;
  if (url.protocol !== 'http:' && url.protocol !== 'https:') return null;
  if (!loopback(url.hostname)) return null;
  return chatUrl(url);
}

export function translationProviderKind(providerType: string): TranslationStyle | null {
  if (providerType === 'google-ai-studio') return 'google';
  if (providerType === 'openai' || providerType === 'openrouter' || providerType === 'custom-openai') return 'openai';
  return null;
}

/** Where an API-key model is called. The key is not part of this result. */
export function apiTranslationUrl(providerType: string, model: string, baseUrl: string | null): string | null {
  if (!MODEL_ID.test(model) || model.includes('..')) return null;
  if (providerType === 'openai') return 'https://api.openai.com/v1/chat/completions';
  if (providerType === 'openrouter') return 'https://openrouter.ai/api/v1/chat/completions';
  if (providerType === 'google-ai-studio') {
    return `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`;
  }
  if (providerType !== 'custom-openai' || !baseUrl) return null;
  let url: URL;
  try { url = new URL(baseUrl); } catch { return null; }
  if (url.username || url.password || url.search || url.hash) return null;
  if (url.protocol !== 'https:' && url.protocol !== 'http:') return null;
  const host = url.hostname.toLowerCase();
  if (host === '169.254.169.254' || host === 'metadata.google.internal') return null;
  return chatUrl(url);
}

function chatUrl(url: URL): string {
  const path = url.pathname.replace(/\/+$/, '');
  const base = `${url.protocol}//${url.host}${path === '' || path === '/' ? '' : path}`;
  if (base.endsWith('/chat/completions')) return base;
  if (base.endsWith('/v1')) return `${base}/chat/completions`;
  return `${base}/v1/chat/completions`;
}

/** The request body. It never carries an API key. */
export function translationRequestBody(
  style: TranslationStyle,
  model: string,
  text: string,
  source: TranslationLanguage,
  target: TranslationLanguage,
): Record<string, unknown> {
  const instruction = `Translate from ${NAMES[source]} into ${NAMES[target]}. Reply with only the translation.`;
  if (style === 'google') {
    return { contents: [{ role: 'user', parts: [{ text: `${instruction}\n\n${text}` }] }] };
  }
  return {
    model,
    temperature: 0,
    messages: [
      { role: 'system', content: instruction },
      { role: 'user', content: text },
    ],
  };
}

export function translationFromProvider(style: TranslationStyle, body: unknown): string | null {
  if (!body || typeof body !== 'object') return null;
  const record = body as Record<string, unknown>;
  const text = style === 'google' ? googleText(record) : openaiText(record);
  const trimmed = text.trim();
  return trimmed ? trimmed.slice(0, 4000) : null;
}

function openaiText(record: Record<string, unknown>): string {
  const choice = Array.isArray(record.choices) ? record.choices[0] : null;
  const message = choice && typeof choice === 'object' ? (choice as Record<string, unknown>).message : null;
  const content = message && typeof message === 'object' ? (message as Record<string, unknown>).content : null;
  return typeof content === 'string' ? content : '';
}

function googleText(record: Record<string, unknown>): string {
  const candidate = Array.isArray(record.candidates) ? record.candidates[0] : null;
  const content = candidate && typeof candidate === 'object' ? (candidate as Record<string, unknown>).content : null;
  const parts = content && typeof content === 'object' ? (content as Record<string, unknown>).parts : null;
  if (!Array.isArray(parts)) return '';
  return parts.map((part) => part && typeof part === 'object' && typeof (part as Record<string, unknown>).text === 'string'
    ? (part as Record<string, unknown>).text as string
    : '').join('');
}
