'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const B = require('../wxr.js');

const FIX = path.join(__dirname, 'fixtures');
const read = (f) => fs.readFileSync(path.join(FIX, f), 'utf8');

function wxrParse(xml) {
  const p = B.parseXml(xml);
  assert.equal(p.ok, true, p.error);
  const channel = p.root.children.find((c) => c.local === 'channel');
  const items = channel.children.filter((c) => c.local === 'item');
  const authors = channel.children.filter((c) => c.name === 'wp:author');
  return { root: p.root, channel, items, authors, channelChildren: channel.children };
}
function field(node, local) {
  const c = node.children.find((x) => x.local === local);
  return c ? c.text : undefined;
}
function authorField(node, local) {
  const c = node.children.find((x) => x.local === local);
  return c ? c.text : undefined;
}
function miniRss(itemsXml) {
  return '<?xml version="1.0" encoding="UTF-8"?><rss version="2.0" xmlns:dc="http://purl.org/dc/elements/1.1/" ' +
    'xmlns:content="http://purl.org/rss/1.0/modules/content/"><channel><title><![CDATA[Test &amp; Blog]]></title>' +
    '<link>https://blog.example/</link><description><![CDATA[A test blog]]></description><language>en-GB</language>' +
    itemsXml + '</channel></rss>';
}
function itemXml(o) {
  return '<item><title>' + (o.title != null ? o.title : '<![CDATA[Post]]>') + '</title>' +
    (o.link !== undefined ? '<link>' + o.link + '</link>' : '') +
    (o.guid ? '<guid isPermaLink="false">' + o.guid + '</guid>' : '') +
    (o.date ? '<pubDate>' + o.date + '</pubDate>' : '') +
    (o.author ? '<dc:creator>' + o.author + '</dc:creator>' : '') +
    (o.descXml !== undefined ? o.descXml : (o.desc !== undefined ? '<description><![CDATA[' + o.desc + ']]></description>' : '')) +
    (o.content !== undefined ? '<content:encoded><![CDATA[' + o.content + ']]></content:encoded>' : '') +
    (o.cats ? o.cats.map((c) => '<category><![CDATA[' + c + ']]></category>').join('') : '') +
    '</item>';
}
const NOW = new Date('2026-12-27T12:00:00Z');

test('fake Wix blog feed fixture parses as 20 posts, 2 authors, 14 cut off', () => {
  const f = B.parseFeed(read('blog-feed.xml'));
  assert.equal(f.ok, true);
  assert.equal(f.format, 'rss');
  assert.equal(f.items.length, 20);
  assert.equal(f.channel.title, 'Harbour Lane Pottery');
  const chk = B.feedCheck(f, null);
  assert.equal(chk.items, 20);
  assert.equal(chk.cutOff, 14);
  assert.deepEqual(chk.authors, ['Maya Lindqvist', 'Tom Okafor']);
  const sum = B.wxrSummary(f, {});
  assert.equal(sum.authors.length, 2);
  assert.equal(sum.excerptCount, 20);
  assert.equal(sum.fullCount, 0);
  assert.equal(sum.renamedSlugs, 0);
  assert.equal(sum.status, 'publish');
  assert.ok(sum.categoryCount >= 4);
});

