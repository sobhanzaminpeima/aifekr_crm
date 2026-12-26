import { sensitive } from '../team/recorder';
import topics from './public-questions.json' with { type: 'json' };
import { z } from 'zod';

export const provider = z.enum(['local', 'compatible', 'anthropic']);
export const region = z.enum(['iran', 'international']);
export const routeSchema = z.strictObject({
  provider,
  model: z.string().regex(/^[a-zA-Z0-9._-]{1,90}$/),
  regions: z.array(region),
  source: z.string().trim().min(1).max(240),
  address: z.string().max(250),
  enabled: z.boolean(),
  timeout: z.int().min(10).max(30000),
  price: z.int().nonnegative().max(1000000),
  maxTokens: z.int().min(1).max(8192),
});
export type Route = z.infer<typeof routeSchema>;
export type Region = z.infer<typeof region>;
type Provider = z.infer<typeof provider>;
export type Deployment = Readonly<
  Partial<Record<Provider, { regions: readonly Region[]; address: string; key?: string }>>
>;
export const endpoints = {
  local: 'local://deterministic',
  compatible: 'https://api.openai.com/v1/chat/completions',
  anthropic: 'https://api.anthropic.com/v1/messages',
};
export const localRoute: Route = {
  provider: 'local',
  model: 'rules-v1',
  address: endpoints.local,
  source: 'Local test model',
  regions: ['iran', 'international'],
  enabled: true,
  timeout: 500,
  price: 0,
  maxTokens: 512,
};
export const offline: Deployment = {
  local: { address: endpoints.local, regions: ['iran', 'international'] },
};
export type Request = {
  businessRegion: Region;
  visitorRegion: Region | null;
  prompt: string;
  budget: number;
  stopped: boolean;
};
export type Result =
  | { ok: true; text: string; tokens: number; cost: number; model: string; elapsed: number }
  | { ok: false; reason: 'stopped' | 'budget' | 'region' | 'provider'; handover: true };
export type Call = (url: string, init: RequestInit) => Promise<Response>;
function permitted(route: Route, req: Request, env: Deployment) {
  const entry = env[route.provider];
  if (
    !route.enabled ||
    !entry ||
    !req.visitorRegion ||
    !region.safeParse(req.businessRegion).success ||
    !region.safeParse(req.visitorRegion).success
  )
    return false;
  if (route.address !== entry.address || route.address !== endpoints[route.provider]) return false;
  for (const r of [req.businessRegion, req.visitorRegion]) {
    if (!entry.regions.includes(r) || !route.regions.includes(r)) return false;
    // No gateway aliases or remote destinations for a restricted region.
    if (r === 'iran' && route.provider !== 'local') return false;
  }
  return route.provider === 'local' || !!entry.key;
}
const answer = z.string().trim().min(1).max(16000);
const count = z.int().nonnegative().max(10000000);
async function remote(route: Route, key: string, prompt: string, call: Call) {
  const anthropic = route.provider === 'anthropic';
  const headers: Record<string, string> = { 'content-type': 'application/json' };
  if (anthropic) {
    headers['x-api-key'] = key;
    headers['anthropic-version'] = '2023-06-01';
  } else headers.authorization = 'Bearer ' + key;
  const response = await call(route.address, {
    method: 'POST',
    headers,
    redirect: 'error',
    signal: AbortSignal.timeout(route.timeout),
    body: JSON.stringify({
      model: route.model,
      messages: [{ role: 'user', content: prompt }],
      ...(anthropic ? { max_tokens: route.maxTokens } : { max_completion_tokens: route.maxTokens }),
    }),
  });
  if (!response.ok) throw Error('model.failed');
  const value: unknown = await response.json();
  if (anthropic) {
    const { content, usage } = z
      .object({
        content: z.array(z.object({ type: z.literal('text'), text: answer })).length(1),
        usage: z.object({ input_tokens: count, output_tokens: count }),
      })
      .parse(value);
    return { text: content[0]!.text, tokens: usage.input_tokens + usage.output_tokens };
  }
  const { choices, usage } = z
    .object({
      choices: z.array(z.object({ message: z.object({ content: answer }) })).length(1),
      usage: z.object({ total_tokens: count }),
    })
    .parse(value);
  return { text: choices[0]!.message.content, tokens: usage.total_tokens };
}
export function gateway(env: Deployment, call: Call = fetch) {
  async function generate(req: Request, routes: readonly Route[]): Promise<Result> {
    const start = Date.now();
    if (req.stopped) return { ok: false, reason: 'stopped', handover: true };
    if (
      !Number.isSafeInteger(req.budget) ||
      req.budget <= 0 ||
      !req.prompt.trim() ||
      req.prompt.length > 8000
    )
      return { ok: false, reason: 'budget', handover: true };
    let reason: 'region' | 'budget' | 'provider' = 'region';
    let remaining = req.budget;
    for (const raw of routes.slice(0, 3)) {
      const route = routeSchema.safeParse(raw).data;
      if (!route || !permitted(route, req, env)) continue;
      const upper = (Buffer.byteLength(req.prompt) + route.maxTokens + 64) * route.price;
      if (upper > remaining) {
        reason = 'budget';
        continue;
      }
      remaining -= upper;
      try {
        const { text, tokens } =
          route.provider === 'local'
            ? {
                text:
                  !sensitive(req.prompt) && topics.some((term) => req.prompt.includes(term))
                    ? 'lookup'
                    : 'handover',
                tokens: 1,
              }
            : await remote(route, env[route.provider]!.key!, req.prompt, call);
        if (tokens * route.price > upper) return { ok: false, reason: 'budget', handover: true };
        return {
          ok: true,
          text,
          tokens,
          cost: tokens * route.price,
          model: route.model,
          elapsed: Date.now() - start,
        };
      } catch {
        reason = 'provider';
      }
    }
    return { ok: false, reason, handover: true };
  }
  return {
    generate,
    async *stream(req: Request, routes: readonly Route[]) {
      yield await generate(req, routes);
    },
  };
}
