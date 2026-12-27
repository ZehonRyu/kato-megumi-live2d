import type { Mood } from './persona';

export interface ChatTurn {
  readonly role: 'user' | 'assistant';
  readonly content: string;
}

export interface ModelReply {
  readonly text: string;
  readonly mood: Mood;
}

const MOODS: readonly Mood[] = [
  'default',
  'happy',
  'focused',
  'amused',
  'sleepy',
  'shy',
  'surprised',
  'smug',
];

function chatEndpoint(): string {
  try {
    return new URL('api/chat', document.baseURI).toString();
  } catch {
    return './api/chat';
  }
}

/**
 * Asks the showcase backend for a reply. Returns null on any failure so the caller can fall back
 * to the bundled offline persona (which also keeps a purely static deployment working).
 */
export async function requestReply(params: {
  characterId: string;
  text: string;
  history: readonly ChatTurn[];
  memory?: readonly string[];
  signal?: AbortSignal;
}): Promise<ModelReply | null> {
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), 18_000);
  const onAbort = () => controller.abort();
  if (params.signal) {
    if (params.signal.aborted) controller.abort();
    else params.signal.addEventListener('abort', onAbort, { once: true });
  }
  try {
    const res = await fetch(chatEndpoint(), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        characterId: params.characterId,
        message: params.text,
        history: params.history,
        memory: params.memory ?? [],
      }),
      signal: controller.signal,
    });
    if (!res.ok) return null;
    const data: unknown = await res.json();
    if (!data || typeof data !== 'object') return null;
    const record = data as Record<string, unknown>;
    if (record.ok !== true || typeof record.reply !== 'string') return null;
    const text = record.reply.trim();
    if (!text) return null;
    const mood = MOODS.includes(record.mood as Mood) ? (record.mood as Mood) : 'default';
    return { text, mood };
  } catch {
    return null;
  } finally {
    window.clearTimeout(timer);
    params.signal?.removeEventListener('abort', onAbort);
  }
}
