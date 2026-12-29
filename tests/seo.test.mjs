// Run with: node --test tests/*.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { authorsOf, isoDate, jsonLd, newsArticle } from '../lib/seo.js';

const names = (byline) => authorsOf(byline).map((a) => `${a['@type']}:${a.name}`);

test('OC Scanner bylines are the organization, others are people', () => {
  assert.deepEqual(names('OC Scanner News Desk'), ['Organization:OC Scanner News Desk']);
  assert.deepEqual(names('OC Scanner and J. Mesh, AMS (@realwxforecast)'), ['Organization:OC Scanner', 'Person:J. Mesh']);
  assert.deepEqual(names('By Ana Ruiz, Sam Lee & Jo Park'), ['Person:Ana Ruiz', 'Person:Sam Lee', 'Person:Jo Park']);
  assert.deepEqual(names(''), ['Organization:OC Scanner']);
});

test('dates carry a time zone and keep the Pacific day', () => {
  assert.equal(isoDate('2026-10-29'), '2026-10-29T20:00:00.000Z');
  assert.equal(isoDate('2026-12-28T15:39:16.723Z'), '2026-12-28T15:39:16.723Z');
  assert.equal(isoDate('soon'), '');
});

test('article schema falls back safely and cannot close its script tag', () => {
  const a = newsArticle({ slug: 'x', title: '</script>', published: '2026-10-29' });
  assert.equal(a.dateModified, a.datePublished);
  assert.equal(a.image[0].url, 'https://ocscanner.media/og-image.png');
  assert.ok(!jsonLd(a).includes('</'));
});
