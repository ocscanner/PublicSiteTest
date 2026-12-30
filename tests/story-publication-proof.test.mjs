// Local integration for Pages Functions. Uses Miniflare (workerd), not live services.
// Install miniflare@4.20251125.0 outside the site tree and point NODE_PATH at its node_modules.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import test from 'node:test';

const require = createRequire(import.meta.url);
let miniflarePath;
try { miniflarePath = require.resolve('miniflare'); } catch (error) {
  if (error.code !== 'MODULE_NOT_FOUND') throw error;
}
const Miniflare = miniflarePath ? require(miniflarePath).Miniflare : null;
const read = (path) => readFileSync(new URL('../' + path, import.meta.url), 'utf8');
const preview = 'https://story-proof.ocscanner-media.pages.dev';
const production = 'https://ocscanner.media';
const longSlug = 's'.repeat(121);
const maxSlug = 's'.repeat(180);
const proof = 'a'.repeat(64);
const changedProof = 'b'.repeat(64);

test('public story and preview agree on the published revision in workerd', {
  skip: !Miniflare && 'Install miniflare@4.20251125.0 outside this checkout and set NODE_PATH to run this integration.',
}, async (t) => {
  const worker = `
    import { onRequestGet as story } from './functions/story.json.js';
    import { onRequestGet as post } from './functions/post.js';
    import { onRequestGet as feed } from './functions/feed.xml.js';
    import { toListEntry } from './lib/cms.js';

    let variant = 'original';
    let staticHits = 0;
    const proof = ${JSON.stringify(proof)};
    const changedProof = ${JSON.stringify(changedProof)};
    const longSlug = ${JSON.stringify(longSlug)};
    const maxSlug = ${JSON.stringify(maxSlug)};
    const html = ${JSON.stringify(read('post.html'))};

    globalThis.fetch = async (url) => {
      const u = new URL(url);
      if (!['admin.ocscanner.media', 'staging-admin.ocscanner.media'].includes(u.hostname))
        throw Error('Unexpected fixture origin');
      if (u.pathname === '/api/v1/articles') return Response.json({
        items: [{ slug: longSlug, headline: 'Fixture & friends', publishedAt: '2026-12-18T12:00:00Z', publicationProof: proof }],
        pagination: { totalPages: 1 },
      });
      const slug = u.pathname.split('/').pop();
      if (slug !== longSlug && slug !== maxSlug) return new Response(null, {status: 404});
      return Response.json({ article: {
        slug, headline: 'Fixture & friends', summary: 'Fixture excerpt',
        publishedAt: '2026-12-18T12:00:00Z', updatedAt: '2026-12-18T12:00:00Z',
        bodyHtml: variant === 'changed' ? '<p>Updated body</p>' : '<p>First body</p>',
        publicationProof: variant === 'invalid' ? proof + '\\n' :
          variant === 'changed' ? changedProof : proof,
      } });
    };

    export default { async fetch(request, env) {
      const url = new URL(request.url);
      if (url.pathname === '/fixture') {
        variant = url.searchParams.get('variant') || 'original';
        return Response.json({ staticHits, list: toListEntry('https://admin.ocscanner.media', { publicationProof: proof }) });
      }
      env = { ...env, ASSETS: { async fetch(request) {
        staticHits++;
        return new URL(request.url).pathname === '/posts/Legacy_2026.md'
          ? new Response('---\\ntitle: Legacy story\\n---\\nOlder content')
          : new Response(null, {status: 404});
      } } };
      const context = { request, env, next: () => new Response(html, {
        headers: { 'Content-Type': 'text/html; charset=utf-8' }
      }) };
      return url.pathname === '/story.json' ? story(context) : url.pathname === '/feed.xml' ? feed(context) : post(context);
    } };
  `;
  const mf = new Miniflare({
    modules: [
      { type:'ESModule', path:'test-worker.js', contents:worker },
      ...['functions/post.js', 'functions/story.json.js', 'functions/feed.xml.js', 'lib/cms.js', 'lib/seo.js', 'lib/news.js']
        .map(path => ({ type:'ESModule', path, contents:read(path) })),
    ],
    compatibilityDate:'2025-11-25',
    bindings:{ CMS_STAGING_CANONICAL_ORIGIN: preview },
  });
  t.after(() => mf.dispose());

  const json = (origin, slug) => mf.dispatchFetch(origin + '/story.json?p=' + slug);
  const html = (origin, slug, suffix = '') =>
    mf.dispatchFetch(origin + '/post?p=' + slug + suffix).then(r => r.text());
  const fixture = (variant) => mf.dispatchFetch(preview + '/fixture?variant=' + variant).then(r => r.json());
  const marker = (page) => [...page.matchAll(/<meta name="ocs-publication-proof" content="([a-f0-9]{64})">/g)].map(m => m[1]);
  const canonical = (page) => [...page.matchAll(/<link rel="canonical" href="([^"]+)"/g)].map(m => m[1]);

  for (const slug of [longSlug, maxSlug]) {
    const { story } = await (await json(preview, slug)).json();
    const previewPage = await html(preview, slug, '&v=updated');
    assert.deepEqual([story.slug, story.source, story.bodyHtml], [slug, 'cc', '<p>First body</p>']);
    assert.equal(story.publicationProof, proof);
    assert.deepEqual(marker(previewPage), [proof]);
    assert.deepEqual(canonical(previewPage), [preview + '/post?p=' + slug]);
    assert.match(previewPage, /Fixture &amp; friends/);
    assert.match(previewPage, /content="Fixture excerpt"/);
    assert.match(previewPage, /<p>First body<\/p>/);
    assert.match(previewPage, /id="post-body"[^>]*data-ready/);
    const schema = JSON.parse(previewPage.match(/<script type="application\/ld\+json" id="story-schema">([\s\S]*?)<\/script>/)[1]);
    assert.equal(schema['@type'], 'NewsArticle');
    assert.equal(schema.headline, 'Fixture & friends');
    assert.ok(!JSON.stringify(schema).includes(proof));
    assert.ok(!JSON.stringify(schema).includes('publicationProof'));
    assert.match(previewPage, /og:url" content="[^"]+&(?:amp;)?v=updated"/);
  }

  for (const origin of [production, 'https://www.ocscanner.media',
    'https://different.ocscanner-media.pages.dev', 'https://ocscanner-media.pages.dev']) {
    assert.deepEqual(canonical(await html(origin, longSlug)), [production + '/post?p=' + longSlug]);
  }
  const original = await html(preview, longSlug);
  await fixture('changed');
  const { story: corrected } = await (await json(preview, longSlug)).json();
  assert.equal(corrected.bodyHtml, '<p>Updated body</p>');
  assert.equal(corrected.publicationProof, changedProof);
  assert.notDeepEqual(marker(original), [corrected.publicationProof]);
  assert.deepEqual(marker(await html(preview, longSlug)), [changedProof]);
  assert.match(await html(preview, longSlug), /<p>Updated body<\/p>/);
  const rss = await (await mf.dispatchFetch(preview + '/feed.xml')).text();
  assert.match(rss, /Fixture &amp; friends/);
  assert.ok(!rss.includes(proof));
  assert.ok(!rss.includes('publicationProof'));

  const { list, staticHits: before } = await fixture('invalid');
  assert.equal(Object.hasOwn(list, 'publicationProof'), false);
  assert.equal(Object.hasOwn((await (await json(preview, longSlug)).json()).story, 'publicationProof'), false);
  assert.deepEqual(marker(await html(preview, longSlug)), []);
  assert.deepEqual(marker(await html(preview, 's'.repeat(181))), []);
  assert.deepEqual(marker(await html(preview, '_private')), []);
  assert.equal((await fixture('original')).staticHits, before);
  assert.equal((await json(preview, 'Legacy_2026')).status, 404);
  const legacy = await html(preview, 'Legacy_2026');
  assert.match(legacy, /Legacy story/);
  assert.deepEqual(marker(legacy), []);
  assert.deepEqual(marker(await html(preview, 'missing')), []);
  assert.equal((await mf.dispatchFetch(preview + '/post?p=missing')).status, 404);
});
