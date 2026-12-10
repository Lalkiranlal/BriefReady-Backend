import { GoogleGenAI, type Schema } from '@google/genai';
import { ANALYSIS_RESPONSE_SCHEMA } from './schema.js';

export type ProviderId =
  | 'gemini'
  | 'groq'
  | 'sambanova'
  | 'nvidia'
  | 'openrouter'
  | 'huggingface'
  | 'mistral'
  | 'deepseek';
export type ProviderPreference = 'auto' | ProviderId | `gemini:${string}`;

export const GEMINI_MODELS = [
  'gemini-3.8-flash',
  'gemini-4-hydrogen',
  'gemini-4-argon',
  'gemini-4-carbon',
  'gemini-4-neon',
  'gemini-3.7-flash',
  'gemini-3.6-flash',
  'gemini-3.5-flash',
  'gemini-3.5-flash-lite',
  'gemini-3.1-flash-lite',
  'gemini-3.1-flash-lite-preview',
  'gemini-3-flash-preview',
  'gemini-2.5-flash',
  'gemini-2.5-flash-lite',
  'gemini-omni-1.2-flash',
  'gemini-omni-1.1-flash',
  'gemini-omni-flash-preview',
  'gemini-flash-latest',
  'gemini-flash-lite-latest',
] as const;

export interface ProviderResult {
  parsed: Record<string, unknown>;
  model: string;
  provider: ProviderId;
}

function parseKeys(single?: string, multi?: string): string[] {
  const combined = [single, multi].filter(Boolean).join(',');
  return Array.from(
    new Set(
      combined
        .split(',')
        .map((k) => k.trim())
        .filter(Boolean)
    )
  );
}

function isKeyFatalError(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err);
  const lower = msg.toLowerCase();
  return (
    msg.includes('401') ||
    msg.includes('402') ||
    msg.includes('403') ||
    lower.includes('invalid_api_key') ||
    lower.includes('invalid api key') ||
    lower.includes('incorrect api key') ||
    lower.includes('payment') ||
    lower.includes('billing') ||
    lower.includes('insufficient balance') ||
    lower.includes('more credits')
  );
}

function isKeyRateLimitError(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err);
  const lower = msg.toLowerCase();
  return (
    msg.includes('429') ||
    lower.includes('rate limit') ||
    lower.includes('rate_limit') ||
    lower.includes('quota') ||
    lower.includes('resource_exhausted') ||
    lower.includes('too many requests')
  );
}

const JSON_CONTRACT_HINT = `
Return ONLY valid JSON matching this exact structure (no markdown fences, no commentary):
{
  "detectedDomain": "string",
  "engagementType": "FIXED_PROJECT | RETAINER_ONGOING | HOURLY_ADVISORY",
  "isValidBrief": true,
  "nonBriefReason": "string or null",
  "activeLenses": [
    { "id": "UPPER_SNAKE", "roleTitle": "string", "shortTitle": "string", "focusSummary": "string", "isRoadblocker": false }
  ],
  "auditItems": [
    {
      "dimension": "DELIVERABLES | SCOPE | CLIENT_INPUTS | STYLE_DIRECTION | TIMELINE | BUDGET | CONSTRAINTS | DONE_CRITERIA",
      "lensId": "must match activeLenses[].id",
      "exactQuote": "verbatim substring from client request OR null",
      "status": "CONFIRMED | UNCLEAR | MISSING | NOT_APPLICABLE",
      "finding": "string",
      "roadblockImpact": "string (required when UNCLEAR or MISSING)",
      "briefFieldValue": "confirmed value OR 'To be confirmed'"
    }
  ],
  "roadblockers": [
    { "title": "string", "severity": "HIGH | MEDIUM", "blockedLensIds": ["string"], "whyItStallsWork": "string", "unblockingQuestionId": "q1" }
  ],
  "questions": [
    { "id": "q1", "priority": "P1 | P2 | P3", "question": "string", "whyItMatters": "string", "lensIds": ["string"], "unlocksPhase": "string" }
  ],
  "projectPlan": [
    { "id": "t1", "title": "string", "phase": "string", "lensIds": ["string"], "status": "READY | BLOCKED", "blockedByQuestionId": "q1 or null" }
  ],
  "brief": {
    "projectTitle": "string",
    "summary": "string",
    "deliverables": [{ "id": "d1", "label": "string", "confirmed": true, "exactQuote": "string or null" }],
    "timeline": "string",
    "budgetOrTier": "string",
    "constraintsOrFormats": "string",
    "signOffOwner": "string"
  },
  "vagueTerms": [{ "phrase": "verbatim phrase", "reason": "string", "lensId": "string" }]
}`;

