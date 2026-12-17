const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const root = path.resolve(__dirname, '../..');
const file = name => fs.readFileSync(path.join(root, name), 'utf8');

test('help and missing-page routes provide a useful fallback without JavaScript', () => {
  for (const page of ['404.html', 'request.html']) {
    const html = file(page);
    assert.match(html, /<html lang="en">/);
    assert.match(html, /<meta name="viewport"/);
    assert.match(html, /<main>/);
    assert.equal((html.match(/<h1\b/g) || []).length, 1);
    assert.match(html, /href="\/"/);
    assert.match(html, /href="\/help-pages\.css"/);
    assert.doesNotMatch(html, /<script|http-equiv="refresh"/i);
  }
  assert.match(file('404.html'), /href="\/request\.html"/);
  assert.match(file('404.html'), /name="robots" content="noindex, follow"/);
});

test('document help does not solicit or collect personal information', () => {
  const html = file('request.html');
  assert.match(html, /does not accept or submit a request/);
  assert.match(html, /Do not send passwords, recovery phrases, or tax identifiers/);
  assert.match(html, /href="https:\/\/www\.sec\.gov\/edgar\/search\/"/);
  assert.doesNotMatch(html, /<(?:form|input|textarea)\b/i);
});

test('known archived disclosure pages remain excluded from search indexing', () => {
  for (const cik of ['1846058', '1984803']) {
    const html = file(cik + '/index.html');
    assert.match(html, /data-tad-status="archived"/);
    assert.match(html, /name="robots" content="noindex, nofollow, noarchive, nosnippet, noimageindex, notranslate"/);
  }
});
