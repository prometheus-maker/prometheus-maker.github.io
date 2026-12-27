/* Wix blog to WordPress WXR converter core: RSS/Atom parser, feed check,
   WordPress WXR 1.2 builder with wp:author users and post status, sample feed. No dependencies.
   Loaded as a plain script in the page (window.WxrTool) and via require() in tests. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.WxrTool = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  var MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  var DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

  // ---------- small helpers ----------
  function pad2(n) { return (n < 10 ? '0' : '') + n; }
  function pad4(n) { return ('000' + n).slice(-4); }
  function stripInvalidXml(s) {
    return String(s == null ? '' : s).replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\uFFFE\uFFFF]/g, '');
  }
  var XML_ENTS = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };
  function decodeXmlEntities(s) {
    return String(s).replace(/&(#x[0-9a-fA-F]+|#[0-9]+|[a-zA-Z][a-zA-Z0-9]*);/g, function (m, e) {
      if (e.charAt(0) === '#') {
        var code = e.charAt(1) === 'x' || e.charAt(1) === 'X' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
        if (!isFinite(code) || code < 0 || code > 0x10FFFF) return m;
        return code === 0 ? '' : String.fromCodePoint(code);
      }
      return Object.prototype.hasOwnProperty.call(XML_ENTS, e) ? XML_ENTS[e] : m;
    });
  }
  var HTML_ENTS = {
    amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: '\u00A0', rsquo: '\u2019', lsquo: '\u2018',
    rdquo: '\u201D', ldquo: '\u201C', ndash: '\u2013', mdash: '\u2014', hellip: '\u2026', copy: '\u00A9',
    reg: '\u00AE', trade: '\u2122', euro: '\u20AC', pound: '\u00A3', deg: '\u00B0', middot: '\u00B7',
    bull: '\u2022', laquo: '\u00AB', raquo: '\u00BB', times: '\u00D7', eacute: '\u00E9', egrave: '\u00E8',
    aacute: '\u00E1', agrave: '\u00E0', oacute: '\u00F3', uacute: '\u00FA', ntilde: '\u00F1', ccedil: '\u00E7',
    uuml: '\u00FC', ouml: '\u00F6', auml: '\u00E4', szlig: '\u00DF', ecirc: '\u00EA', acirc: '\u00E2',
    ocirc: '\u00F4', icirc: '\u00EE', ucirc: '\u00FB', thinsp: '\u2009', ensp: '\u2002', emsp: '\u2003',
    zwnj: '\u200C', zwj: '\u200D', shy: '\u00AD'
  };
  function decodeHtmlEntities(s) {
    return String(s).replace(/&(#x[0-9a-fA-F]+|#[0-9]+|[a-zA-Z][a-zA-Z0-9]*);/g, function (m, e) {
      if (e.charAt(0) === '#') {
        var code = e.charAt(1) === 'x' || e.charAt(1) === 'X' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
        if (!isFinite(code) || code <= 0 || code > 0x10FFFF) return '';
        try { return String.fromCodePoint(code); } catch (err) { return ''; }
      }
      if (Object.prototype.hasOwnProperty.call(HTML_ENTS, e)) return HTML_ENTS[e];
      var low = e.toLowerCase();
      if (e === low && Object.prototype.hasOwnProperty.call(HTML_ENTS, low)) return HTML_ENTS[low];
      return m;
    });
  }
  function escapeHtml(s) {
    return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }
  function escapeXmlAttr(s) {
    return stripInvalidXml(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }
  function cdata(s) {
    return '<![CDATA[' + stripInvalidXml(s).replace(/]]>/g, ']]]]><![CDATA[>') + ']]>';
  }
  function normSpace(s) {
    return String(s == null ? '' : s).replace(/\u00A0/g, ' ').replace(/\s+/g, ' ').trim();
  }
  function cleanText(s) {
    return normSpace(decodeHtmlEntities(stripInvalidXml(s).replace(/\r\n?/g, '\n')));
  }
  function cleanPlain(s) {
    s = stripInvalidXml(s).replace(/\r\n?/g, '\n').replace(/\u00A0/g, ' ');
    s = decodeHtmlEntities(s);
    return s.replace(/[ \t]+/g, ' ').replace(/ *\n */g, '\n').replace(/\n{3,}/g, '\n\n').trim();
  }
  function looksLikeHtml(s) {
    return /<(?:p|div|br|h[1-6]|ul|ol|li|a|img|strong|em|b|i|blockquote|pre|code|span|table|figure|iframe|section|hr)\b[^>]*>/i.test(String(s || ''));
  }
  function endsWithEllipsis(s) {
    return /(?:\.\.\.|\u2026)\s*$/.test(String(s || ''));
  }
  function stripTags(html) {
    return String(html == null ? '' : html)
      .replace(/<(script|style|noscript|template)\b[^>]*>[\s\S]*?<\/\1\s*>/gi, ' ')
      .replace(/<br\s*\/?>/gi, ' ')
      .replace(/<\/(?:p|div|li|h[1-6]|tr|blockquote|pre|section|article)\s*>/gi, ' ')
      .replace(/<[^>]*>/g, ' ');
  }
  function plainFromHtml(html) {
    var s = decodeHtmlEntities(stripTags(html)).replace(/\u00A0/g, ' ');
    return s.replace(/\s+([.,;:!?)\]])/g, '$1').replace(/\s+/g, ' ').trim();
  }
  function slugify(text) {
    var s = String(text == null ? '' : text).normalize ? String(text).normalize('NFKD').replace(/[\u0300-\u036f]/g, '') : String(text);
    s = s.toLowerCase().replace(/['\u2019]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
    return s.slice(0, 80).replace(/-+$/, '');
  }
  function sanitizeName(name) {
    var s = String(name == null ? '' : name).replace(/[^A-Za-z0-9._-]+/g, '-').replace(/\.{2,}/g, '.')
      .replace(/^[-.]+/, '').replace(/-+$/g, '');
    return s.slice(0, 100) || 'post';
  }

  // ---------- dates ----------
  function parseDateMs(raw) {
    var s = String(raw == null ? '' : raw).trim();
    if (!s) return null;
    var ms = Date.parse(s);
    if (!isFinite(ms)) {
      var alt = Date.parse(s.replace(/\s+/g, ' ').replace(/^\w+,?\s*/, ''));
      ms = isFinite(alt) ? alt : null;
    }
    return ms;
  }
  function fmtIso(ms) { return new Date(ms).toISOString().replace(/\.\d{3}Z$/, 'Z'); }
  function fmtRfc(ms) {
    var d = new Date(ms);
    return DAYS[d.getUTCDay()] + ', ' + pad2(d.getUTCDate()) + ' ' + MON[d.getUTCMonth()] + ' ' + pad4(d.getUTCFullYear()) +
      ' ' + pad2(d.getUTCHours()) + ':' + pad2(d.getUTCMinutes()) + ':' + pad2(d.getUTCSeconds()) + ' +0000';
  }
  function fmtGmt(ms) {
    var d = new Date(ms);
    return pad4(d.getUTCFullYear()) + '-' + pad2(d.getUTCMonth() + 1) + '-' + pad2(d.getUTCDate()) + ' ' +
      pad2(d.getUTCHours()) + ':' + pad2(d.getUTCMinutes()) + ':' + pad2(d.getUTCSeconds());
  }
  function fmtDay(ms) {
    var d = new Date(ms);
    return pad4(d.getUTCFullYear()) + '-' + pad2(d.getUTCMonth() + 1) + '-' + pad2(d.getUTCDate());
  }

  // ---------- minimal tolerant XML parser (handles CDATA, comments, PI, DOCTYPE, entities) ----------
  function parseXml(src) {
    if (typeof src !== 'string') return { ok: false, error: 'No XML text.' };
    src = src.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n').replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '');
    if (!src.trim()) return { ok: false, error: 'The file is empty.' };
    var i = 0, len = src.length, root = null, stack = [], error = null;
    function top() { return stack.length ? stack[stack.length - 1] : null; }
    function addNode(node) {
      if (stack.length) stack[stack.length - 1].children.push(node);
      else if (root) error = error || 'The XML has more than one root element.';
      else root = node;
    }
    function skipTo(marker) {
      var j = src.indexOf(marker, i);
      if (j < 0) { error = 'Unclosed markup near position ' + i + '.'; return len; }
      return j + marker.length;
    }
    while (i < len && !error) {
      var lt = src.indexOf('<', i);
      if (lt < 0) { lt = len; }
      if (lt > i) {
        var txt = src.slice(i, lt);
        if (top()) top().text += decodeXmlEntities(txt);
        else if (txt.trim()) error = 'Text found outside the root element.';
        i = lt;
        if (i >= len) break;
      }
      if (src.substr(i, 4) === '<!--') { i = skipTo('-->'); continue; }
      if (src.substr(i, 9) === '<![CDATA[') {
        var end = src.indexOf(']]>', i + 9);
        if (end < 0) { error = 'Unclosed CDATA section.'; break; }
        if (top()) top().text += src.slice(i + 9, end);
        i = end + 3;
        continue;
      }
      if (src.substr(i, 2) === '<?') { i = skipTo('?>'); continue; }
      if (src.substr(i, 2) === '<!') {
        // DOCTYPE or other declaration; honour an internal subset [...]
        var j = i + 2, depth = 0, q = '';
        while (j < len) {
          var ch = src.charAt(j);
          if (q) { if (ch === q) q = ''; }
          else if (ch === '"' || ch === "'") q = ch;
          else if (ch === '[') depth++;
          else if (ch === ']') depth = Math.max(0, depth - 1);
          else if (ch === '>' && depth === 0) break;
          j++;
        }
        if (j >= len) { error = 'Unclosed declaration.'; break; }
        i = j + 1;
        continue;
      }
      if (src.substr(i, 2) === '</') {
        var gt = src.indexOf('>', i + 2);
        if (gt < 0) { error = 'Unclosed closing tag.'; break; }
        var cname = src.slice(i + 2, gt).trim();
        var open = stack.pop();
        if (!open) { error = 'Unexpected closing tag </' + cname + '>.'; break; }
        if (open.name !== cname) { error = 'Mismatched closing tag: expected </' + open.name + '>, found </' + cname + '>.'; break; }
        i = gt + 1;
        continue;
      }
      // opening tag
      i++; // skip <
      var m = /^[A-Za-z_][\w:.\-]*/.exec(src.slice(i));
      if (!m) { error = 'Invalid tag near position ' + i + '.'; break; }
      var name = m[0];
      i += name.length;
      var node = { name: name, local: name.indexOf(':') >= 0 ? name.slice(name.lastIndexOf(':') + 1) : name, attrs: {}, children: [], text: '' };
      var selfClose = false;
      while (i < len) {
        while (i < len && /\s/.test(src.charAt(i))) i++;
        if (src.substr(i, 2) === '/>') { selfClose = true; i += 2; break; }
        if (src.charAt(i) === '>') { i++; break; }
        var am = /^[A-Za-z_][\w:.\-]*/.exec(src.slice(i));
        if (!am) { error = 'Invalid attribute in <' + name + '> near position ' + i + '.'; break; }
        var an = am[0];
        i += an.length;
        while (i < len && /\s/.test(src.charAt(i))) i++;
        var av = '';
        if (src.charAt(i) === '=') {
          i++;
          while (i < len && /\s/.test(src.charAt(i))) i++;
          var quote = src.charAt(i);
          if (quote === '"' || quote === "'") {
            var qe = src.indexOf(quote, i + 1);
            if (qe < 0) { error = 'Unclosed attribute value in <' + name + '>.'; break; }
            av = src.slice(i + 1, qe);
            i = qe + 1;
          } else {
            var avm = /^[^\s>]+/.exec(src.slice(i));
            av = avm ? avm[0] : '';
            i += av.length;
          }
        }
        node.attrs[an] = decodeXmlEntities(av);
      }
      if (error) break;
      if (selfClose) {
        node.selfClosed = true;
        addNode(node);
      } else {
        addNode(node);
        stack.push(node);
      }
    }
    if (error) return { ok: false, error: error };
    if (stack.length) return { ok: false, error: 'Unclosed tag <' + stack[stack.length - 1].name + '>.' };
    if (!root) return { ok: false, error: 'No XML elements found.' };
    return { ok: true, root: root };
  }
  function childNodes(node, localName) {
    var want = localName.toLowerCase(), out = [];
    if (!node) return out;
    for (var i = 0; i < node.children.length; i++) {
      if (node.children[i].local.toLowerCase() === want) out.push(node.children[i]);
    }
    return out;
  }
  function firstChild(node, names) {
    for (var i = 0; i < names.length; i++) {
      var k = childNodes(node, names[i]);
      if (k.length) return k[0];
    }
    return null;
  }
  function textOf(node) {
    if (!node) return '';
    var s = node.text || '';
    for (var i = 0; i < node.children.length; i++) s += textOf(node.children[i]);
    return s;
  }
  function serializeNode(node) {
    var attrs = '';
    for (var k in node.attrs) if (Object.prototype.hasOwnProperty.call(node.attrs, k)) attrs += ' ' + k + '="' + escapeXmlAttr(node.attrs[k]) + '"';
    var inner = escapeHtml(node.text || '');
    for (var i = 0; i < node.children.length; i++) inner += serializeNode(node.children[i]);
    return '<' + node.local + attrs + '>' + inner + '</' + node.local + '>';
  }

  // ---------- feed parsing ----------
  function slugFromLink(link) {
    if (!link) return '';
    var s = String(link).trim(), segs;
    try { segs = new URL(s).pathname.split('/').filter(Boolean); }
    catch (e) { s = s.replace(/^[a-z][a-z0-9+.-]*:\/\/[^/]*/i, '').split(/[?#]/)[0]; segs = s.split('/').filter(Boolean); }
    var idx = -1;
    for (var i = 0; i < segs.length; i++) {
      var low = segs[i].toLowerCase();
      if (low === 'post' || low === 'posts') { idx = i; break; }
    }
    var raw = idx >= 0 && segs[idx + 1] ? segs[idx + 1] : (segs.length ? segs[segs.length - 1] : '');
    try { raw = decodeURIComponent(raw); } catch (e) { /* keep raw */ }
    raw = String(raw).toLowerCase().replace(/^[-_.]+|[-_.]+$/g, '').slice(0, 120);
    if (/^[a-z0-9._-]+$/.test(raw)) return raw;
    return slugify(raw);
  }
  function plainToHtml(text) {
    var blocks = String(text == null ? '' : text).replace(/\r\n?/g, '\n').split(/\n\s*\n/);
    var out = [];
    for (var i = 0; i < blocks.length; i++) {
      var b = blocks[i].trim();
      if (!b) continue;
      out.push('<p>' + escapeHtml(b).replace(/\n/g, '<br>\n') + '</p>');
    }
    return out.join('\n');
  }
  function firstWords(text, n) {
    var w = String(text || '').replace(/\s+/g, ' ').trim().split(' ');
    if (!w[0]) return '';
    return w.length <= n ? w.join(' ') : w.slice(0, n).join(' ') + '...';
  }
  function findCover(node, format) {
    var encs = childNodes(node, 'enclosure');
    var i, url, type;
    for (i = 0; i < encs.length; i++) {
      url = (encs[i].attrs.url || '').trim();
      type = (encs[i].attrs.type || '').toLowerCase();
      if (url && (type.indexOf('image/') === 0 || (!type && /\.(jpe?g|png|gif|webp|avif)(\?|$)/i.test(url)))) return url;
    }
    var medias = childNodes(node, 'content');
    for (i = 0; i < medias.length; i++) {
      url = (medias[i].attrs.url || '').trim();
      type = (medias[i].attrs.type || '').toLowerCase();
      var medium = (medias[i].attrs.medium || '').toLowerCase();
      if (url && (type.indexOf('image/') === 0 || medium === 'image')) return url;
    }
    var thumbs = childNodes(node, 'thumbnail');
    for (i = 0; i < thumbs.length; i++) {
      url = (thumbs[i].attrs.url || '').trim();
      if (url) return url;
    }
    if (format === 'atom') {
      var links = childNodes(node, 'link');
      for (i = 0; i < links.length; i++) {
        if ((links[i].attrs.rel || '').toLowerCase() === 'enclosure') {
          url = (links[i].attrs.href || '').trim();
          type = (links[i].attrs.type || '').toLowerCase();
          if (url && (type.indexOf('image/') === 0 || /\.(jpe?g|png|gif|webp|avif)(\?|$)/i.test(url))) return url;
        }
      }
    }
    return '';
  }
  function parseRssItem(node, index) {
    var titleN = firstChild(node, ['title']);
    var linkN = firstChild(node, ['link']);
    var guidN = firstChild(node, ['guid']);
    var dateN = firstChild(node, ['pubDate', 'date']);
    var authorN = firstChild(node, ['creator', 'author']);
    var descN = firstChild(node, ['description', 'summary']);
    var contentN = firstChild(node, ['encoded', 'content']);
    var link = linkN ? textOf(linkN).trim() : '';
    if (!link && linkN && linkN.attrs.href) link = (linkN.attrs.href || '').trim();
    if (!link && guidN && /^https?:\/\//i.test(textOf(guidN).trim())) link = textOf(guidN).trim();
    var cats = [];
    childNodes(node, 'category').forEach(function (c) {
      var t = cleanText(textOf(c) || c.attrs.term || '');
      if (t && cats.indexOf(t) < 0) cats.push(t);
    });
    return {
      index: index,
      title: titleN ? cleanText(textOf(titleN)) : '',
      link: link,
      guid: guidN ? textOf(guidN).trim() : link,
      dateRaw: dateN ? normSpace(textOf(dateN)) : '',
      author: authorN ? cleanText(textOf(authorN)) : '',
      categories: cats,
      descriptionRaw: descN ? String(textOf(descN)).replace(/\r\n?/g, '\n').trim() : '',
      contentRaw: contentN ? String(textOf(contentN)).replace(/\r\n?/g, '\n').trim() : '',
      coverImage: findCover(node, 'rss')
    };
  }
  function parseAtomEntry(node, index) {
    var titleN = firstChild(node, ['title']);
    var idN = firstChild(node, ['id']);
    var dateN = firstChild(node, ['published', 'updated']);
    var authorN = firstChild(node, ['author']);
    var authorName = '';
    if (authorN) {
      var an = firstChild(authorN, ['name']);
      authorName = cleanText(an ? textOf(an) : textOf(authorN));
    }
    var links = childNodes(node, 'link');
    var link = '', alt = '', i;
    for (i = 0; i < links.length; i++) {
      var rel = (links[i].attrs.rel || '').toLowerCase();
      var href = (links[i].attrs.href || '').trim();
      if (!href) continue;
      if (!rel || rel === 'alternate') { alt = alt || href; }
    }
    link = alt || (links.length ? (links[0].attrs.href || '').trim() : '');
    var cats = [];
    childNodes(node, 'category').forEach(function (c) {
      var t = cleanText(c.attrs.term || c.attrs.label || textOf(c));
      if (t && cats.indexOf(t) < 0) cats.push(t);
    });
    var descN = firstChild(node, ['summary']);
    var contentN = firstChild(node, ['content']);
    var contentRaw = '';
    if (contentN) {
      var ctype = (contentN.attrs.type || '').toLowerCase();
      if (contentN.children.length && (ctype === 'xhtml' || ctype === '')) {
        var ser = '';
        for (var k = 0; k < contentN.children.length; k++) ser += serializeNode(contentN.children[k]);
        contentRaw = ser.trim();
      } else {
        contentRaw = String(textOf(contentN)).replace(/\r\n?/g, '\n').trim();
      }
    }
    return {
      index: index,
      title: titleN ? cleanText(textOf(titleN)) : '',
      link: link,
      guid: idN ? textOf(idN).trim() : link,
      dateRaw: dateN ? normSpace(textOf(dateN)) : '',
      author: authorName,
      categories: cats,
      descriptionRaw: descN ? String(textOf(descN)).replace(/\r\n?/g, '\n').trim() : '',
      contentRaw: contentRaw,
      coverImage: findCover(node, 'atom')
    };
  }
  function finishItem(raw, format) {
    var ms = parseDateMs(raw.dateRaw);
    var isFull = !!(raw.contentRaw && raw.contentRaw.trim());
    var excerptDesc = raw.descriptionRaw || '';
    var excerptIsHtml = looksLikeHtml(excerptDesc);
    var excerptPlain, excerptHtml;
    if (isFull) {
      excerptPlain = excerptDesc ? (excerptIsHtml ? plainFromHtml(excerptDesc) : cleanText(excerptDesc)) : '';
      excerptHtml = excerptDesc ? (excerptIsHtml ? excerptDesc : plainToHtml(decodeHtmlEntities(excerptDesc))) : '';
    } else {
      excerptPlain = excerptDesc ? (excerptIsHtml ? plainFromHtml(excerptDesc) : cleanPlain(excerptDesc)) : '';
      excerptHtml = excerptDesc ? (excerptIsHtml ? excerptDesc : plainToHtml(decodeHtmlEntities(excerptDesc))) : '';
    }
    var bodyHtml, bodyText, contentIsHtml = false;
    if (isFull) {
      bodyHtml = raw.contentRaw;
      contentIsHtml = looksLikeHtml(raw.contentRaw);
      bodyText = contentIsHtml ? plainFromHtml(raw.contentRaw) : cleanText(raw.contentRaw);
    } else {
      bodyHtml = excerptHtml;
      bodyText = normSpace(excerptPlain);
    }
    var slug = slugFromLink(raw.link) || slugify(raw.title) || ('post-' + (raw.index + 1));
    var cutOff = !isFull && !!excerptPlain && (endsWithEllipsis(excerptPlain) || excerptPlain.length >= 480);
    var words = bodyText ? (bodyText.match(/\S+/g) || []).length : 0;
    return {
      index: raw.index,
      format: format,
      title: raw.title,
      link: raw.link,
      guid: raw.guid,
      dateRaw: raw.dateRaw,
      dateMs: ms,
      dateIso: ms == null ? '' : fmtIso(ms),
      dateRfc: ms == null ? '' : fmtRfc(ms),
      dateGmt: ms == null ? '' : fmtGmt(ms),
      day: ms == null ? '' : fmtDay(ms),
      author: raw.author,
      categories: raw.categories,
      coverImage: raw.coverImage,
      slug: slug,
      bodyKind: isFull ? 'full' : 'excerpt',
      contentIsHtml: contentIsHtml,
      excerptIsHtml: excerptIsHtml,
      excerptRaw: excerptDesc,
      excerptPlain: excerptPlain,
      excerptHtml: excerptHtml,
      bodyHtml: bodyHtml,
      bodyText: bodyText,
      wordCount: words,
      cutOff: cutOff
    };
  }
  function parseFeed(xmlText) {
    var p = parseXml(xmlText);
    if (!p.ok) {
      var msg = p.error || 'Invalid XML.';
      if (/empty/i.test(msg)) return { ok: false, error: 'The file is empty. Save the feed page as XML and drop it here.' };
      return { ok: false, error: 'This is not valid XML (' + msg + '). A Wix blog feed starts with <?xml and contains <rss> or <feed>.' };
    }
    var root = p.root;
    var rl = root.local.toLowerCase();
    var format, channelNode, itemNodes, channel = {};
    if (rl === 'rss') {
      format = 'rss';
      channelNode = firstChild(root, ['channel']);
      if (!channelNode) return { ok: false, error: 'This RSS file has no <channel> element.' };
      itemNodes = childNodes(channelNode, 'item');
      channel.title = cleanText(textOf(childNodes(channelNode, 'title')[0]));
      channel.link = textOf(childNodes(channelNode, 'link')[0]).trim();
      channel.description = cleanText(textOf(childNodes(channelNode, 'description')[0]));
      channel.language = cleanText(textOf(childNodes(channelNode, 'language')[0]));
      channel.lastBuildDateRaw = normSpace(textOf(firstChild(channelNode, ['lastBuildDate', 'pubDate'])));
      var selfLink = childNodes(channelNode, 'link').filter(function (n) { return n.attrs && n.attrs.href && (n.attrs.rel || '').toLowerCase() === 'self'; })[0];
      channel.feedUrl = selfLink ? selfLink.attrs.href : '';
    } else if (rl === 'feed') {
      format = 'atom';
      channelNode = root;
      itemNodes = childNodes(channelNode, 'entry');
      channel.title = cleanText(textOf(firstChild(channelNode, ['title'])));
      var links = childNodes(channelNode, 'link');
      channel.link = links.length ? (links[0].attrs.href || '').trim() : '';
      channel.description = cleanText(textOf(firstChild(channelNode, ['subtitle', 'description'])));
      channel.language = cleanText(root.attrs['xml:lang'] || textOf(firstChild(channelNode, ['language'])));
      channel.lastBuildDateRaw = normSpace(textOf(firstChild(channelNode, ['updated'])));
      var selfAtom = links.filter(function (n) { return (n.attrs.rel || '').toLowerCase() === 'self'; })[0];
      channel.feedUrl = selfAtom ? (selfAtom.attrs.href || '') : '';
    } else {
      return { ok: false, error: 'This XML is not an RSS or Atom feed (the root element is <' + root.local + '>). Drop your blog-feed.xml or another RSS/Atom feed.' };
    }
    var items = itemNodes.map(function (n, i) {
      return finishItem(format === 'atom' ? parseAtomEntry(n, i) : parseRssItem(n, i), format);
    });
    var buildMs = parseDateMs(channel.lastBuildDateRaw);
    return {
      ok: true,
      format: format,
      empty: items.length === 0,
      channel: {
        title: channel.title || '',
        link: channel.link || '',
        description: channel.description || '',
        language: channel.language || '',
        feedUrl: channel.feedUrl || '',
        lastBuildDate: buildMs == null ? '' : fmtRfc(buildMs)
      },
      items: items
    };
  }


  function feedCheck(feed, sitemap) {
    var items = feed.items || [], n = items.length;
    var dms = items.map(function (i) { return i.dateMs; }).filter(function (x) { return x != null; });
    var authors = [];
    items.forEach(function (i) { if (i.author && authors.indexOf(i.author) < 0) authors.push(i.author); });
    var cutOff = 0, excerptCount = 0, fullCount = 0, withCover = 0, withCategories = 0;
    items.forEach(function (i) {
      if (i.cutOff) cutOff++;
      if (i.bodyKind === 'full') fullCount++; else excerptCount++;
      if (i.coverImage) withCover++;
      if (i.categories && i.categories.length) withCategories++;
    });
    var missing = [];
    if (excerptCount > 0) missing.push('full-text');
    missing.push('body-images', 'drafts', 'attachments', 'comments', 'site-pages');
    var sm = null;
    if (sitemap && sitemap.ok && sitemap.kind === 'urlset' && sitemap.posts > 0) {
      var total = sitemap.posts;
      sm = { posts: total, urls: sitemap.urls, notInFeed: Math.max(0, total - n) };
    } else if (sitemap && sitemap.ok && sitemap.kind === 'index') {
      sm = { posts: 0, urls: sitemap.urls, notInFeed: 0, index: true, sitemaps: sitemap.sitemaps };
    }
    return {
      items: n,
      newestMs: dms.length ? Math.max.apply(null, dms) : null,
      oldestMs: dms.length ? Math.min.apply(null, dms) : null,
      cutOff: cutOff,
      excerptCount: excerptCount,
      fullCount: fullCount,
      allFull: n > 0 && excerptCount === 0,
      hasFullText: fullCount > 0,
      authors: authors,
      withCover: withCover,
      withCategories: withCategories,
      missing: missing,
      sitemap: sm
    };
  }

  function excerptNote(markExcerpts) {
    return markExcerpts ? '<p><em>Converted from Wix RSS excerpt.</em></p>\n' : '';
  }
  function postHtml(item, opts) {
    opts = opts || {};
    var mark = opts.markExcerpts !== false;
    if (item.bodyKind === 'full') return item.bodyHtml;
    return (mark ? excerptNote(true) : '') + item.excerptHtml;
  }

  // ---------- WordPress WXR 1.2 ----------
  function uniqueSlugs(items) {
    var used = {}, out = [];
    items.forEach(function (it) {
      var base = it.slug || 'post', s = base, n = 2;
      while (used[s.toLowerCase()]) { s = base + '-' + n; n++; }
      used[s.toLowerCase()] = true;
      out.push(s);
    });
    return out;
  }

  function uniqueLogins(names) {
    var used = {}, map = {};
    names.forEach(function (name) {
      if (map.hasOwnProperty(name)) return;
      var base = slugify(name) || 'author';
      var login = base, n = 2;
      while (used[login]) { login = base + '-' + n; n++; }
      used[login] = true;
      map[name] = login;
    });
    return map;
  }
  function authorPlan(feed, opts) {
    opts = opts || {};
    var items = feed.items || [];
    var mode = opts.authorsMode === 'single' ? 'single' : 'users';
    var single = slugify(opts.singleAuthor || 'admin') || 'admin';
    var names = [];
    items.forEach(function (it) {
      if (it.author && names.indexOf(it.author) < 0) names.push(it.author);
    });
    if (mode === 'single') {
      return { mode: mode, single: single, list: [], logins: {}, counts: {} };
    }
    var logins = uniqueLogins(names);
    var counts = {};
    names.forEach(function (nm) { counts[nm] = 0; });
    items.forEach(function (it) { if (it.author && counts.hasOwnProperty(it.author)) counts[it.author]++; });
    var list = names.map(function (nm, i) {
      var login = logins[nm];
      return { id: i + 1, login: login, display: nm, email: (login + '@example.com').replace(/[^a-z0-9@.\-]/g, ''), posts: counts[nm] };
    });
    return { mode: mode, single: single, list: list, logins: logins, counts: counts };
  }
  function buildWxr(feed, opts) {
    opts = opts || {};
    var mark = opts.markExcerpts !== false;
    var status = opts.status === 'draft' ? 'draft' : 'publish';
    var catDomain = opts.categoriesAs === 'category' ? 'category' : 'post_tag';
    var items = feed.items || [];
    var slugs = uniqueSlugs(items);
    var plan = authorPlan(feed, opts);
    var ch = feed.channel || {};
    var blogUrl = ch.link || (items[0] && items[0].link ? items[0].link.replace(/\/post\/.*$/i, '') : 'https://example.com');
    var baseUrl = blogUrl;
    try { baseUrl = new URL(blogUrl).origin; } catch (e) { /* keep link */ }
    var nowMs = opts.now instanceof Date ? opts.now.getTime() : (typeof opts.now === 'number' ? opts.now : Date.now());
    var newest = items.reduce(function (m, i) { return i.dateMs != null && (m == null || i.dateMs > m) ? i.dateMs : m; }, null);
    var chanPub = parseDateMs(ch.lastBuildDate);
    if (chanPub == null) chanPub = newest != null ? newest : nowMs;
    var lang = ch.language || 'en';
    var out = [];
    out.push('<?xml version="1.0" encoding="UTF-8" ?>');
    out.push('<rss version="2.0"');
    out.push('\txmlns:excerpt="http://wordpress.org/export/1.2/excerpt/"');
    out.push('\txmlns:content="http://purl.org/rss/1.0/modules/content/"');
    out.push('\txmlns:wfw="http://wellformedweb.org/CommentAPI/"');
    out.push('\txmlns:dc="http://purl.org/dc/elements/1.1/"');
    out.push('\txmlns:wp="http://wordpress.org/export/1.2/"');
    out.push('>');
    out.push('<channel>');
    out.push('\t<title>' + cdata(ch.title || 'Wix blog') + '</title>');
    out.push('\t<link>' + escapeXmlAttr(blogUrl) + '</link>');
    out.push('\t<description>' + cdata(ch.description || '') + '</description>');
    out.push('\t<pubDate>' + fmtRfc(chanPub) + '</pubDate>');
    out.push('\t<language>' + escapeXmlAttr(lang) + '</language>');
    out.push('\t<wp:wxr_version>1.2</wp:wxr_version>');
    out.push('\t<wp:base_site_url>' + escapeXmlAttr(baseUrl) + '</wp:base_site_url>');
    out.push('\t<wp:base_blog_url>' + escapeXmlAttr(blogUrl) + '</wp:base_blog_url>');
    plan.list.forEach(function (a) {
      out.push('\t<wp:author>');
      out.push('\t\t<wp:author_id>' + a.id + '</wp:author_id>');
      out.push('\t\t<wp:author_login>' + cdata(a.login) + '</wp:author_login>');
      out.push('\t\t<wp:author_email>' + cdata(a.email) + '</wp:author_email>');
      out.push('\t\t<wp:author_display_name>' + cdata(a.display) + '</wp:author_display_name>');
      out.push('\t\t<wp:author_first_name>' + cdata('') + '</wp:author_first_name>');
      out.push('\t\t<wp:author_last_name>' + cdata('') + '</wp:author_last_name>');
      out.push('\t</wp:author>');
    });
    items.forEach(function (it, idx) {
      var title = it.title || 'Untitled';
      var postDate = it.dateGmt || '1970-01-01 00:00:00';
      var content = postHtml(it, { markExcerpts: mark });
      var excerpt = it.excerptPlain || firstWords(it.bodyText, 55);
      var pub = it.dateRfc || fmtRfc(chanPub);
      var creator = plan.mode === 'users'
        ? (it.author && plan.logins[it.author] ? plan.logins[it.author] : (slugify(opts.defaultAuthor || 'admin') || 'admin'))
        : plan.single;
      out.push('\t<item>');
      out.push('\t\t<title>' + cdata(title) + '</title>');
      out.push('\t\t<link>' + escapeXmlAttr(it.link || blogUrl) + '</link>');
      out.push('\t\t<pubDate>' + pub + '</pubDate>');
      out.push('\t\t<dc:creator>' + cdata(creator) + '</dc:creator>');
      out.push('\t\t<guid isPermaLink="false">' + cdata(it.guid || it.link || ('wix-post-' + (idx + 1))) + '</guid>');
      out.push('\t\t<description></description>');
      out.push('\t\t<content:encoded>' + cdata(content) + '</content:encoded>');
      out.push('\t\t<excerpt:encoded>' + cdata(excerpt) + '</excerpt:encoded>');
      out.push('\t\t<wp:post_id>' + (idx + 1) + '</wp:post_id>');
      out.push('\t\t<wp:post_date>' + cdata(postDate) + '</wp:post_date>');
      out.push('\t\t<wp:post_date_gmt>' + cdata(postDate) + '</wp:post_date_gmt>');
      out.push('\t\t<wp:comment_status>' + cdata('closed') + '</wp:comment_status>');
      out.push('\t\t<wp:ping_status>' + cdata('closed') + '</wp:ping_status>');
      out.push('\t\t<wp:post_name>' + cdata(slugs[idx]) + '</wp:post_name>');
      out.push('\t\t<wp:status>' + cdata(status) + '</wp:status>');
      out.push('\t\t<wp:post_parent>0</wp:post_parent>');
      out.push('\t\t<wp:menu_order>0</wp:menu_order>');
      out.push('\t\t<wp:post_type>' + cdata('post') + '</wp:post_type>');
      out.push('\t\t<wp:post_password>' + cdata('') + '</wp:post_password>');
      out.push('\t\t<wp:is_sticky>0</wp:is_sticky>');
      (it.categories || []).forEach(function (c) {
        out.push('\t\t<category domain="' + catDomain + '" nicename="' + escapeXmlAttr(slugify(c) || 'tag') + '">' + cdata(c) + '</category>');
      });
      out.push('\t</item>');
    });
    out.push('</channel>');
    out.push('</rss>');
    return out.join('\n') + '\n';
  }
  function wxrSummary(feed, opts) {
    opts = opts || {};
    var items = feed.items || [];
    var chk = feedCheck(feed, null);
    var plan = authorPlan(feed, opts);
    var slugs = uniqueSlugs(items);
    var renamed = 0;
    items.forEach(function (it, i) { if (slugs[i] !== it.slug) renamed++; });
    var cats = [];
    items.forEach(function (it) {
      (it.categories || []).forEach(function (c) { if (cats.indexOf(c) < 0) cats.push(c); });
    });
    return {
      items: items.length,
      authors: plan.mode === 'users' ? plan.list : [{ id: 0, login: plan.single, display: plan.single, email: '', posts: items.length }],
      authorCount: chk.authors.length,
      excerptCount: chk.excerptCount,
      fullCount: chk.fullCount,
      cutOff: chk.cutOff,
      renamedSlugs: renamed,
      categoryCount: cats.length,
      categories: cats,
      status: opts.status === 'draft' ? 'draft' : 'publish'
    };
  }

  var SAMPLE_POSTS = [
    ['Throwing a bowl that does not crack in the kiln', 'Maya Lindqvist', 'Glazing', 'A cracked bowl usually starts on the wheel, not in the kiln. Slow down the last pull, keep the walls even at the rim, and let the piece dry under a plastic sheet for two days before the first firing. We weigh every rim with a small kitchen scale and write the number on the batt so the next one can match it.'],
    ['Glazes & firing: what "cone 6" means <for beginners>', 'Tom Okafor', 'Glazing', 'Cone 6 is a heat-work marker, not a temperature you set once and forget. The cones sit in the kiln and bend when the clay and glaze have received enough heat to mature. That is why two kilns at the same top temperature can reach cone 6 at slightly different times.'],
    ['Open studio: Saturday morning slots for December', 'Maya Lindqvist', '', 'We open six wheels every Saturday from 9 to 12. Book a slot online, bring an apron and closed shoes, and leave the studio clean for the afternoon group. Clay, bats and basic tools are included in the price.'],
    ['How to price a hand-thrown mug', 'Tom Okafor', 'Running a studio', 'Start with the hours, not the shelf price. Time the throwing, trimming, bisque loading, glazing and glaze firing of one mug, then add the clay and glaze cost and a share of the kiln repair fund. A mug that takes ninety minutes of real work cannot honestly sell for the price of a supermarket one.'],
    ['Packing pots for shipping without a single chip', 'Maya Lindqvist', '', 'Double box anything with a handle or a lip. Wrap the pot in tissue, then bubble wrap, then fill the gap between the inner and outer box with packing paper so the inner box cannot move. Shake the parcel before taping it. If anything rattles, open it and add more paper.'],
    ['A beginner\'s guide to wedging clay', 'Tom Okafor', 'Clay', 'Wedging pushes trapped air out of reclaimed clay and lines the particles up so the clay pulls evenly on the wheel. Use the ram\'s head method on the bench, spiral wedge if you were taught that way, and stop when the clay feels warm and even in your hands.'],
    ['Why we switched to a kiln log', 'Maya Lindqvist', 'Firing', 'A notebook next to the kiln controller has saved more firings than any gadget we bought. Every load gets the date, the cone, the pieces, the peak temperature and the cooling time. When a glaze comes out matte or pinholes on one shelf, the log tells us whether the load or the glaze changed.'],
    ['Make a serving platter from a slab', 'Tom Okafor', '', 'Roll the slab between two wooden guides so the thickness is the same across the piece. Let it firm up between boards for a day, then lift the edges over a mould and add a rolled coil underneath for strength. Dry it flat and slowly.'],
    ['Studio closed for the holiday week', 'Maya Lindqvist', '', 'The studio is closed from 24 December to 1 January. Kiln loads scheduled for that week will be fired on 2 January. Orders placed in the shop before 18 December will still ship before the break.'],
    ['Five glaze tests that taught us more than any book', 'Tom Okafor', 'Glazing', 'Line blends show how two glazes behave as you shift the ratio from ten parts A to ten parts B. We run them on the same clay body, on the same shelf and in the same firing, then keep the tiles in a ring binder with the firing log number written on the back.'],
    ['Trimming feet on a leather-hard pot', 'Maya Lindqvist', '', 'Wait until the clay no longer prints when you touch it with a damp finger but still cuts cleanly. Centre the pot gently on the wheel head and secure it with three lumps of clay. Take light passes, check the foot ring with a ruler, and leave a little thickness at the base.'],
    ['How we clean a studio in thirty minutes', 'Tom Okafor', 'Running a studio', 'Everyone who throws on a Saturday stays for the last half hour. One person wipes the wheels, one mops the floor around the splash pans, one empties the buckets into the settling system. When the six of us share the job the studio is clean before the tea is cold.'],
    ['Reclaiming clay scraps without a puddle', 'Maya Lindqvist', 'Clay', 'Dry scraps go into a lidded bucket until they crumble. Add water by weight, cover the bucket and leave it overnight, then mix with a drill paddle or your hands until it looks like thin cream. Pour it into a plaster bat and wait until it firms up to a workable state.'],
    ['Choosing your first pottery wheel', 'Tom Okafor', '', 'Look at the watts, the wheel head size, the splash pan and the noise. A 300 watt wheel is fine for eight kilogram bowls but will slow down on bigger centred pieces. Ask whether spare parts are sold locally and whether the peddle can be replaced without shipping the whole machine.'],
    ['Our clay body for mugs and bowls', 'Maya Lindqvist', 'Clay', 'The stoneware we use matures at cone 6 and throws well at two kilograms. It contains grog that keeps tall pots from slumping on the wheel, and it takes the celadon and satin glazes on the shop shelves without pinholing.'],
    ['Planning a glaze firing day', 'Tom Okafor', 'Firing', 'Load the bottom shelf with the tall pieces and the pieces that need the most heat. Leave a finger width between pots and at least two centimetres from the elements. Check that every cone is visible through the spy holes, then start the slow program in the morning so the cool-down finishes before night.'],
    ['Gift cards and workshop bookings for the new year', 'Maya Lindqvist', '', 'Gift cards can be used for open studio hours, the six-week beginner course or anything in the shop. Workshop dates for January and February are online now. Each course keeps the group to six people so everyone gets time on a wheel.'],
    ['Fix a wobbly handle before it cracks', 'Tom Okafor', '', 'Pull handles from the same wet clay as the cup and attach them when both are leather hard. Score both surfaces, add a little slip, press the join from the inside and smooth the outside with a damp finger. Wrap the mug overnight so the join dries at the same speed as the cup.'],
    ['Photographing your pots with a phone', 'Maya Lindqvist', 'Running a studio', 'Put the pot on a sheet of grey card by a north-facing window or in open shade. Turn off the flash, tap on the pot to set exposure and keep the camera level with the middle of the piece. A grey card behind the pot keeps the colours closer to the real glaze.'],
    ['Thank you for a good year on Harbour Lane', 'Tom Okafor', 'Running a studio', 'Thank you to everyone who threw, glazed, fired, bought and washed up this year. We opened 41 kiln loads, ran 18 beginner courses and fired more than 2,000 pieces. The studio reopens on 2 January with new shelves and a second spray booth.']
  ];
  function sampleFeed(todayStr) {
    var base = todayStr ? parseDateMs(todayStr + 'T10:00:00Z') : Date.UTC(new Date().getUTCFullYear(), new Date().getUTCMonth(), new Date().getUTCDate(), 10, 0, 0);
    if (base == null) base = Date.UTC(2026, 11, 27, 10, 0, 0);
    var out = '<?xml version="1.0" encoding="UTF-8"?>' +
      '<rss xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:content="http://purl.org/rss/1.0/modules/content/" xmlns:atom="http://www.w3.org/2005/Atom" version="2.0"><channel>' +
      '<title><![CDATA[Harbour Lane Pottery]]></title>' +
      '<description><![CDATA[Notes from a small pottery studio: throwing, glazing, firing and running classes. Sample feed with invented posts.]]></description>' +
      '<link>https://www.harbourlane-pottery.example/blog</link>' +
      '<language>en</language>' +
      '<lastBuildDate>' + fmtRfc(base) + '</lastBuildDate>' +
      '<atom:link href="https://www.harbourlane-pottery.example/blog-feed.xml" rel="self" type="application/rss+xml"/>';
    SAMPLE_POSTS.forEach(function (p, i) {
      var title = p[0], author = p[1], cat = p[2], text = p[3];
      var ms = base - (i * 3 + 1) * 86400000;
      var full = text + ' ' + text + ' ' + text;
      var desc;
      if (i < 14) {
        // cut off by Wix at about 500 characters, ending with "..."
        var cut = full.slice(0, 497).replace(/\s+\S*$/, '');
        desc = cut + '...';
        if (desc.length > 500) desc = desc.slice(0, 496) + '...';
      } else {
        desc = text;
        if (desc.length > 470) desc = desc.slice(0, desc.lastIndexOf(' ', 440)) + '.';
      }
      var slug = slugify(title) || ('post-' + (i + 1));
      var img = 'https://static.wixstatic.com/media/sample-harbourlane-' + pad2(i + 1) + '~mv2.jpg/v1/fit/w_1000,h_1000,al_c,q_80/file.jpg';
      out += '<item>' +
        '<title><![CDATA[' + title + ']]></title>' +
        '<description><![CDATA[' + desc + ']]></description>' +
        '<link>https://www.harbourlane-pottery.example/post/' + slug + '</link>' +
        '<guid isPermaLink="false">sampleharbourlane' + pad2(i + 1) + '</guid>' +
        '<pubDate>' + fmtRfc(ms) + '</pubDate>' +
        '<enclosure url="' + img + '" length="0" type="image/jpeg"/>' +
        '<dc:creator>' + author + '</dc:creator>' +
        (cat ? '<category><![CDATA[' + cat + ']]></category>' : '') +
        '</item>';
    });
    out += '</channel></rss>';
    return out;
  }

  return {
    parseXml: parseXml,
    parseFeed: parseFeed,
    feedCheck: feedCheck,
    buildWxr: buildWxr,
    wxrSummary: wxrSummary,
    authorPlan: authorPlan,
    postHtml: postHtml,
    excerptNote: excerptNote,
    uniqueSlugs: uniqueSlugs,
    slugify: slugify,
    slugFromLink: slugFromLink,
    sampleFeed: sampleFeed,
    fmtRfc: fmtRfc,
    fmtIso: fmtIso,
    fmtGmt: fmtGmt
  };
});
