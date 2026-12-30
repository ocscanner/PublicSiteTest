import assert from 'node:assert/strict';
import { test } from 'node:test';
import { onRequestGet } from '../functions/breaking.json.js';
import { toBreaking } from '../lib/cms.js';

test('public breaking route carries corrections and old answers remain identical', async (t) => {
  const timestamp = '2026-12-29T20:00:00.000Z';
  const original = { text: 'Fixture notice', url: '/live', kind: 'ALERT' };
  let items = [original];
  t.mock.method(globalThis, 'fetch', async url =>
    Response.json(String(url).endsWith('/banner') ? { banner: null } : { items }));
  const get = async () => {
    const res = await onRequestGet({ request: new Request('https://ocscanner.media/breaking.json'), env: {} });
    assert.equal(res.status, 200);
    return res.json();
  };
  assert.deepEqual((await get()).ticker, [{ text: 'Fixture notice', url: '/live', alert: true }]);
  const note = 'Time clarified <b>not markup</b>';
  items = [{ ...original, correctionNote: note, correctedAt: timestamp }];
  assert.deepEqual((await get()).ticker, [{ text: 'Fixture notice', url: '/live', alert: true, correctionNote: note, correctedAt: timestamp }]);
  items = [{ ...original, correctionNote: null, correctedAt: null }];
  assert.deepEqual((await get()).ticker, [{ text: 'Fixture notice', url: '/live', alert: true }]);
});

test('malformed or oversize correction fields are cleaned independently of ticker line', () => {
  const original = { text: 'Fixture line', kind: 'INFO' };
  const get = (line) => toBreaking({ banner: null }, { items: [line] }).ticker[0];
  assert.deepEqual(get({ ...original, correctionNote: 7 }), { text: 'Fixture line', url: '', alert: false });
  const item = get({ ...original, correctionNote: ' x' + 'y'.repeat(300), correctedAt: 7 });
  assert.equal(item.correctionNote.length, 200);
  assert.equal(item.correctedAt, null);
});