export interface FailoverOptions {
  schema?: Schema;
  jsonHint?: string;
  userContent?: string;
}

async function tryGemini(
  apiKey: string,
  model: string,
  systemInstruction: string,
  userContent: string,
  schema: Schema,
  timeoutMs = 24000
): Promise<Record<string, unknown>> {
  const ai = new GoogleGenAI({ apiKey });
  const timeoutPromise = new Promise<never>((_, reject) =>
    setTimeout(() => reject(new Error(`Gemini timeout after ${Math.round(timeoutMs / 1000)}s`)), timeoutMs)
  );
  const response = await Promise.race([
    ai.models.generateContent({
      model,
      contents: userContent,
      config: {
        systemInstruction,
        responseMimeType: 'application/json',
        responseSchema: schema,
        temperature: 0,
      },
    }),
    timeoutPromise,
  ]);

  if (!response.text) {
    throw new Error('Empty response from Gemini.');
  }
  return JSON.parse(response.text) as Record<string, unknown>;
}

async function tryOpenAICompatible(params: {
  providerName: string;
  baseUrl: string;
  apiKey: string;
  model: string;
  systemInstruction: string;
  userContent: string;
  jsonHint: string;
  extraHeaders?: Record<string, string>;
  timeoutMs?: number;
}): Promise<Record<string, unknown>> {
  const {
    providerName,
    baseUrl,
    apiKey,
    model,
    systemInstruction,
    userContent,
    jsonHint,
    extraHeaders,
    timeoutMs = 22000,
  } = params;
  const res = await fetch(baseUrl, {
    method: 'POST',
    signal: AbortSignal.timeout(timeoutMs),
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${apiKey}`,
      ...extraHeaders,
    },
    body: JSON.stringify({
      model,
      temperature: 0,
      max_tokens: 4096,
      response_format: { type: 'json_object' },
      messages: [
        { role: 'system', content: `${systemInstruction}\n\n${jsonHint}` },
        { role: 'user', content: userContent },
      ],
    }),
  });

  const payload = (await res.json()) as {
    choices?: Array<{ message?: { content?: string } }>;
    error?: { message?: string; code?: string };
  };

  if (!res.ok) {
    throw new Error(`${providerName} ${res.status}: ${payload.error?.message || res.statusText}`);
  }

  const content = payload.choices?.[0]?.message?.content;
  if (!content) {
    throw new Error(`Empty response from ${providerName}.`);
  }
  return JSON.parse(content) as Record<string, unknown>;
}

export function hasAnyConfiguredProvider(): boolean {
  const geminiKeys = parseKeys(process.env.GEMINI_API_KEY, process.env.GEMINI_API_KEYS);
  const groqKeys = parseKeys(process.env.GROQ_API_KEY, process.env.GROQ_API_KEYS);
  const sambanovaKeys = parseKeys(process.env.SAMBANOVA_API_KEY, process.env.SAMBANOVA_API_KEYS);
  const nvidiaKeys = parseKeys(process.env.NVIDIA_API_KEY, process.env.NVIDIA_API_KEYS);
  const openrouterKeys = parseKeys(process.env.OPENROUTER_API_KEY, process.env.OPENROUTER_API_KEYS);
  const hfKeys = parseKeys(process.env.HUGGINGFACE_API_KEY, process.env.HUGGINGFACE_API_KEYS);
  const mistralKeys = parseKeys(process.env.MISTRAL_API_KEY, process.env.MISTRAL_API_KEYS);
  const deepseekKeys = parseKeys(process.env.DEEPSEEK_API_KEY, process.env.DEEPSEEK_API_KEYS);
  return (
    geminiKeys.length > 0 ||
    groqKeys.length > 0 ||
    sambanovaKeys.length > 0 ||
    nvidiaKeys.length > 0 ||
    openrouterKeys.length > 0 ||
    hfKeys.length > 0 ||
    mistralKeys.length > 0 ||
    deepseekKeys.length > 0
  );
}

export async function runWithMultiProviderFailover(
  preference: ProviderPreference,
  systemInstruction: string,
  rawRequest: string,
  options?: FailoverOptions
): Promise<ProviderResult> {
  const schema = options?.schema ?? ANALYSIS_RESPONSE_SCHEMA;
  const jsonHint = options?.jsonHint ?? JSON_CONTRACT_HINT;
  const userContent = options?.userContent ?? `Analyze this client inquiry:\n\n"""\n${rawRequest}\n"""`;
  const keysByProvider: Record<ProviderId, string[]> = {
    gemini: parseKeys(process.env.GEMINI_API_KEY, process.env.GEMINI_API_KEYS),
    groq: parseKeys(process.env.GROQ_API_KEY, process.env.GROQ_API_KEYS),
    sambanova: parseKeys(process.env.SAMBANOVA_API_KEY, process.env.SAMBANOVA_API_KEYS),
    nvidia: parseKeys(process.env.NVIDIA_API_KEY, process.env.NVIDIA_API_KEYS),
    openrouter: parseKeys(process.env.OPENROUTER_API_KEY, process.env.OPENROUTER_API_KEYS),
    huggingface: parseKeys(process.env.HUGGINGFACE_API_KEY, process.env.HUGGINGFACE_API_KEYS),
    mistral: parseKeys(process.env.MISTRAL_API_KEY, process.env.MISTRAL_API_KEYS),
    deepseek: parseKeys(process.env.DEEPSEEK_API_KEY, process.env.DEEPSEEK_API_KEYS),
  };

  const preferredGeminiModel = preference.startsWith('gemini:')
    ? preference.slice('gemini:'.length).trim()
    : '';
  const effectivePreference: 'auto' | ProviderId = preference.startsWith('gemini:')
    ? 'gemini'
    : (preference as 'auto' | ProviderId);

  const modelsByProvider: Record<ProviderId, string[]> = {
    gemini: Array.from(
      new Set(
        [
          preferredGeminiModel,
          process.env.GEMINI_MODEL?.trim() || 'gemini-3.8-flash',
          ...GEMINI_MODELS,
        ].filter(Boolean)
      )
    ),
    groq: Array.from(
      new Set([
        process.env.GROQ_MODEL?.trim() || 'openai/gpt-oss-120b',
        'openai/gpt-oss-120b',
        'llama-3.3-70b-versatile',
        'llama-3.1-8b-instant',
      ])
    ),
    sambanova: Array.from(
      new Set([
        process.env.SAMBANOVA_MODEL?.trim() || 'Meta-Llama-3.3-70B-Instruct',
        'Meta-Llama-3.3-70B-Instruct',
        'Meta-Llama-3.1-8B-Instruct',
      ])
    ),
    nvidia: Array.from(
      new Set([
        process.env.NVIDIA_MODEL?.trim() || 'meta/llama-3.3-70b-instruct',
        'meta/llama-3.3-70b-instruct',
        'qwen/qwen2.5-72b-instruct',
      ])
    ),
    openrouter: Array.from(
      new Set([
        process.env.OPENROUTER_MODEL?.trim() || 'openai/gpt-4o',
        'openai/gpt-4o',
        'openai/gpt-4o-mini',
        'meta-llama/llama-3.3-70b-instruct:free',
      ])
    ),
    huggingface: Array.from(
      new Set([
        process.env.HUGGINGFACE_MODEL?.trim() || 'meta-llama/Llama-3.3-70B-Instruct',
        'meta-llama/Llama-3.3-70B-Instruct',
        'Qwen/Qwen2.5-72B-Instruct',
      ])
    ),
    mistral: Array.from(
      new Set([
        process.env.MISTRAL_MODEL?.trim() || 'mistral-small-latest',
        'mistral-small-latest',
        'open-mistral-nemo',
      ])
    ),
    deepseek: Array.from(
      new Set([
        process.env.DEEPSEEK_MODEL?.trim() || 'deepseek-chat',
        'deepseek-chat',
        'deepseek-reasoner',
      ])
    ),
  };

  const defaultOrder: ProviderId[] = [
    'groq',
    'gemini',
    'nvidia',
    'openrouter',
    'huggingface',
    'mistral',
    'deepseek',
    'sambanova',
  ];
  const providerOrder: ProviderId[] =
    effectivePreference === 'auto'
      ? defaultOrder
      : [effectivePreference, ...defaultOrder.filter((p) => p !== effectivePreference)];

  let lastError: unknown;
  const deadline = Date.now() + 46000;

  for (const provider of providerOrder) {
    const keys = keysByProvider[provider];
    const models = modelsByProvider[provider];
    const skippedKeys = new Set<string>();

    for (const model of models) {
      if (skippedKeys.size >= keys.length) break;

      for (const key of keys) {
        if (skippedKeys.has(key)) continue;

        const remaining = deadline - Date.now();
        if (remaining <= 2000) {
          throw lastError instanceof Error
            ? lastError
            : new Error('AI providers timed out before completing.');
        }

        try {
          let parsed: Record<string, unknown>;
          if (provider === 'gemini') {
            parsed = await tryGemini(
              key,
              model,
              systemInstruction,
              userContent,
              schema,
              Math.min(24000, remaining)
            );
          } else if (provider === 'groq') {
            parsed = await tryOpenAICompatible({
              providerName: 'Groq',
              baseUrl: 'https://api.groq.com/openai/v1/chat/completions',
              apiKey: key,
              model,
              systemInstruction,
              userContent,
              jsonHint,
              timeoutMs: Math.min(22000, remaining),
            });
          } else if (provider === 'sambanova') {
            parsed = await tryOpenAICompatible({
              providerName: 'SambaNova',
              baseUrl: 'https://api.sambanova.ai/v1/chat/completions',
              apiKey: key,
              model,
              systemInstruction,
              userContent,
              jsonHint,
              timeoutMs: Math.min(22000, remaining),
            });
          } else if (provider === 'nvidia') {
            parsed = await tryOpenAICompatible({
              providerName: 'NVIDIA',
              baseUrl: 'https://integrate.api.nvidia.com/v1/chat/completions',
              apiKey: key,
              model,
              systemInstruction,
              userContent,
              jsonHint,
              timeoutMs: Math.min(22000, remaining),
            });
          } else if (provider === 'openrouter') {
            parsed = await tryOpenAICompatible({
              providerName: 'OpenRouter',
              baseUrl: 'https://openrouter.ai/api/v1/chat/completions',
              apiKey: key,
              model,
              systemInstruction,
              userContent,
              jsonHint,
              extraHeaders: { 'X-Title': 'BriefReady' },
              timeoutMs: Math.min(22000, remaining),
            });
          } else if (provider === 'huggingface') {
            parsed = await tryOpenAICompatible({
              providerName: 'HuggingFace',
              baseUrl: 'https://router.huggingface.co/v1/chat/completions',
              apiKey: key,
              model,
              systemInstruction,
              userContent,
              jsonHint,
              timeoutMs: Math.min(22000, remaining),
            });
          } else if (provider === 'mistral') {
            parsed = await tryOpenAICompatible({
              providerName: 'Mistral',
              baseUrl: 'https://api.mistral.ai/v1/chat/completions',
              apiKey: key,
              model,
              systemInstruction,
              userContent,
              jsonHint,
              timeoutMs: Math.min(22000, remaining),
            });
          } else {
            parsed = await tryOpenAICompatible({
              providerName: 'DeepSeek',
              baseUrl: 'https://api.deepseek.com/v1/chat/completions',
              apiKey: key,
              model,
              systemInstruction,
              userContent,
              jsonHint,
              timeoutMs: Math.min(22000, remaining),
            });
          }

          if (!options?.schema) {
            const hasLenses = Array.isArray(parsed.activeLenses) && parsed.activeLenses.length > 0;
            const hasAuditItems = Array.isArray(parsed.auditItems) && parsed.auditItems.length > 0;
            if (!hasLenses || !hasAuditItems) {
              throw new Error('Incomplete analysis JSON (missing activeLenses or auditItems).');
            }
          }

          return { parsed, model, provider };
        } catch (err) {
          lastError = err;
          const msg = err instanceof Error ? err.message : String(err);
          const lower = msg.toLowerCase();
          if (isKeyFatalError(err) || isKeyRateLimitError(err)) {
            skippedKeys.add(key);
            console.warn(`[${provider}/${model}] key/quota failed (${msg.slice(0, 160)}), rotating to next key...`);
            continue;
          }
          if (msg.includes('404') || lower.includes('not found')) {
            console.warn(`[${provider}/${model}] model unavailable (${msg.slice(0, 160)}), trying next model...`);
            break;
          }
          console.warn(`[${provider}/${model}] unavailable (${msg.slice(0, 160)}), failing over...`);
          continue;
        }
      }
    }
  }

  throw lastError ?? new Error('No configured AI provider succeeded.');
}