test('WXR default: namespaces, channel, 20 items, 2 wp:author users, creator = login, tags', () => {
  const f = B.parseFeed(read('blog-feed.xml'));
  const out = B.buildWxr(f, { now: NOW });
  assert.ok(out.startsWith('<?xml version="1.0" encoding="UTF-8" ?>'));
  for (const ns of ['xmlns:wp="http://wordpress.org/export/1.2/"', 'xmlns:excerpt="http://wordpress.org/export/1.2/excerpt/"',
    'xmlns:content="http://purl.org/rss/1.0/modules/content/"', 'xmlns:dc="http://purl.org/dc/elements/1.1/"']) assert.ok(out.includes(ns), ns);
  const p = wxrParse(out);
  assert.equal(field(p.channel, 'wxr_version'), '1.2');
  assert.equal(p.items.length, 20);
  assert.equal(p.authors.length, 2);
  assert.equal(authorField(p.authors[0], 'author_id'), '1');
  assert.equal(authorField(p.authors[0], 'author_login'), 'maya-lindqvist');
  assert.equal(authorField(p.authors[0], 'author_display_name'), 'Maya Lindqvist');
  assert.equal(authorField(p.authors[0], 'author_email'), 'maya-lindqvist@example.com');
  assert.equal(authorField(p.authors[1], 'author_login'), 'tom-okafor');
  // creators are author logins, not display names
  assert.equal(field(p.items[0], 'creator'), 'maya-lindqvist');
  assert.equal(field(p.items[1], 'creator'), 'tom-okafor');
  assert.ok(p.items.every((i) => field(i, 'status') === 'publish'));
  assert.ok(p.items.every((i) => field(i, 'post_type') === 'post'));
  assert.deepEqual(p.items.map((i) => field(i, 'post_id')).slice(0, 3), ['1', '2', '3']);
  assert.equal(field(p.items[0], 'post_name'), 'throwing-a-bowl-that-does-not-crack-in-the-kiln');
  assert.equal(new Set(p.items.map((i) => field(i, 'post_name'))).size, 20);
  // excerpt-only items carry the visible note by default
  assert.ok(field(p.items[0], 'encoded').startsWith('<p><em>Converted from Wix RSS excerpt.</em></p>\n'));
  // feed categories become post_tag by default
  const cats = p.items[0].children.filter((c) => c.local === 'category');
  assert.equal(cats.length, 1);
  assert.equal(cats[0].attrs.domain, 'post_tag');
  assert.equal(cats[0].attrs.nicename, 'glazing');
  assert.equal(cats[0].text, 'Glazing');
  // well-formed for Python's XML parser (what WordPress reads)
  const tmp = path.join(require('node:os').tmpdir(), 'wxr-test-' + process.pid + '.xml');
  fs.writeFileSync(tmp, out);
  const py = execFileSync('python3', ['-c', 'import sys, xml.etree.ElementTree as ET; t=ET.parse(sys.argv[1]); print(len(t.getroot().find("channel").findall("item")))', tmp], { encoding: 'utf8' });
  fs.unlinkSync(tmp);
  assert.equal(py.trim(), '20');
});

test('options: drafts, single user, categories, excerpt note off', () => {
  const f = B.parseFeed(read('blog-feed.xml'));
  const out = B.buildWxr(f, { now: NOW, status: 'draft', authorsMode: 'single', singleAuthor: 'Editor One', categoriesAs: 'category', markExcerpts: false });
  const p = wxrParse(out);
  assert.equal(p.authors.length, 0);
  assert.ok(p.items.every((i) => field(i, 'creator') === 'editor-one'));
  assert.ok(p.items.every((i) => field(i, 'status') === 'draft'));
  assert.equal(out.includes('Converted from Wix RSS excerpt'), false);
  const cats = p.items[0].children.filter((c) => c.local === 'category');
  assert.equal(cats[0].attrs.domain, 'category');
  const sum = B.wxrSummary(f, { status: 'draft', authorsMode: 'single', singleAuthor: 'Editor One' });
  assert.equal(sum.authors.length, 1);
  assert.equal(sum.authors[0].login, 'editor-one');
  assert.equal(sum.status, 'draft');
});

