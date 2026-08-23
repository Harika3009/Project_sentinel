const OLLAMA_URL =
  process.env.NEXT_PUBLIC_OLLAMA_URL || 'http://localhost:11434';

export const OLLAMA_MODEL =
  process.env.NEXT_PUBLIC_OLLAMA_MODEL || 'qwen2.5-coder:7b';

export async function checkBrowserOllama(): Promise<boolean> {
  try {
    const response = await fetch(`${OLLAMA_URL}/api/tags`, {
      method: 'GET',
      cache: 'no-store',
    });

    return response.ok;
  } catch {
    return false;
  }
}

export async function generateWithBrowserOllama(
  prompt: string,
  systemPrompt?: string
): Promise<string> {
  const fullPrompt = systemPrompt
    ? `[SYSTEM]\n${systemPrompt}\n\n[USER]\n${prompt}`
    : prompt;

  const response = await fetch(`${OLLAMA_URL}/api/generate`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      model: OLLAMA_MODEL,
      prompt: fullPrompt,
      stream: false,
    }),
  });

  if (!response.ok) {
    throw new Error(
      `Ollama error: ${response.status} ${response.statusText}`
    );
  }

  const data = await response.json();

  return data.response || '';
}