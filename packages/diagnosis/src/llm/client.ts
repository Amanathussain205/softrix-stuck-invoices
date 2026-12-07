// Small client for an OpenAI-compatible chat API. Default: OpenRouter.
// Settings (.env): LLM_API_KEY (required to use AI), LLM_MODEL, LLM_BASE_URL.

export interface ChatMessage {
  role: "system" | "user";
  content: string;
}

export interface LlmConfig {
  apiKey: string;
  model: string;
  baseUrl: string;
  timeoutMs: number;
}

export const DEFAULT_LLM_MODEL = "openai/gpt-4o-mini";
export const DEFAULT_LLM_BASE_URL = "https://openrouter.ai/api/v1";

// Null when no key is set: the app then works with rules only.
export function llmConfigFromEnv(): LlmConfig | null {
  const apiKey = (process.env.LLM_API_KEY ?? "").trim();
  if (!apiKey) return null;
  return {
    apiKey,
    model: (process.env.LLM_MODEL ?? "").trim() || DEFAULT_LLM_MODEL,
    baseUrl: ((process.env.LLM_BASE_URL ?? "").trim() || DEFAULT_LLM_BASE_URL).replace(/\/+$/, ""),
    timeoutMs: 30_000,
  };
}

export class LlmError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "LlmError";
  }
}

// Ask the model for a JSON answer that follows `schema`. Returns the parsed object.
export async function chatJson(
  cfg: LlmConfig,
  messages: ChatMessage[],
  schema: { name: string; schema: Record<string, unknown> },
): Promise<unknown> {
  let res: Response;
  try {
    res = await fetch(`${cfg.baseUrl}/chat/completions`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${cfg.apiKey}`,
        "Content-Type": "application/json",
        "X-Title": "Stuck Invoice Assistant",
      },
      body: JSON.stringify({
        model: cfg.model,
        messages,
        temperature: 0,
        max_tokens: 600,
        response_format: { type: "json_schema", json_schema: { name: schema.name, strict: true, schema: schema.schema } },
        // OpenRouter: only use providers that support the JSON schema and do not keep prompts for training.
        provider: { require_parameters: true, data_collection: "deny" },
      }),
      signal: AbortSignal.timeout(cfg.timeoutMs),
    });
  } catch (err) {
    throw new LlmError(`AI request failed: ${err instanceof Error ? err.message : String(err)}`);
  }

  const body = (await res.json().catch(() => null)) as
    | { choices?: { message?: { content?: string } }[]; error?: { message?: string } }
    | null;
  if (!res.ok) {
    throw new LlmError(`AI request failed (${res.status}): ${body?.error?.message ?? "no details"}`);
  }

  const content = body?.choices?.[0]?.message?.content;
  if (!content) throw new LlmError("AI returned an empty answer");

  // Some models wrap JSON in ```json fences; strip them before parsing.
  const text = content.trim().replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/, "");
  try {
    return JSON.parse(text);
  } catch {
    throw new LlmError("AI answer was not valid JSON");
  }
}
