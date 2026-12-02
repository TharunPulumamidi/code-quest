import type { TutorRequestPayload, TutorResponsePayload } from '../types/tutor';

export class TutorApiError extends Error {
  readonly code: string;
  readonly status?: number;

  constructor(code: string, message: string, status?: number) {
    super(message);
    this.name = 'TutorApiError';
    this.code = code;
    this.status = status;
  }
}

export async function askAiTutorApi(
  payload: TutorRequestPayload,
  signal?: AbortSignal
): Promise<TutorResponsePayload> {
  let response: Response;
  try {
    response = await fetch('/api/tutor', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(payload),
      signal,
    });
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') {
      throw err;
    }
    throw new TutorApiError(
      'NETWORK_ERROR',
      'Unable to reach the AI Coding Tutor server. Check your connection and try again.'
    );
  }

  interface TutorApiJson {
    ok?: boolean;
    reply?: string;
    mode?: TutorResponsePayload['mode'];
    model?: string;
    code?: string;
    error?: string;
  }

  let data: TutorApiJson | null = null;

  try {
    data = (await response.json()) as TutorApiJson;
  } catch {
    data = null;
  }

  if (!response.ok || !data?.ok || typeof data.reply !== 'string') {
    throw new TutorApiError(
      typeof data?.code === 'string' ? data.code : `HTTP_${response.status}`,
      typeof data?.error === 'string'
        ? data.error
        : `AI Tutor request failed (HTTP ${response.status}).`,
      response.status
    );
  }

  return {
    ok: true,
    reply: data.reply,
    mode: data.mode ?? payload.mode,
    model: data.model ?? 'gemini-4-hydrogen',
  };
}
