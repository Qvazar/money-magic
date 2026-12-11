import type { Provider, Settings } from './db';

export function googleToken(s: Settings, now = Date.now()): string | null {
  const t = s.google.token;
  return t && t.expiresAt > now ? t.accessToken : null;
}

export function hasKey(s: Settings): boolean {
  if (s.provider === 'gemini' && googleToken(s)) return true;
  return s.keys[s.provider].trim().length > 0;
}

async function post(url: string, headers: Record<string, string>, body: unknown): Promise<any> {
  const res = await fetch(url, { method: 'POST', headers: { 'content-type': 'application/json', ...headers }, body: JSON.stringify(body) });
  if (!res.ok) {
    const t = await res.text().catch(() => '');
    throw new Error(`AI-fejl (${res.status}): ${t.slice(0, 300)}`);
  }
  return res.json();
}

const callers: Record<Provider, (s: Settings, system: string, user: string) => Promise<string>> = {
  async openai(s, system, user) {
    const j = await post(
      'https://api.openai.com/v1/chat/completions',
      { authorization: `Bearer ${s.keys.openai}` },
      {
        model: s.models.openai,
        messages: [
          { role: 'system', content: system },
          { role: 'user', content: user },
        ],
        response_format: { type: 'json_object' },
      },
    );
    return j.choices[0].message.content;
  },
  async gemini(s, system, user) {
    const j = await post(
      `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(s.models.gemini)}:generateContent`,
      { [googleToken(s) ? 'authorization' : 'x-goog-api-key']: googleToken(s) ? `Bearer ${googleToken(s)}` : s.keys.gemini },
      {
        systemInstruction: { parts: [{ text: system }] },
        contents: [{ role: 'user', parts: [{ text: user }] }],
        generationConfig: { responseMimeType: 'application/json' },
      },
    );
    return j.candidates[0].content.parts[0].text;
  },
  async claude(s, system, user) {
    const j = await post(
      'https://api.anthropic.com/v1/messages',
      {
        'x-api-key': s.keys.claude,
        'anthropic-version': '2023-06-01',
        'anthropic-dangerous-direct-browser-access': 'true',
      },
      { model: s.models.claude, max_tokens: 8192, system, messages: [{ role: 'user', content: user }] },
    );
    return j.content[0].text;
  },
};

export function extractJson(text: string): any {
  const t = text.trim();
  try {
    return JSON.parse(t);
  } catch {
    const a = t.indexOf('{');
    const b = t.lastIndexOf('}');
    if (a >= 0 && b > a) return JSON.parse(t.slice(a, b + 1));
    throw new Error('AI returnerede ikke gyldig JSON.');
  }
}

export async function askJson(s: Settings, system: string, user: string): Promise<any> {
  if (!hasKey(s)) throw new Error('Log ind eller indtast en AI-nøgle under Indstillinger.');
  return extractJson(await callers[s.provider](s, system, user));
}