test('WXR: escaping, CDATA split, control chars, duplicate slugs, unknown author, full text not marked', () => {
  const xml = miniRss(
    itemXml({ title: '<![CDATA[A & B < C > D "quoted" ]]]]><![CDATA[> and end]]>', link: 'https://blog.example/post/same-slug', date: 'Mon, 21 Dec 2026 20:46:15 GMT', author: 'Maya & Co', descXml: '<description>First body with ]]&gt; inside and &amp;#x1; control</description>', cats: ['Glazing', 'Café Tips'] }) +
    itemXml({ title: 'Second', link: 'https://blog.example/post/same-slug', date: 'Tue, 22 Dec 2026 08:00:00 GMT', author: 'José', desc: 'Second body' }) +
    itemXml({ title: 'Third', link: 'https://blog.example/post/third', date: 'Wed, 23 Dec 2026 08:00:00 GMT', author: 'Jose', desc: 'Third body' }) +
    itemXml({ title: 'No date item', link: 'https://blog.example/post/fourth', desc: 'Fourth body', content: '<p>Full fourth</p>' }) +
    itemXml({ title: 'No author', link: 'https://blog.example/post/fifth', desc: 'Fifth body' })
  );
  const f = B.parseFeed(xml);
  const out = B.buildWxr(f, { now: NOW });
  assert.equal(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/.test(out), false);
  const p = wxrParse(out);
  assert.equal(field(p.items[0], 'title'), 'A & B < C > D "quoted" ]]> and end');
  assert.equal(field(p.items[0], 'encoded').includes('First body with ]]&gt; inside and  control'), true);
  assert.equal(field(p.items[0], 'post_date'), '2026-12-21 20:46:15');
  assert.equal(field(p.items[0], 'post_name'), 'same-slug');
  assert.equal(field(p.items[1], 'post_name'), 'same-slug-2');
  assert.equal(field(p.items[2], 'post_name'), 'third');
  assert.equal(field(p.items[3], 'post_name'), 'fourth');
  assert.equal(field(p.items[3], 'encoded'), '<p>Full fourth</p>');
  assert.equal(field(p.items[3], 'post_date'), '1970-01-01 00:00:00');
  // two authors whose names slugify the same get unique logins
  const logins = p.authors.map((a) => authorField(a, 'author_login'));
  assert.deepEqual(logins, ['maya-co', 'jose', 'jose-2']);
  assert.equal(field(p.items[0], 'creator'), 'maya-co');
  assert.equal(field(p.items[1], 'creator'), 'jose');
  assert.equal(field(p.items[2], 'creator'), 'jose-2');
  // missing author falls back to admin, not a wp:author entry
  assert.equal(field(p.items[4], 'creator'), 'admin');
  const sum = B.wxrSummary(f, {});
  assert.equal(sum.renamedSlugs, 1);
  assert.equal(sum.fullCount, 1);
  assert.equal(sum.excerptCount, 4);
  const cats = p.items[0].children.filter((c) => c.local === 'category');
  assert.equal(cats[1].attrs.nicename, 'cafe-tips');
  assert.equal(cats[1].text, 'Café Tips');
});

test('invalid XML, non-feed XML and empty feeds return clear errors', () => {
  assert.equal(B.parseFeed('<rss><channel><item>').ok, false);
  assert.match(B.parseFeed('<rss><channel><item>').error, /not valid XML/i);
  assert.match(B.parseFeed('<?xml version="1.0"?><urlset></urlset>').error, /not an RSS or Atom feed/i);
  const empty = B.parseFeed('<?xml version="1.0"?><rss><channel><title>x</title></channel></rss>');
  assert.equal(empty.ok, true);
  assert.equal(empty.items.length, 0);
});

test('sample feed generator is dated relative to today and produces valid WXR', () => {
  const xml = B.sampleFeed('2026-12-27');
  const f = B.parseFeed(xml);
  assert.equal(f.ok, true);
  assert.equal(f.items.length, 20);
  assert.equal(f.items[0].day, '2026-12-26');
  assert.equal(B.feedCheck(f).cutOff, 14);
  const out = B.buildWxr(f, { now: NOW });
  const p = wxrParse(out);
  assert.equal(p.items.length, 20);
  assert.equal(p.authors.length, 2);
});
