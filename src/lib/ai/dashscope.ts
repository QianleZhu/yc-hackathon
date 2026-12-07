/**
 * Alibaba Cloud Bailian (DashScope) OpenAI-compatible client.
 *
 * Covers both:
 *  - Text & JSON chat completions (default: qwen-plus)
 *  - Speech-to-text transcription (default: qwen3-asr-flash via input_audio)
 *
 * Because it speaks standard OpenAI-compatible `/chat/completions`, changing
 * DASHSCOPE_BASE_URL / DASHSCOPE_MODEL also works with other compatible
 * providers (DeepSeek, local Ollama/vLLM, etc.).
 */

export type AiProvider = 'dashscope' | 'gemini';

export interface ChatMessage {
  role: 'system' | 'user' | 'assistant';
  content:
    | string
    | Array<
        | { type: 'text'; text: string }
        | { type: 'input_audio'; input_audio: { data: string; format?: string } }
      >;
}

export interface DashScopeConfig {
  apiKey: string;
  baseUrl: string;
  model: string;
  asrModel: string;
  asrLanguage?: string;
}

const DEFAULT_BASE_URL = 'https://dashscope.aliyuncs.com/compatible-mode/v1';
const DEFAULT_MODEL = 'qwen-plus';
const DEFAULT_ASR_MODEL = 'qwen3-asr-flash';

export function resolveAiProvider(): AiProvider {
  const pref = (process.env.AI_PROVIDER || '').trim().toLowerCase();
  if (pref === 'gemini') return 'gemini';
  if (pref === 'dashscope' || pref === 'qwen' || pref === 'bailian') {
    return 'dashscope';
  }
  // Default to DashScope (Bailian); fall back to Gemini only when only
  // GEMINI_API_KEY is configured.
  if (!process.env.DASHSCOPE_API_KEY && process.env.GEMINI_API_KEY) {
    return 'gemini';
  }
  return 'dashscope';
}

export function getDashScopeConfig(): DashScopeConfig {
  return {
    apiKey: (process.env.DASHSCOPE_API_KEY || '').trim(),
    baseUrl: (process.env.DASHSCOPE_BASE_URL || DEFAULT_BASE_URL)
      .trim()
      .replace(/\/+$/, ''),
    model: (process.env.DASHSCOPE_MODEL || DEFAULT_MODEL).trim(),
    asrModel: (process.env.DASHSCOPE_ASR_MODEL || DEFAULT_ASR_MODEL).trim(),
    asrLanguage: (process.env.DASHSCOPE_ASR_LANGUAGE || '').trim() || undefined,
  };
}

interface ChatCompletionResponse {
  choices?: Array<{
    message?: {
      content?: string | Array<{ type?: string; text?: string }>;
    };
  }>;
  error?: {
    message?: string;
    code?: string;
    type?: string;
  };
}

function extractMessageText(data: ChatCompletionResponse): string {
  const content = data.choices?.[0]?.message?.content;
  if (typeof content === 'string') return content.trim();
  if (Array.isArray(content)) {
    return content
      .map(part => (typeof part?.text === 'string' ? part.text : ''))
      .join('')
      .trim();
  }
  return '';
}

async function postChatCompletions(
  body: Record<string, unknown>,
  config = getDashScopeConfig(),
  timeoutMs = 90_000
): Promise<string> {
  if (!config.apiKey) {
    throw new Error(
      'DASHSCOPE_API_KEY is not set on the server. Add your Alibaba Cloud Bailian key to .env.local.'
    );
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const res = await fetch(`${config.baseUrl}/chat/completions`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${config.apiKey}`,
      },
      body: JSON.stringify(body),
      signal: controller.signal,
    });

    const raw = await res.text();
    let parsed: ChatCompletionResponse | null = null;
    try {
      parsed = JSON.parse(raw) as ChatCompletionResponse;
    } catch {
      /* non-JSON upstream error body */
    }

    if (!res.ok) {
      const detail =
        parsed?.error?.message || raw.slice(0, 300) || `HTTP ${res.status}`;
      throw new Error(`DashScope API error (${res.status}): ${detail}`);
    }

    if (!parsed) {
      throw new Error('DashScope API returned non-JSON response.');
    }

    return extractMessageText(parsed);
  } finally {
    clearTimeout(timer);
  }
}

export async function chatTextWithDashScope(
  messages: ChatMessage[],
  opts?: { model?: string; temperature?: number; maxTokens?: number }
): Promise<string> {
  const config = getDashScopeConfig();
  const body: Record<string, unknown> = {
    model: opts?.model || config.model,
    messages,
  };
  if (opts?.temperature !== undefined) body.temperature = opts.temperature;
  if (opts?.maxTokens !== undefined) body.max_tokens = opts.maxTokens;
  return postChatCompletions(body, config);
}

export async function chatJsonWithDashScope(
  messages: ChatMessage[],
  opts?: { model?: string; temperature?: number; maxTokens?: number }
): Promise<string> {
  const config = getDashScopeConfig();
  const body: Record<string, unknown> = {
    model: opts?.model || config.model,
    messages,
    response_format: { type: 'json_object' },
    temperature: opts?.temperature ?? 0.2,
  };
  if (opts?.maxTokens !== undefined) body.max_tokens = opts.maxTokens;
  return postChatCompletions(body, config);
}

/**
 * Transcribe base64 audio using Bailian's Qwen3-ASR-Flash model via the
 * OpenAI-compatible `/chat/completions` `input_audio` content block.
 * Expects WAV (`audio/wav`) or MP3 (`audio/mp3` / `audio/mpeg`) audio.
 */
export async function transcribeAudioWithDashScope(audio: {
  data: string;
  mimeType: string;
}): Promise<string> {
  const config = getDashScopeConfig();
  const cleanMime = (audio.mimeType || 'audio/wav').split(';')[0].trim();
  const dataUri = audio.data.startsWith('data:')
    ? audio.data
    : `data:${cleanMime};base64,${audio.data}`;

  const asrOptions: Record<string, unknown> = {
    enable_itn: true,
  };
  if (config.asrLanguage) {
    asrOptions.language = config.asrLanguage;
  }

  return postChatCompletions(
    {
      model: config.asrModel,
      messages: [
        {
          role: 'user',
          content: [
            {
              type: 'input_audio',
              input_audio: {
                data: dataUri,
              },
            },
          ],
        },
      ],
      asr_options: asrOptions,
    },
    config,
    60_000
  );
}
