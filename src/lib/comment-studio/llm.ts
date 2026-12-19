/**
 * 调用 OpenAI 兼容的 /chat/completions 接口。
 * 配置全部来自环境变量（写在服务器的 .env.local 里，不进代码、不进前端）：
 *   LLM_BASE_URL        例如 https://xxx/v1
 *   LLM_API_KEY
 *   LLM_MODEL           主模型，默认 gpt-6.2-sol
 *   LLM_FALLBACK_MODEL  可选，主模型失败时改用
 *   LLM_TIMEOUT_MS      可选，单次请求超时，默认 120000
 *   LLM_JSON_MODE       可选，设为 off 时不发 response_format（有些通道如 Gemini 不支持），默认开
 *   LLM_MAX_TOKENS      可选，单次最多输出多少 token。Gemini 会先“思考”很久，默认上限不够时正文会是空的，要调大
 *
 * 注意：不要改成 /responses 接口，中转站会在那里注入一大段 Codex 系统提示词。
 */

export type ChatMessage = { role: "system" | "user" | "assistant"; content: string };

export class LlmError extends Error {
  constructor(message: string, readonly retryable: boolean) {
    super(message);
  }
}

export function llmConfigured() {
  return Boolean(process.env.LLM_BASE_URL && process.env.LLM_API_KEY);
}

async function callOnce(model: string, messages: ChatMessage[]) {
  const base = (process.env.LLM_BASE_URL ?? "").replace(/\/+$/, "");
  const key = process.env.LLM_API_KEY ?? "";
  if (!base || !key) throw new LlmError("服务器还没有配置大模型（LLM_BASE_URL / LLM_API_KEY）。", false);

  let res: Response;
  try {
    res = await fetch(`${base}/chat/completions`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${key}` },
      body: JSON.stringify({
        model,
        messages,
        ...(process.env.LLM_JSON_MODE === "off" ? {} : { response_format: { type: "json_object" } }),
        ...(Number(process.env.LLM_MAX_TOKENS) > 0 ? { max_tokens: Number(process.env.LLM_MAX_TOKENS) } : {}),
      }),
      signal: AbortSignal.timeout(Number(process.env.LLM_TIMEOUT_MS) || 120_000),
    });
  } catch (error) {
    const timeout = (error as Error).name === "TimeoutError";
    throw new LlmError(timeout ? "大模型响应超时。" : "连接大模型服务失败。", true);
  }
  if (!res.ok) {
    // 不把上游返回的原文透传给前端，里面可能带有内部信息
    console.error(`[llm] ${model} HTTP ${res.status}: ${(await res.text()).slice(0, 300)}`);
    const retryable = res.status === 429 || res.status >= 500;
    throw new LlmError(
      res.status === 401 || res.status === 403
        ? "大模型密钥无效或没有权限。"
        : res.status === 429
          ? "大模型调用太频繁，请稍后再试。"
          : `大模型服务暂时不可用（${res.status}）。`,
      retryable,
    );
  }
  const data = (await res.json()) as {
    choices?: { message?: { content?: string } }[];
    usage?: { prompt_tokens?: number; completion_tokens?: number };
  };
  const content = data.choices?.[0]?.message?.content ?? "";
  return { content, usage: data.usage ?? null };
}

function parseJson(content: string): unknown {
  try {
    return JSON.parse(content);
  } catch {
    const match = content.match(/\{[\s\S]*\}/);
    if (match) return JSON.parse(match[0]);
    throw new LlmError("大模型返回的内容格式不对。", true);
  }
}

/** 调用一次并解析 JSON。可重试的错误会先重试主模型，再换备用模型。 */
export async function chatJson(messages: ChatMessage[]) {
  const primary = process.env.LLM_MODEL || "gpt-6.2-sol";
  const fallback = process.env.LLM_FALLBACK_MODEL;
  const plan = [primary, primary, ...(fallback && fallback !== primary ? [fallback] : [])];
  let lastError: unknown;
  for (let i = 0; i < plan.length; i += 1) {
    try {
      const { content, usage } = await callOnce(plan[i], messages);
      return { data: parseJson(content), model: plan[i], usage };
    } catch (error) {
      lastError = error;
      if (error instanceof LlmError && !error.retryable) throw error;
      if (i < plan.length - 1) await new Promise((r) => setTimeout(r, 1500 * (i + 1)));
    }
  }
  throw lastError instanceof Error ? lastError : new LlmError("大模型调用失败。", true);
}
