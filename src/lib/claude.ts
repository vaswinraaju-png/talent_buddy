export type ModelUsage = {
  inputTokens: number;
  outputTokens: number;
  cacheReadTokens: number;
  cacheWrite5mTokens: number;
  cacheWrite1hTokens: number;
};
export type ModelResult = { text: string } & ModelUsage;

export async function askModel(system: string, prompt: string, maxTokens = 1600): Promise<ModelResult> {
  const key = process.env.ANTHROPIC_API_KEY;
  if (!key) throw new Error("The resume service is not configured yet.");
  const response = await fetch("https://api.anthropic.com/v1/messages", {
    method: "POST",
    headers: { "content-type": "application/json", "x-api-key": key, "anthropic-version": "2023-06-01" },
    body: JSON.stringify({
      model: process.env.AI_MODEL_ID || "claude-sonnet-5-5",
      max_tokens: maxTokens,
      output_config: { effort: "low" },
      thinking: { type: "between_tools" },
      system,
      messages: [{ role: "user", content: prompt }]
    })
  });
  const data = await response.json();
  if (!response.ok) throw new Error("The resume service is temporarily unavailable. Please try again.");
  if (data.stop_reason === "max_tokens") throw new Error("The resume response was too long. Shorten the job description and try again.");
  const usage = data.usage || {};
  const cacheCreation = usage.cache_creation || {};
  return {
    text: (data.content || []).filter((x: any) => x.type === "text").map((x: any) => x.text).join("\n"),
    inputTokens: Number(usage.input_tokens || 0),
    outputTokens: Number(usage.output_tokens || 0),
    cacheReadTokens: Number(usage.cache_read_input_tokens || 0),
    cacheWrite5mTokens: Number(cacheCreation.ephemeral_5m_input_tokens ?? (usage.cache_creation_input_tokens || 0)),
    cacheWrite1hTokens: Number(cacheCreation.ephemeral_1h_input_tokens || 0)
  };
}

export function parseJson<T>(raw: string): T {
  const cleaned = raw.replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/, "").trim();
  return JSON.parse(cleaned) as T;
}
