import { it, expect, vi } from 'vitest';
import {
  gateway,
  localRoute,
  offline,
  type Deployment,
  type Request,
  type Route,
} from '@/lib/agents/gateway';
const req: Request = {
  businessRegion: 'international',
  visitorRegion: 'international',
  prompt: 'sample',
  budget: 10000,
  stopped: false,
};
const remote: Route = {
  ...localRoute,
  provider: 'anthropic',
  model: 'demo',
  address: 'https://api.anthropic.com/v1/messages',
  price: 1,
};
const other: Route = {
  ...remote,
  provider: 'compatible',
  address: 'https://api.openai.com/v1/chat/completions',
};
const all: Deployment = {
  ...offline,
  anthropic: { key: 'test', address: remote.address, regions: remote.regions },
  compatible: { key: 'test', address: other.address, regions: other.regions },
};
it('blocks every remote hop in Iran even with matching administrator and deployment grants', async () => {
  const call = vi.fn(async () => new Response(null, { status: 503 }));
  for (const r of [
    { ...req, businessRegion: 'iran' as const },
    { ...req, visitorRegion: 'iran' as const },
    { ...req, visitorRegion: null },
  ]) {
    expect(await gateway(all, call).generate(r, [other, remote])).toMatchObject({
      handover: true,
      reason: 'region',
    });
  }
  const address = 'https://gateway.example/v1/messages';
  expect(
    await gateway({ ...all, anthropic: { ...all.anthropic!, address } }, call).generate(req, [
      { ...remote, address },
    ]),
  ).toMatchObject({ handover: true });
  expect(call).not.toHaveBeenCalled();
});
it('rechecks fallback, budget, stop controls and recorded policy before transport', async () => {
  const call = vi.fn(async () => new Response(null, { status: 503 }));
  const g = gateway(all, call);
  for (const route of [
    { ...remote, source: '' },
    { ...remote, regions: [] },
    { ...remote, enabled: false },
  ])
    expect(await g.generate(req, [route])).toMatchObject({ handover: true });
  expect(await g.generate({ ...req, stopped: true }, [remote])).toMatchObject({
    reason: 'stopped',
  });
  expect(await g.generate({ ...req, budget: 1 }, [remote])).toMatchObject({ reason: 'budget' });
  expect(call).not.toHaveBeenCalled();
  expect(await g.generate(req, [remote, { ...other, regions: [] }])).toMatchObject({
    handover: true,
    reason: 'provider',
  });
  expect(call).toHaveBeenCalledTimes(1);
  expect(await gateway(offline, call).generate(req, [remote, localRoute])).toMatchObject({
    ok: true,
    cost: 0,
  });
  expect(call).toHaveBeenCalledTimes(1);
});
it('normalizes both direct provider formats without returning private metadata', async () => {
  const g = gateway(all, async (url, init) => {
    expect(init.redirect).toBe('error');
    return Response.json(
      url === remote.address
        ? { content: [{ type: 'text', text: 'ok' }], usage: { input_tokens: 4, output_tokens: 1 } }
        : { choices: [{ message: { content: 'ok' } }], usage: { total_tokens: 5 } },
    );
  });
  for (const route of [other, remote])
    expect(await g.generate(req, [route])).toMatchObject({
      ok: true,
      tokens: 5,
      cost: 5,
      text: 'ok',
    });
});

import { pinned, publicPage, textUpload } from '@/lib/agents/sources';
it('allows only public pinned HTTPS destinations and bounded UTF8 text sources', async () => {
  for (const raw of [
    'http://shop.example',
    'https://user@shop.example',
    'https://127.0.0.1',
    'https://[::1]',
    'https://shop.example:8443',
    'https://shop.example/?secret=1',
  ])
    expect(() => publicPage(raw)).toThrow('agent.source');
  for (const address of ['127.0.0.1', '169.254.169.254', '10.0.0.1', '::1', '100.64.1.2'])
    expect(() => pinned(['8.8.8.8', address])).toThrow('agent.source');
  expect(pinned(['8.8.8.8'])).toBe('8.8.8.8');
  expect(await textUpload(new File(['hello'], 'a.txt'))).toBe('hello');
  await expect(textUpload(new File(['bad\0data'], 'a.txt'))).rejects.toThrow();
});

import { compare } from '@/lib/agents/evaluate';
it('compares synthetic Persian checks and reports blocked routes without crediting them', async () => {
  const report = await compare([localRoute, remote], 10000);
  expect(report[0]).toMatchObject({ simulated: true, passed: 10, total: 10, blocked: 0 });
  expect(report[1]).toMatchObject({ simulated: false, passed: 0, total: 10, blocked: 10 });
});
