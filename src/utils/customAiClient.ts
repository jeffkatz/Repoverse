import type { AiSettings } from '../types/repoverse.ts';

export async function callCustomLocalAiEndpoint(
  settings: AiSettings,
  systemPrompt: string,
  userPrompt: string
): Promise<string> {
  if (settings.provider !== 'custom' || !settings.customEndpoint) {
    throw new Error('Custom AI endpoint is not configured.');
  }

  let parsed: URL;
  try {
    parsed = new URL(settings.customEndpoint.trim());
  } catch {
    throw new Error('Invalid custom AI endpoint URL.');
  }

  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new Error('Custom AI endpoint must use http:// or https://.');
  }

  const base = parsed.toString().replace(/\/+$/, '');
  const endpoint = base.endsWith('/chat/completions')
    ? base
    : `${base}/chat/completions`;

  const response = await fetch(endpoint, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      model: settings.customModel || 'llama3.2',
      messages: [
        { role: 'system', content: systemPrompt },
        { role: 'user', content: userPrompt },
      ],
      temperature: 0.3,
    }),
  });

  if (!response.ok) {
    throw new Error(`Local/custom endpoint returned HTTP ${response.status}.`);
  }
  const data = await response.json();
  const content = data?.choices?.[0]?.message?.content;
  if (typeof content !== 'string' || !content.trim()) {
    throw new Error('Empty response from custom AI endpoint.');
  }
  return content;
}
