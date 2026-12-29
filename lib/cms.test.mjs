// Run with: node --test lib/cms.test.mjs   (no packages needed; lib/ is never deployed as files)
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { cmsBreaking, safeLink, toBreaking } from './cms.js';

test('only https links and pages on this site are kept', () => {
  for (const ok of ['https://ocfa.org/a', '/live', '/post?p=brush-fire']) assert.equal(safeLink(ok), ok);
  for (const bad of ['http://a.com', '//a.com', '/\\a.com', 'javascript:alert(1)', 'live', '', null, 4]) assert.equal(safeLink(bad), '');
});

test('unknown levels, empty lines and bad links are cleaned up', () => {
  const out = toBreaking(
    { banner: { headline: ' Evacuation order ', level: 'HUGE', body: null, url: 'javascript:1', updatedAt: 't' } },
    { items: [{ text: 'Road closed', url: '/live', kind: 'ALERT' }, { text: '  ' }, null] },
  );
  assert.deepEqual(out.banner, { level: 'INFO', headline: 'Evacuation order', body: '', url: '', updatedAt: 't' });
  assert.deepEqual(out.ticker, [{ text: 'Road closed', url: '/live', alert: true }]);
  assert.deepEqual(toBreaking({ banner: null }, { items: [] }), { banner: null, ticker: [] });
});

test('a failed or odd answer is an error, never "no emergency"', async (t) => {
  const answers = (banner, ticker) => t.mock.method(globalThis, 'fetch', async (url) => (String(url).endsWith('/banner') ? banner : ticker)());
  const json = (body, status = 200) => () => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
  answers(json({ banner: null }), json({ items: [] }));
  assert.deepEqual(await cmsBreaking('https://cc.example'), { banner: null, ticker: [] });
  for (const bad of [json({}, 500), json({}, 404), json({}), () => new Response('<html>')]) {
    answers(bad, json({ items: [] }));
    await assert.rejects(cmsBreaking('https://cc.example'));
  }
});
