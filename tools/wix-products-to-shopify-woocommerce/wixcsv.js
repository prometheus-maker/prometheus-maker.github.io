/* Wix Stores product CSV -> Shopify product CSV / WooCommerce product CSV.
 * No dependencies, runs in the browser (window.WixProducts) and in Node (require).
 * Every file stays in the browser: this module only parses text and builds text. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.WixProducts = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  var SHOPIFY_COLUMNS = [
    'Handle', 'Title', 'Body (HTML)', 'Vendor', 'Product Category', 'Type', 'Tags', 'Published',
    'Option1 Name', 'Option1 Value', 'Option2 Name', 'Option2 Value', 'Option3 Name', 'Option3 Value',
    'Variant SKU', 'Variant Grams', 'Variant Inventory Tracker', 'Variant Inventory Qty',
    'Variant Inventory Policy', 'Variant Fulfillment Service', 'Variant Price', 'Variant Compare At Price',
    'Variant Requires Shipping', 'Variant Taxable', 'Variant Barcode',
    'Image Src', 'Image Position', 'Image Alt Text', 'Gift Card', 'SEO Title', 'SEO Description',
    'Google Shopping / Google Product Category', 'Google Shopping / Gender', 'Google Shopping / Age Group',
    'Google Shopping / MPN', 'Google Shopping / Condition', 'Google Shopping / Custom Product',
    'Google Shopping / Custom Label 0', 'Google Shopping / Custom Label 1', 'Google Shopping / Custom Label 2',
    'Google Shopping / Custom Label 3', 'Google Shopping / Custom Label 4',
    'Variant Image', 'Variant Weight Unit', 'Variant Tax Code', 'Cost per item', 'Status'
  ];

  var WOO_WEIGHT_TO_KG = { kg: 1, g: 0.001, lb: 0.45359237, lbs: 0.45359237, oz: 0.028349523125 };
  var WIX_WEIGHT_TO_G = { kg: 1000, g: 1, lb: 453.59237, lbs: 453.59237, oz: 28.349523125 };
  var DIM_TO_CM = { mm: 0.1, cm: 1, m: 100, in: 2.54, ft: 30.48, yd: 91.44 };

  function has(obj, key) { return Object.prototype.hasOwnProperty.call(obj, key); }

  function normKey(s) {
    return String(s == null ? '' : s).replace(/^\ufeff/, '').replace(/\u00a0/g, ' ')
      .trim().toLowerCase().replace(/[\s_]+/g, '');
  }

  function trimCell(s) { return String(s == null ? '' : s).replace(/\u00a0/g, ' ').trim(); }

  /* ---------- CSV ---------- */

  function detectDelimiter(text) {
    var line = '', inQ = false;
    for (var i = 0; i < text.length; i++) {
      var ch = text[i];
      if (ch === '"') { if (inQ && text[i + 1] === '"') i++; else inQ = !inQ; }
      else if (!inQ && (ch === '\n' || ch === '\r')) { if (line.trim()) break; }
      else if (!inQ) line += ch;
    }
    var counts = { ',': 0, ';': 0, '\t': 0 };
    inQ = false;
    for (var j = 0; j < line.length; j++) {
      var c = line[j];
      if (c === '"') inQ = !inQ;
      else if (!inQ && has(counts, c)) counts[c]++;
    }
    var best = ',', bn = -1;
    Object.keys(counts).forEach(function (d) { if (counts[d] > bn) { bn = counts[d]; best = d; } });
    return bn > 0 ? best : ',';
  }

  function parseCsv(text) {
    var s = String(text == null ? '' : text).replace(/^\ufeff/, '');
    if (!s.trim()) return { delimiter: ',', rows: [] };
    var delim = detectDelimiter(s);
    var rows = [], row = [], cell = '', inQ = false, i = 0, n = s.length;
    while (i < n) {
      var ch = s[i];
      if (inQ) {
        if (ch === '"') {
          if (s[i + 1] === '"') { cell += '"'; i += 2; continue; }
          inQ = false; i++; continue;
        }
        cell += ch; i++; continue;
      }
      if (ch === '"' && cell === '') { inQ = true; i++; continue; }
      if (ch === delim) { row.push(cell); cell = ''; i++; continue; }
      if (ch === '\r' || ch === '\n') {
        if (ch === '\r' && s[i + 1] === '\n') i++;
        row.push(cell); cell = '';
        if (!(row.length === 1 && row[0] === '')) rows.push(row);
        row = []; i++; continue;
      }
      cell += ch; i++;
    }
    if (inQ || cell !== '' || row.length) {
      row.push(cell);
      if (!(row.length === 1 && row[0] === '')) rows.push(row);
    }
    return { delimiter: delim, rows: rows };
  }

  function csvCell(v) {
    var s = v == null ? '' : String(v);
    if (/[",\r\n]/.test(s) || /^\s|\s$/.test(s)) return '"' + s.replace(/"/g, '""') + '"';
    return s;
  }

  function formatCsv(columns, rows) {
    var lines = [columns.map(csvCell).join(',')];
    rows.forEach(function (r) { lines.push(columns.map(function (c) { return csvCell(r[c]); }).join(',')); });
    return lines.join('\r\n') + '\r\n';
  }

  /* ---------- small helpers ---------- */

  function escHtml(s) {
    return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }

  function plainToHtml(text) {
    var t = String(text == null ? '' : text).replace(/\r\n?/g, '\n').trim();
    if (!t) return '';
    return t.split(/\n{2,}/).map(function (para) {
      return '<p>' + escHtml(para).replace(/\n/g, '<br>') + '</p>';
    }).join('');
  }

  function descriptionToHtml(raw) {
    var t = String(raw == null ? '' : raw).trim();
    if (!t) return '';
    if (/<[a-z][^>]*>/i.test(t)) return t;
    return plainToHtml(t);
  }

  function round(n, d) {
    var f = Math.pow(10, d == null ? 2 : d);
    return Math.round((n + Number.EPSILON) * f) / f;
  }

  function parseMoney(v) {
    var s = trimCell(v);
    if (!s) return null;
    s = s.replace(/\s/g, '').replace(/[$€£¥₹₪₩₫฿₱]/g, '');
    if (/^-?\d{1,3}(,\d{3})+(\.\d+)?$/.test(s)) s = s.replace(/,/g, '');
    if (!/^-?\d+(\.\d+)?$/.test(s)) return null;
    var n = parseFloat(s);
    return isFinite(n) ? n : null;
  }

  function parseNum(v) {
    var s = trimCell(v).replace(/\s/g, '');
    if (!s) return null;
    if (/^-?\d{1,3}(,\d{3})+(\.\d+)?$/.test(s)) s = s.replace(/,/g, '');
    if (!/^-?\d+(\.\d+)?$/.test(s)) return null;
    var n = parseFloat(s);
    return isFinite(n) ? n : null;
  }

  function parseVisible(v) {
    var s = trimCell(v).toLowerCase();
    if (!s) return true;
    if (s === 'false' || s === '0' || s === 'no' || s === 'f') return false;
    return true;
  }

  function parseInventory(v) {
    var s = trimCell(v).toLowerCase().replace(/[\s_-]+/g, '');
    if (!s) return { mode: 'unknown', qty: null };
    if (s === 'instock' || s === 'unlimited' || s === 'infinitestock') return { mode: 'unlimited', qty: null };
    if (s === 'outofstock' || s === 'soldout') return { mode: 'outofstock', qty: null };
    if (/^-?\d+$/.test(s)) {
      var n = parseInt(s, 10);
      return { mode: 'qty', qty: n < 0 ? 0 : n };
    }
    return { mode: 'unknown', qty: null };
  }

  function normalizeChoice(v) {
    var s = trimCell(v);
    if (!s) return '';
    var m = /^#?[0-9a-fA-F]{3,8}\s*:\s*(.+)$/.exec(s);
    if (m) return m[1].trim();
    return s;
  }

  function splitChoices(v) {
    return String(v == null ? '' : v).split(';').map(normalizeChoice).filter(function (x, i, a) { return x && a.indexOf(x) === i; });
  }

  function slugify(s) {
    var t = String(s == null ? '' : s).normalize('NFKD').replace(/[\u0300-\u036f]/g, '')
      .toLowerCase().replace(/&/g, ' and ').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
    if (t.length > 60) t = t.slice(0, 60).replace(/-+$/, '');
    return t || 'product';
  }

  function uniqueFrom(base, used) {
    var key = String(base).toLowerCase();
    if (!key) return '';
    if (!has(used, key)) { used[key] = true; return base; }
    var i = 2;
    while (has(used, (base + '-' + i).toLowerCase())) i++;
    used[(base + '-' + i).toLowerCase()] = true;
    return base + '-' + i;
  }

  function weightGrams(w, unit) {
    if (w == null || !isFinite(w)) return null;
    var f = WIX_WEIGHT_TO_G[unit] || 1000;
    return w * f;
  }

  function formatPrice(n) {
    if (n == null || !isFinite(n)) return '';
    return round(n, 2).toFixed(2);
  }

  function formatNum(n, digits) {
    if (n == null || !isFinite(n)) return '';
    return String(round(n, digits == null ? 3 : digits));
  }

  function isUrl(s) { return /^https?:\/\//i.test(s); }

  function mediaToUrl(raw) {
    var s = trimCell(raw);
    if (!s) return { url: '', converted: false };
    if (isUrl(s)) return { url: s, converted: false };
    var id = s;
    if (/^wix:image:\/\//i.test(id)) {
      id = id.replace(/^wix:image:\/\/[^/]*\//i, '');
      var hash = id.indexOf('#');
      if (hash !== -1) id = id.slice(0, hash);
    }
    id = id.replace(/^\/+/, '');
    if (!id) return { url: '', converted: false };
    return { url: 'https://static.wixstatic.com/media/' + id, converted: true };
  }

  /* ---------- Wix CSV parser (old "handleId" layout + new "handle" layout) ---------- */

  function buildSchema(headerRow) {
    var cols = {};
    headerRow.forEach(function (h, idx) {
      var k = normKey(h);
      if (k && !has(cols, k)) cols[k] = idx;
    });
    var layout = has(cols, 'handleid') ? 'old' : (has(cols, 'handle') ? 'new' : null);
    var schema = {
      layout: layout, cols: cols,
      optName: {}, optChoice: {}, optDesc: {}, optType: {},
      infoTitle: {}, infoDesc: {},
      modName: {}, modType: {}, modDesc: {}, modLimit: {}, modMandatory: {},
      custName: {}, custLimit: {}, custMandatory: {}
    };
    if (!layout) return schema;
    function numMap(re, target) {
      Object.keys(cols).forEach(function (k) {
        var m = re.exec(k);
        if (m) {
          var n = parseInt(m[1] || m[2], 10);
          if (n >= 1 && n <= 60) target[n] = cols[k];
        }
      });
    }
    numMap(/^productoptionname(?:\[(\d+)\]|(\d+))$/, schema.optName);
    numMap(/^productoptiontype(?:\[(\d+)\]|(\d+))$/, schema.optType);
    numMap(/^(?:productoptionchoices|productoptiondescription)(?:\[(\d+)\]|(\d+))$/, schema.optChoice);
    numMap(/^productoptiondescription(?:\[(\d+)\]|(\d+))$/, schema.optDesc);
    numMap(/^modifiername(?:\[(\d+)\]|(\d+))$/, schema.modName);
    numMap(/^modifiertype(?:\[(\d+)\]|(\d+))$/, schema.modType);
    numMap(/^modifierdescription(?:\[(\d+)\]|(\d+))$/, schema.modDesc);
    numMap(/^modifiercharlimit(?:\[(\d+)\]|(\d+))$/, schema.modLimit);
    numMap(/^modifiermandatory(?:\[(\d+)\]|(\d+))$/, schema.modMandatory);
    numMap(/^customtextfield(?:\[(\d+)\]|(\d+))$/, schema.custName);
    numMap(/^customtextcharlimit(?:\[(\d+)\]|(\d+))$/, schema.custLimit);
    numMap(/^customtextmandatory(?:\[(\d+)\]|(\d+))$/, schema.custMandatory);
    numMap(/^additionalinfotitle(?:\[(\d+)\]|(\d+))$/, schema.infoTitle);
    numMap(/^additionalinfodescription(?:\[(\d+)\]|(\d+))$/, schema.infoDesc);
    return schema;
  }

  function cellAt(row, idx) { return idx == null ? '' : trimCell(row[idx]); }

  function parseWix(text) {
    var parsed = parseCsv(text);
    var rows = parsed.rows;
    if (!rows.length) return { ok: false, error: 'Paste or drop a Wix products CSV file first.' };
    var header = rows[0];
    var schema = buildSchema(header);
    if (!schema.layout) {
      return { ok: false, error: 'This does not look like a Wix Stores product export. The header row needs handleId (older exports) or handle (current exports), plus fieldType and name. In Wix go to Store Products, More Actions, Export.' };
    }
    var C = schema.cols;
    function col(name) { return has(C, name) ? C[name] : null; }
    var ix = {
      handle: col('handleid') != null ? col('handleid') : col('handle'),
      fieldType: col('fieldtype'), name: col('name'), visible: col('visible'),
      description: schema.layout === 'old' ? col('description') : (col('plaindescription') != null ? col('plaindescription') : col('description')),
      categorySlugs: schema.layout === 'old' ? col('collection') : (col('categoryslugs') != null ? col('categoryslugs') : col('collection')),
      primaryCategory: col('primarycategoryslug'),
      media: schema.layout === 'old' ? col('productimageurl') : (col('media') != null ? col('media') : col('productimageurl')),
      mediaAlt: col('mediaalttext'),
      ribbon: col('ribbon'), brand: col('brand'),
      price: col('price'), surcharge: col('surcharge'),
      strikethrough: col('strikethroughprice') != null ? col('strikethroughprice') : col('compareatprice'),
      discountMode: col('discountmode'), discountValue: col('discountvalue'),
      cost: col('cost'), inventory: col('inventory'), sku: col('sku'), barcode: col('barcode'),
      weight: col('weight'),
      packageLength: col('packagelength'), packageWidth: col('packagewidth'), packageHeight: col('packageheight'), packageUnit: col('packageunit'),
      seoTitle: col('seotitle'), seoDescription: col('seodescription')
    };

    var warnings = [];
    var stats = {
      layout: schema.layout === 'old' ? 'old (handleId, 53 columns)' : 'new (handle, current export)',
      productRows: 0, variantRows: 0, mediaRows: 0, unknownRows: 0, skippedGroups: 0,
      mediaIdsConverted: 0, expandedProducts: 0, expandedVariants: 0,
      productsWithModifiers: 0, productsWithCustomFields: 0, productsWithInfoSections: 0,
      hidden: 0, onSale: 0, outOfStock: 0, unlimitedStock: 0, trackedStock: 0,
      missingPrice: 0, zeroPrice: 0, missingSku: 0, missingName: 0
    };

    var groups = [], byHandle = {};
    for (var r = 1; r < rows.length; r++) {
      var row = rows[r];
      if (!row || !row.length) continue;
      var any = false;
      for (var q = 0; q < row.length; q++) { if (trimCell(row[q])) { any = true; break; } }
      if (!any) continue;
      var handle = cellAt(row, ix.handle);
      if (!handle) {
        var nm = cellAt(row, ix.name);
        if (nm) handle = '__row_' + r;
        else { stats.unknownRows++; continue; }
        warnings.push('Row ' + (r + 1) + ' has no handle; treated as its own product.');
      }
      var g = byHandle[handle];
      if (!g) { g = { handle: handle, rows: [] }; byHandle[handle] = g; groups.push(g); }
      g.rows.push({ row: row, line: r + 1 });
    }

    function getOptionKeys() {
      var keys = {};
      [schema.optName, schema.optChoice, schema.optDesc].forEach(function (m) {
        Object.keys(m).forEach(function (k) { keys[k] = true; });
      });
      return Object.keys(keys).map(Number).sort(function (a, b) { return a - b; });
    }
    var optKeys = getOptionKeys();

    function slotName(row, n) {
      var nm = cellAt(row, schema.optName[n]);
      return nm;
    }
    function slotChoiceCol(n) {
      return schema.optChoice[n] != null ? schema.optChoice[n] : schema.optDesc[n];
    }

    var products = [];
    groups.forEach(function (g) {
      var productRow = null, variantList = [], mediaEntries = [];
      g.rows.forEach(function (rr) {
        var ft = cellAt(rr.row, ix.fieldType).toLowerCase();
        if (ft === 'product' || ft === 'productrow') {
          if (!productRow) productRow = rr; else stats.productRows++;
        } else if (ft === 'variant') {
          variantList.push(rr);
        } else if (ft === 'media') {
          mediaEntries.push(rr);
        } else if (ft === 'additionalinfosection' || ft === 'additional_info_section' || ft === 'infosection') {
          /* handled below via indexed columns */
        } else if (!ft) {
          if (cellAt(rr.row, ix.name)) { if (!productRow) productRow = rr; }
          else if (cellAt(rr.row, ix.media)) mediaEntries.push(rr);
          else stats.unknownRows++;
        } else {
          stats.unknownRows++;
        }
      });
      if (!productRow) {
        stats.skippedGroups++;
        warnings.push('Handle "' + g.handle + '" has no Product row; skipped.');
        return;
      }
      stats.productRows++;
      stats.variantRows += variantList.length;
      stats.mediaRows += mediaEntries.length;

      var pr = productRow.row;
      var pName = cellAt(pr, ix.name) || cellAt(pr, ix.handle);
      if (!cellAt(pr, ix.name)) { stats.missingName++; warnings.push('Product "' + g.handle + '" has no name; used its handle as the title.'); }
      var visible = ix.visible != null ? parseVisible(pr[ix.visible]) : true;
      if (!visible) stats.hidden++;

      var descRaw = ix.description != null ? String(pr[ix.description] == null ? '' : pr[ix.description]) : '';
      var descriptionHtml = descriptionToHtml(descRaw);

      /* categories */
      var cats = [];
      if (ix.primaryCategory != null) { var pc = cellAt(pr, ix.primaryCategory); if (pc) cats.push(pc); }
      if (ix.categorySlugs != null) {
        cellAt(pr, ix.categorySlugs).split(';').forEach(function (c) {
          c = c.trim(); if (c && cats.indexOf(c) === -1) cats.push(c);
        });
      }

      /* prices */
      var basePrice = parseMoney(pr[ix.price]);
      var discMode = (ix.discountMode != null ? cellAt(pr, ix.discountMode) : '').toUpperCase();
      var discVal = ix.discountValue != null ? parseMoney(pr[ix.discountValue]) : null;
      var discActive = schema.layout === 'old' && discVal != null && discVal > 0 &&
        (discMode === 'PERCENT' || discMode === 'AMOUNT' || discMode === '');
      if (schema.layout === 'old' && discActive && discMode === '') discMode = 'AMOUNT';
      function applyDiscount(base) {
        if (base == null || !discActive) return base;
        if (discMode === 'PERCENT') return round(base * (1 - Math.min(discVal, 100) / 100), 2);
        return round(base - discVal, 2);
      }
      var productCompare = null, productCurrent = basePrice;
      if (schema.layout === 'old') {
        if (basePrice != null && discActive) {
          productCurrent = applyDiscount(basePrice);
          if (productCurrent != null && productCurrent < basePrice) productCompare = basePrice;
          else productCurrent = basePrice;
        }
      } else {
        var strike = parseMoney(pr[ix.strikethrough]);
        if (basePrice != null && strike != null && strike > basePrice) { productCompare = strike; productCurrent = basePrice; }
      }
      if (productCurrent != null && productCompare != null && productCompare > productCurrent) stats.onSale++;

      var cost = ix.cost != null ? parseMoney(pr[ix.cost]) : null;
      var weight = ix.weight != null ? parseNum(pr[ix.weight]) : null;
      var barcode = ix.barcode != null ? cellAt(pr, ix.barcode) : '';
      var sku = ix.sku != null ? cellAt(pr, ix.sku) : '';
      var ribbon = ix.ribbon != null ? cellAt(pr, ix.ribbon) : '';
      var brand = ix.brand != null ? cellAt(pr, ix.brand) : '';
      var seoTitle = ix.seoTitle != null ? cellAt(pr, ix.seoTitle) : '';
      var seoDescription = ix.seoDescription != null ? cellAt(pr, ix.seoDescription) : '';
      var dims = {
        length: ix.packageLength != null ? parseNum(pr[ix.packageLength]) : null,
        width: ix.packageWidth != null ? parseNum(pr[ix.packageWidth]) : null,
        height: ix.packageHeight != null ? parseNum(pr[ix.packageHeight]) : null,
        unit: (ix.packageUnit != null ? trimCell(pr[ix.packageUnit]) : '').toLowerCase() || 'cm'
      };
      if (dims.length != null && dims.width != null && dims.height != null && !has(DIM_TO_CM, dims.unit)) {
        warnings.push('Product "' + pName + '": package unit "' + dims.unit + '" is not known; dimensions treated as cm.');
        dims.unit = 'cm';
      }
      var productInv = parseInventory(pr[ix.inventory]);

      /* options */
      var slots = [];
      optKeys.forEach(function (n) {
        var nm = slotName(pr, n);
        var choiceRaw = cellAt(pr, slotChoiceCol(n));
        var vals = splitChoices(choiceRaw);
        if (nm || vals.length) slots.push({ n: n, name: nm || ('Option ' + (slots.length + 1)), values: vals });
      });
      var slotByN = {};
      slots.forEach(function (s, i) { slotByN[s.n] = i; });

      /* modifiers / custom fields / info sections */
      var modifiers = [];
      Object.keys(schema.modName).map(Number).sort(function (a, b) { return a - b; }).forEach(function (n) {
        var nm = cellAt(pr, schema.modName[n]);
        if (nm) modifiers.push({
          name: nm,
          type: cellAt(pr, schema.modType[n]),
          description: cellAt(pr, schema.modDesc[n]),
          charLimit: schema.modLimit[n] != null ? cellAt(pr, schema.modLimit[n]) : '',
          mandatory: schema.modMandatory[n] != null ? cellAt(pr, schema.modMandatory[n]) : ''
        });
      });
      if (modifiers.length) stats.productsWithModifiers++;
      var customFields = [];
      Object.keys(schema.custName).map(Number).sort(function (a, b) { return a - b; }).forEach(function (n) {
        var nm = cellAt(pr, schema.custName[n]);
        if (nm) customFields.push({
          name: nm,
          charLimit: schema.custLimit[n] != null ? cellAt(pr, schema.custLimit[n]) : '',
          mandatory: schema.custMandatory[n] != null ? cellAt(pr, schema.custMandatory[n]) : ''
        });
      });
      if (customFields.length) stats.productsWithCustomFields++;
      var infoSections = [];
      Object.keys(schema.infoTitle).map(Number).sort(function (a, b) { return a - b; }).forEach(function (n) {
        var tt = cellAt(pr, schema.infoTitle[n]);
        var dd = schema.infoDesc[n] != null ? trimCell(pr[schema.infoDesc[n]]) : '';
        if (tt || dd) infoSections.push({ title: tt || 'More info', html: descriptionToHtml(dd) });
      });
      if (infoSections.length) stats.productsWithInfoSections++;

      /* media / images */
      var images = [], imageIdx = {};
      function addImage(rawUrl, alt) {
        var res = mediaToUrl(rawUrl);
        if (!res.url) return '';
        if (res.converted) stats.mediaIdsConverted++;
        if (has(imageIdx, res.url)) {
          if (!images[imageIdx[res.url]].alt && alt) images[imageIdx[res.url]].alt = alt;
          return res.url;
        }
        imageIdx[res.url] = images.length;
        images.push({ url: res.url, alt: alt || '' });
        return res.url;
      }
      if (schema.layout === 'old') {
        g.rows.forEach(function (rr) {
          if (ix.media == null) return;
          var raw = cellAt(rr.row, ix.media);
          if (!raw) return;
          var alt = ix.mediaAlt != null ? cellAt(rr.row, ix.mediaAlt) : '';
          raw.split(';').forEach(function (u) { if (u.trim()) addImage(u.trim(), alt); });
        });
      } else {
        g.rows.forEach(function (rr) {
          if (ix.media == null) return;
          var raw = cellAt(rr.row, ix.media);
          if (!raw) return;
          var alt = ix.mediaAlt != null ? cellAt(rr.row, ix.mediaAlt) : '';
          raw.split(';').forEach(function (u) { if (u.trim()) addImage(u.trim(), alt); });
        });
      }

      function variantFields(vr, isSimple) {
        var vprice = ix.price != null ? parseMoney(vr[ix.price]) : null;
        var vcur, vcmp;
        if (schema.layout === 'old') {
          var surcharge = ix.surcharge != null ? parseMoney(vr[ix.surcharge]) : null;
          if (surcharge == null) surcharge = 0;
          var pbase = vprice != null ? vprice : basePrice;
          if (pbase != null) {
            var reg = round(pbase + surcharge, 2);
            if (discActive) {
              var sale = round(applyDiscount(pbase) + surcharge, 2);
              if (sale < reg) { vcur = sale; vcmp = reg; } else { vcur = reg; vcmp = null; }
            } else { vcur = reg; vcmp = null; }
          } else { vcur = null; vcmp = null; }
        } else {
          var vb = vprice != null ? vprice : basePrice;
          var vstrike = ix.strikethrough != null ? parseMoney(vr[ix.strikethrough]) : null;
          if (vstrike == null) vstrike = ix.strikethrough != null ? parseMoney(pr[ix.strikethrough]) : null;
          if (vb != null && vstrike != null && vstrike > vb) { vcur = vb; vcmp = vstrike; }
          else { vcur = vb; vcmp = null; }
        }
        var vsku = ix.sku != null ? cellAt(vr, ix.sku) : '';
        var vinv = parseInventory(ix.inventory != null ? vr[ix.inventory] : '');
        if (vinv.mode === 'unknown') vinv = productInv;
        var vweight = ix.weight != null ? parseNum(vr[ix.weight]) : null;
        if (vweight == null) vweight = weight;
        var vcost = ix.cost != null ? parseMoney(vr[ix.cost]) : null;
        if (vcost == null) vcost = cost;
        var vbarcode = ix.barcode != null ? cellAt(vr, ix.barcode) : '';
        if (!vbarcode && isSimple) vbarcode = barcode;
        return { sku: vsku, price: vcur, compareAt: vcmp, inventory: vinv, weight: vweight, cost: vcost, barcode: vbarcode };
      }

      var options = slots.map(function (s) { return { name: s.name, values: s.values.slice() }; });
      var variants = [];
      var hasVariantRows = variantList.length > 0;
      if (hasVariantRows) {
        /* variant rows may name options the product row left blank */
        variantList.forEach(function (rr) {
          optKeys.forEach(function (n) {
            if (has(slotByN, n)) return;
            var nm = slotName(rr.row, n);
            var val = cellAt(rr.row, slotChoiceCol(n));
            if (nm || val) {
              slotByN[n] = slots.length;
              slots.push({ n: n, name: nm || ('Option ' + (slots.length + 1)), values: [] });
              options.push({ name: slots[slots.length - 1].name, values: [] });
            }
          });
        });
        variantList.forEach(function (rr) {
          var vr = rr.row;
          var values = slots.map(function (s) {
            var raw = cellAt(vr, slotChoiceCol(s.n));
            var val = normalizeChoice(raw);
            if (val && options[slotByN[s.n]].values.indexOf(val) === -1) options[slotByN[s.n]].values.push(val);
            return val;
          });
          var f = variantFields(vr, false);
          var vimg = '';
          if (ix.media != null) {
            var rawImg = cellAt(vr, ix.media);
            if (rawImg) { var first = rawImg.split(';')[0].trim(); var u = mediaToUrl(first); if (u.url) vimg = u.url; }
          }
          variants.push({
            sku: f.sku, price: f.price, compareAt: f.compareAt, inventory: f.inventory,
            weight: f.weight, cost: f.cost, barcode: f.barcode, image: vimg, values: values
          });
        });
        if (options.length === 0) {
          /* variant rows with no option columns at all: give each row its own single option */
          options = [{ name: 'Option', values: variants.map(function (v, i) { return 'Variant ' + (i + 1); }) }];
          variants.forEach(function (v, i) { v.values = ['Variant ' + (i + 1)]; });
        }
        if (variants.length === 1 && !variants[0].sku && sku) variants[0].sku = sku;
      } else if (options.length) {
        /* options on the product row but no variant rows: expand combinations, like Wix's variant grid */
        var usable = slots.filter(function (s) { return s.values.length > 0; });
        if (usable.length) {
          options = usable.map(function (s) { return { name: s.name, values: s.values.slice() }; });
          var combos = [{}];
          var total = 1;
          options.forEach(function (o) { total *= o.values.length; });
          if (total > 500) {
            warnings.push('Product "' + pName + '" has ' + total + ' option combinations; only the first 500 were written.');
            total = 500;
          }
          options.forEach(function (o, oi) {
            var next = [];
            combos.forEach(function (c) {
              o.values.forEach(function (val) {
                if (next.length < total) { var cc = {}; Object.keys(c).forEach(function (k) { cc[k] = c[k]; }); cc[oi] = val; next.push(cc); }
              });
            });
            combos = next;
          });
          combos.forEach(function (c) {
            variants.push({
              sku: '', price: productCurrent, compareAt: productCompare, inventory: productInv,
              weight: weight, cost: cost, barcode: '', image: '',
              values: options.map(function (o, oi) { return c[oi]; })
            });
          });
          stats.expandedProducts++;
          stats.expandedVariants += variants.length;
        } else {
          options = [];
        }
      }

      if (productCurrent == null) stats.missingPrice++;
      else if (productCurrent === 0) stats.zeroPrice++;
      if (!sku && !variants.some(function (v) { return v.sku; })) stats.missingSku++;
      if (productInv.mode === 'qty') stats.trackedStock++;
      else if (productInv.mode === 'unlimited') stats.unlimitedStock++;
      else if (productInv.mode === 'outofstock') stats.outOfStock++;

      products.push({
        handle: g.handle, name: pName, visible: visible, descriptionHtml: descriptionHtml,
        categories: cats, brand: brand, sku: sku, ribbon: ribbon, seoTitle: seoTitle, seoDescription: seoDescription,
        price: productCurrent, compareAt: productCompare, weight: weight, cost: cost, barcode: barcode,
        dimensions: dims, inventory: productInv, options: options, variants: variants,
        images: images, modifiers: modifiers, customFields: customFields, infoSections: infoSections,
        expanded: !hasVariantRows && variants.length > 0
      });
    });

    if (!products.length) {
      return { ok: false, error: 'No product rows found. A Wix products export has rows with fieldType PRODUCT (older exports: Product).' };
    }
    stats.products = products.length;
    stats.simple = products.filter(function (p) { return !p.variants.length; }).length;
    stats.variable = products.filter(function (p) { return p.variants.length > 0; }).length;
    stats.outputVariants = products.reduce(function (a, p) { return a + Math.max(1, p.variants.length); }, 0);
    stats.images = products.reduce(function (a, p) { return a + p.images.length; }, 0);
    stats.priced = products.reduce(function (a, p) {
      if (p.variants.length) return a + p.variants.filter(function (v) { return v.price != null && v.price >= 0; }).length;
      return a + (p.price != null && p.price >= 0 ? 1 : 0);
    }, 0);
    return { ok: true, layout: schema.layout, products: products, stats: stats, warnings: warnings };
  }

  /* ---------- shared product helpers ---------- */

  function productBodyHtml(p, opts) {
    var html = p.descriptionHtml || '';
    if (opts && opts.appendInfoSections && p.infoSections && p.infoSections.length) {
      p.infoSections.forEach(function (s) {
        html += (html ? '\n' : '') + '<h3>' + escHtml(s.title) + '</h3>' + (s.html || '');
      });
    }
    return html;
  }

  function productTags(p) {
    var tags = (p.categories || []).slice();
    if (p.ribbon) {
      var r = p.ribbon.replace(/,/g, ' ').trim();
      if (r && tags.indexOf(r) === -1) tags.push(r);
    }
    return tags;
  }

  function lineInventory(inv) {
    inv = inv || { mode: 'unknown', qty: null };
    if (inv.mode === 'qty') return { inStock: '1', stock: String(inv.qty), shopifyTracker: 'shopify', shopifyQty: String(inv.qty) };
    if (inv.mode === 'outofstock') return { inStock: '0', stock: '0', shopifyTracker: 'shopify', shopifyQty: '0' };
    return { inStock: '1', stock: '', shopifyTracker: '', shopifyQty: '' };
  }

  function pricePair(price, compareAt) {
    if (price == null || !isFinite(price)) return null;
    var onSale = compareAt != null && isFinite(compareAt) && compareAt > price;
    return { current: round(price, 2), compareAt: onSale ? round(compareAt, 2) : null };
  }

  /* ---------- Shopify product CSV ---------- */

  function buildShopify(parseResult, opts) {
    opts = opts || {};
    var unit = opts.weightUnit || 'kg';
    if (!has(WIX_WEIGHT_TO_G, unit)) unit = 'kg';
    var rows = [], excluded = [], usedHandles = {};
    var stats = { products: 0, variants: 0, imageRows: 0, excluded: 0, images: 0, weights: 0, onSale: 0, drafts: 0 };

    parseResult.products.forEach(function (p, pi) {
      var name = p.name || p.handle || 'Product';
      var variable = p.variants.length > 0;
      var variants = variable ? p.variants : [{
        sku: p.sku, price: p.price, compareAt: p.compareAt, inventory: p.inventory,
        weight: p.weight, cost: p.cost, barcode: p.barcode, image: '', values: []
      }];
      var reasons = [];
      if (variable && p.options.length > 3) reasons.push(p.options.length + ' options (Shopify allows 3)');
      if (variants.length > 2048) reasons.push(variants.length + ' variants (Shopify allows 2,048 per product)');
      var seenCombos = {};
      variants.forEach(function (v) {
        var pair = pricePair(v.price, v.compareAt);
        if (!pair || !(v.price >= 0)) reasons.push('missing or negative price');
        if (variable && p.options.length) {
          var key = v.values.map(function (x) { return String(x || '').toLowerCase(); }).join('\u0001');
          if (has(seenCombos, key)) reasons.push('repeated option combination (' + v.values.join(' / ') + ')');
          seenCombos[key] = true;
        }
      });
      if (reasons.length) {
        var uniq = [];
        reasons.forEach(function (r) { if (uniq.indexOf(r) === -1) uniq.push(r); });
        excluded.push({ name: name, reasons: uniq });
        stats.excluded++;
        return;
      }
      var baseSlug = slugify(name);
      var handle = uniqueFrom(baseSlug, usedHandles);
      var images = p.images || [];
      var tags = productTags(p);
      stats.products++;
      stats.variants += variants.length;
      stats.images += images.length;
      if (!p.visible) stats.drafts++;
      var firstRow = true;
      variants.forEach(function (v, vi) {
        var row = {};
        SHOPIFY_COLUMNS.forEach(function (c) { row[c] = ''; });
        var pair = pricePair(v.price, v.compareAt);
        if (pair && pair.compareAt != null) stats.onSale++;
        row.__p = pi;
        row['Handle'] = handle;
        row['Variant SKU'] = v.sku || (variable ? '' : p.sku) || '';
        var grams = weightGrams(v.weight != null ? v.weight : p.weight, unit);
        if (grams != null && isFinite(grams)) { row['Variant Grams'] = String(Math.round(grams)); stats.weights++; }
        var inv = lineInventory(v.inventory || p.inventory);
        row['Variant Inventory Tracker'] = inv.shopifyTracker;
        row['Variant Inventory Qty'] = inv.shopifyQty;
        row['Variant Inventory Policy'] = 'deny';
        row['Variant Fulfillment Service'] = 'manual';
        row['Variant Price'] = pair ? formatPrice(pair.current) : '';
        row['Variant Compare At Price'] = pair && pair.compareAt != null ? formatPrice(pair.compareAt) : '';
        row['Variant Requires Shipping'] = 'TRUE';
        row['Variant Taxable'] = 'TRUE';
        row['Variant Barcode'] = v.barcode || p.barcode || '';
        row['Variant Weight Unit'] = 'kg';
        if (v.cost != null && isFinite(v.cost)) row['Cost per item'] = formatPrice(v.cost);
        if (v.image && (!images[0] || v.image !== images[0].url)) row['Variant Image'] = v.image;
        if (variable) {
          for (var i = 0; i < Math.min(3, p.options.length); i++) {
            var val = v.values[i] == null ? '' : v.values[i];
            row['Option' + (i + 1) + ' Value'] = val;
            if (firstRow) row['Option' + (i + 1) + ' Name'] = p.options[i].name;
          }
        } else if (firstRow) {
          row['Option1 Name'] = 'Title';
          row['Option1 Value'] = 'Default Title';
        }
        if (firstRow) {
          row['Title'] = name;
          row['Body (HTML)'] = productBodyHtml(p, opts);
          row['Vendor'] = p.brand || '';
          row['Type'] = '';
          row['Tags'] = tags.join(', ');
          row['Published'] = p.visible ? 'TRUE' : 'FALSE';
          row['Status'] = p.visible ? 'active' : 'draft';
          row['Gift Card'] = 'FALSE';
          row['SEO Title'] = p.seoTitle || '';
          row['SEO Description'] = p.seoDescription || '';
          if (images[0]) {
            row['Image Src'] = images[0].url;
            row['Image Position'] = '1';
            row['Image Alt Text'] = images[0].alt || '';
          }
        }
        rows.push(row);
        firstRow = false;
      });
      for (var im = 1; im < images.length; im++) {
        var irow = {};
        SHOPIFY_COLUMNS.forEach(function (c) { irow[c] = ''; });
        irow.__p = pi;
        irow['Handle'] = handle;
        irow['Image Src'] = images[im].url;
        irow['Image Position'] = String(im + 1);
        irow['Image Alt Text'] = images[im].alt || '';
        rows.push(irow);
        stats.imageRows++;
      }
    });
    return {
      columns: SHOPIFY_COLUMNS.slice(), rows: rows, excluded: excluded, stats: stats,
      csv: rows.length ? formatCsv(SHOPIFY_COLUMNS, rows) : ''
    };
  }

  /* ---------- WooCommerce product CSV ---------- */

  function wooColumns(opts, maxAttrs) {
    opts = opts || {};
    var wunit = opts.wooWeightUnit === 'lb' ? 'lbs' : 'kg';
    var dunit = opts.wooWeightUnit === 'lb' ? 'in' : 'cm';
    var cols = [
      'ID', 'Type', 'SKU', 'GTIN, UPC, EAN, or ISBN', 'MPN', 'Name', 'Published', 'Is featured?',
      'Visibility in catalog', 'Short description', 'Description', 'Date sale price starts', 'Date sale price ends',
      'Tax status', 'Tax class', 'In stock?', 'Stock', 'Low stock amount', 'Backorders allowed?', 'Sold individually?',
      'Weight (' + wunit + ')', 'Length (' + dunit + ')', 'Width (' + dunit + ')', 'Height (' + dunit + ')',
      'Allow customer reviews?', 'Purchase note', 'Sale price', 'Regular price', 'Categories', 'Tags',
      'Shipping class', 'Images', 'Download limit', 'Download expiry days', 'Parent', 'Grouped products',
      'Upsells', 'Cross-sells', 'External URL', 'Button text', 'Position'
    ];
    var n = Math.max(3, maxAttrs || 0);
    for (var i = 1; i <= n; i++) {
      cols.push('Attribute ' + i + ' name', 'Attribute ' + i + ' value(s)', 'Attribute ' + i + ' visible',
        'Attribute ' + i + ' global', 'Attribute ' + i + ' default');
    }
    return cols;
  }

  function wooCatList(list) {
    return (list || []).map(function (c) { return String(c).replace(/,/g, '\\,'); }).join(', ');
  }

  function wooAttrValues(list) {
    return (list || []).map(function (c) { return String(c).replace(/,/g, '\\,'); }).join(', ');
  }

  function dimConvert(n, fromUnit, toUnit) {
    if (n == null || !isFinite(n)) return null;
    var from = DIM_TO_CM[fromUnit] || 1;
    var cm = n * from;
    return toUnit === 'in' ? cm / 2.54 : cm;
  }

  function buildWoo(parseResult, opts) {
    opts = opts || {};
    var unit = opts.weightUnit || 'kg';
    if (!has(WIX_WEIGHT_TO_G, unit)) unit = 'kg';
    var wooUnit = opts.wooWeightUnit === 'lb' ? 'lb' : 'kg';
    var dimUnit = wooUnit === 'lb' ? 'in' : 'cm';
    var maxAttrs = 0;
    parseResult.products.forEach(function (p) {
      if (p.variants.length) maxAttrs = Math.max(maxAttrs, p.options.length);
    });
    var columns = wooColumns(opts, maxAttrs);
    var rows = [];
    var usedSku = {};
    var notes = [];
    var stats = {
      products: 0, simple: 0, variable: 0, variations: 0, rows: 0,
      generatedParentSkus: 0, generatedVariationSkus: 0, renamedSkus: 0, skippedProducts: 0,
      weights: 0, dimensions: 0, hidden: 0, onSale: 0, images: 0, categories: 0, tags: 0
    };

    function convertWeight(w) {
      if (w == null || !isFinite(w)) return null;
      var grams = weightGrams(w, unit);
      return wooUnit === 'lb' ? grams / WIX_WEIGHT_TO_G.lb : grams / 1000;
    }

    function blankRow() {
      var row = {};
      columns.forEach(function (c) { row[c] = ''; });
      return row;
    }

    function fillCommon(row, p, price, compareAt, inv, weight, cost, image, barcode) {
      var pair = pricePair(price, compareAt);
      var i = lineInventory(inv);
      row['GTIN, UPC, EAN, or ISBN'] = barcode || '';
      row['Published'] = p.visible ? '1' : '-1';
      row['Is featured?'] = '0';
      row['Visibility in catalog'] = p.visible ? 'visible' : 'hidden';
      row['Short description'] = '';
      row['Description'] = productBodyHtml(p, opts);
      row['Tax status'] = 'taxable';
      row['Tax class'] = '';
      row['In stock?'] = i.inStock;
      row['Stock'] = i.stock;
      row['Low stock amount'] = '';
      row['Backorders allowed?'] = '0';
      row['Sold individually?'] = '0';
      var w = convertWeight(weight);
      if (w != null) { row['Weight (' + (wooUnit === 'lb' ? 'lbs' : 'kg') + ')'] = formatNum(w, 3); stats.weights++; }
      row['Allow customer reviews?'] = '1';
      row['Purchase note'] = '';
      if (pair && pair.compareAt != null) {
        row['Regular price'] = formatPrice(pair.compareAt);
        row['Sale price'] = formatPrice(pair.current);
        stats.onSale++;
      } else if (pair) {
        row['Regular price'] = formatPrice(pair.current);
        row['Sale price'] = '';
      } else {
        row['Regular price'] = '';
        row['Sale price'] = '';
      }
      row['Categories'] = '';
      row['Tags'] = '';
      row['Shipping class'] = '';
      row['Images'] = image || '';
      row['Download limit'] = '';
      row['Download expiry days'] = '';
      row['Parent'] = '';
      row['Grouped products'] = '';
      row['Upsells'] = '';
      row['Cross-sells'] = '';
      row['External URL'] = '';
      row['Button text'] = '';
      row['Position'] = '0';
    }

    function fillDims(row, dims) {
      if (!dims) return;
      var l = dimConvert(dims.length, dims.unit, dimUnit);
      var w = dimConvert(dims.width, dims.unit, dimUnit);
      var h = dimConvert(dims.height, dims.unit, dimUnit);
      if (l != null) row['Length (' + dimUnit + ')'] = formatNum(l, 2);
      if (w != null) row['Width (' + dimUnit + ')'] = formatNum(w, 2);
      if (h != null) row['Height (' + dimUnit + ')'] = formatNum(h, 2);
      if (l != null && w != null && h != null) stats.dimensions++;
    }

    parseResult.products.forEach(function (p, pi) {
      var name = p.name || p.handle || 'Product';
      var variable = p.variants.length > 0;
      var tags = productTags(p);
      var images = (p.images || []).map(function (x) { return x.url; });
      stats.products++;
      if (!p.visible) stats.hidden++;
      stats.categories += p.categories.length;
      stats.tags += tags.length;
      stats.images += images.length;

      if (variable) {
        stats.variable++;
        var rawParentSku = trimCell(p.sku);
        var parentSku;
        if (!rawParentSku) {
          parentSku = uniqueFrom(slugify(name), usedSku);
          stats.generatedParentSkus++;
        } else {
          var before = uniqueFrom(rawParentSku, usedSku);
          if (before !== rawParentSku) stats.renamedSkus++;
          parentSku = before;
        }
        var parent = blankRow();
        parent.__p = pi;
        fillCommon(parent, p, null, null, { mode: 'unknown', qty: null }, null, null, images.join(', '), p.barcode);
        parent['Type'] = 'variable';
        parent['SKU'] = parentSku;
        parent['Name'] = name;
        parent['Description'] = productBodyHtml(p, opts);
        parent['Categories'] = wooCatList(p.categories);
        parent['Tags'] = wooCatList(tags);
        parent['Images'] = images.join(', ');
        parent['Regular price'] = '';
        parent['Sale price'] = '';
        parent['GTIN, UPC, EAN, or ISBN'] = p.barcode || '';
        var parentWeight = convertWeight(p.weight);
        if (parentWeight != null) parent['Weight (' + (wooUnit === 'lb' ? 'lbs' : 'kg') + ')'] = formatNum(parentWeight, 3);
        fillDims(parent, p.dimensions);
        p.options.forEach(function (o, oi) {
          var n = oi + 1;
          parent['Attribute ' + n + ' name'] = o.name;
          parent['Attribute ' + n + ' value(s)'] = wooAttrValues(o.values);
          parent['Attribute ' + n + ' visible'] = '1';
          parent['Attribute ' + n + ' global'] = '0';
          parent['Attribute ' + n + ' default'] = '';
        });
        rows.push(parent);

        p.variants.forEach(function (v, vi) {
          stats.variations++;
          var vrow = blankRow();
          vrow.__p = pi;
          var vname = name + (v.values.some(function (x) { return x; }) ? ' - ' + v.values.filter(function (x) { return x; }).join(' / ') : '');
          var vskuRaw = trimCell(v.sku);
          var vsku;
          if (!vskuRaw) {
            var suffix = v.values.map(function (x) { return slugify(x || 'value'); }).join('-');
            vsku = uniqueFrom(parentSku + '-' + suffix, usedSku);
            stats.generatedVariationSkus++;
          } else {
            var vs = uniqueFrom(vskuRaw, usedSku);
            if (vs !== vskuRaw) stats.renamedSkus++;
            vsku = vs;
          }
          fillCommon(vrow, p, v.price, v.compareAt, v.inventory || p.inventory,
            v.weight != null ? v.weight : p.weight, v.cost, v.image || '', v.barcode || '');
          vrow['Type'] = 'variation';
          vrow['SKU'] = vsku;
          vrow['Name'] = vname;
          vrow['Parent'] = parentSku;
          vrow['Description'] = '';
          vrow['Categories'] = '';
          vrow['Tags'] = '';
          vrow['Images'] = v.image || '';
          vrow['Weight (' + (wooUnit === 'lb' ? 'lbs' : 'kg') + ')'] = '';
          var vw = convertWeight(v.weight != null ? v.weight : p.weight);
          if (vw != null) vrow['Weight (' + (wooUnit === 'lb' ? 'lbs' : 'kg') + ')'] = formatNum(vw, 3);
          p.options.forEach(function (o, oi) {
            var n = oi + 1;
            vrow['Attribute ' + n + ' name'] = o.name;
            vrow['Attribute ' + n + ' value(s)'] = v.values[oi] == null ? '' : String(v.values[oi]).replace(/,/g, '\\,');
            vrow['Attribute ' + n + ' visible'] = '1';
            vrow['Attribute ' + n + ' global'] = '0';
            vrow['Attribute ' + n + ' default'] = '';
          });
          rows.push(vrow);
        });
      } else {
        stats.simple++;
        var row = blankRow();
        row.__p = pi;
        var skuRaw = trimCell(p.sku);
        var sku = '';
        if (skuRaw) {
          sku = uniqueFrom(skuRaw, usedSku);
          if (sku !== skuRaw) stats.renamedSkus++;
        }
        fillCommon(row, p, p.price, p.compareAt, p.inventory, p.weight, p.cost, images.join(', '), p.barcode);
        row['Type'] = 'simple';
        row['SKU'] = sku;
        row['Name'] = name;
        row['Categories'] = wooCatList(p.categories);
        row['Tags'] = wooCatList(tags);
        row['Images'] = images.join(', ');
        fillDims(row, p.dimensions);
        rows.push(row);
      }
    });

    if (stats.generatedParentSkus) notes.push(stats.generatedParentSkus + ' variable ' + (stats.generatedParentSkus === 1 ? 'product had' : 'products had') + ' no SKU; a SKU was made from the name so WooCommerce can attach the variations.');
    if (stats.generatedVariationSkus) notes.push(stats.generatedVariationSkus + ' ' + (stats.generatedVariationSkus === 1 ? 'variation had' : 'variations had') + ' no SKU; a SKU was made from the options.');
    if (stats.renamedSkus) notes.push(stats.renamedSkus + ' duplicate ' + (stats.renamedSkus === 1 ? 'SKU was' : 'SKUs were') + ' renamed with a -2 suffix.');
    stats.rows = rows.length;
    return {
      columns: columns, rows: rows, stats: stats, notes: notes,
      csv: rows.length ? formatCsv(columns, rows) : ''
    };
  }

  /* ---------- sample files (invented data) ---------- */

  function sampleCsv() {
    var cols = [
      'handle', 'fieldType', 'name', 'visible', 'plainDescription', 'categorySlugs', 'primaryCategorySlug',
      'media', 'mediaAltText', 'ribbon', 'brand', 'price', 'strikethroughPrice', 'cost', 'inventory',
      'preOrderEnabled', 'preOrderMessage', 'preOrderLimit', 'sku', 'barcode', 'weight',
      'packageLength', 'packageWidth', 'packageHeight', 'packageUnit',
      'productOptionName[1]', 'productOptionType[1]', 'productOptionChoices[1]',
      'productOptionName[2]', 'productOptionType[2]', 'productOptionChoices[2]',
      'productOptionName[3]', 'productOptionType[3]', 'productOptionChoices[3]',
      'productOptionName[4]', 'productOptionType[4]', 'productOptionChoices[4]',
      'modifierName[1]', 'modifierType[1]', 'modifierCharLimit[1]', 'modifierMandatory[1]', 'modifierDescription[1]'
    ];
    function row(o) {
      var out = {};
      cols.forEach(function (c) { out[c] = o[c] == null ? '' : String(o[c]); });
      return out;
    }
    var r = [];
    var H = 'Harbour Lane Pottery';
    // 1. Mug, 2 colour variants, sale, 2 media IDs
    r.push(row({ handle: 'hlp-mug', fieldType: 'PRODUCT', name: 'Speckled Stoneware Mug', visible: 'TRUE',
      plainDescription: 'Wheel-thrown 350 ml mug with a satin glaze.\n\nDishwasher and microwave safe.',
      categorySlugs: 'Mugs;Kitchen', primaryCategorySlug: 'Mugs', ribbon: 'Sale', brand: H,
      price: '18.00', strikethroughPrice: '22.00', cost: '7.50', inventory: '14', sku: '',
      barcode: '', weight: '0.42', packageLength: '12', packageWidth: '9', packageHeight: '10', packageUnit: 'cm',
      'productOptionName[1]': 'Glaze', 'productOptionType[1]': 'SWATCH_CHOICES', 'productOptionChoices[1]': '#F2EFE9:Oat;#6E7F6A:Sage' }));
    r.push(row({ handle: 'hlp-mug', fieldType: 'MEDIA', media: 'hlp_mug_oat~mv2.jpg', mediaAltText: 'Oat glazed mug' }));
    r.push(row({ handle: 'hlp-mug', fieldType: 'MEDIA', media: 'hlp_mug_sage~mv2.jpg', mediaAltText: 'Sage glazed mug' }));
    r.push(row({ handle: 'hlp-mug', fieldType: 'VARIANT', inventory: '14', weight: '0.42', sku: 'HLP-MUG-OAT', barcode: '5061000000011', price: '18.00', strikethroughPrice: '22.00', 'productOptionChoices[1]': '#F2EFE9:Oat' }));
    r.push(row({ handle: 'hlp-mug', fieldType: 'VARIANT', inventory: '8', weight: '0.42', sku: 'HLP-MUG-SAGE', barcode: '5061000000028', price: '18.00', strikethroughPrice: '22.00', 'productOptionChoices[1]': '#6E7F6A:Sage' }));
    // 2. Serving bowl, sale, image URL
    r.push(row({ handle: 'hlp-bowl', fieldType: 'PRODUCT', name: 'Ash Glaze Serving Bowl', visible: 'TRUE',
      plainDescription: 'A wide salad bowl with an ash glaze that pools on the rim.',
      categorySlugs: 'Bowls;Kitchen', primaryCategorySlug: 'Bowls', brand: H,
      price: '46.00', strikethroughPrice: '54.00', cost: '19.00', inventory: '6', sku: 'HLP-BOWL-ASH',
      barcode: '5061000000035', weight: '1.1', packageLength: '30', packageWidth: '30', packageHeight: '14', packageUnit: 'cm' }));
    r.push(row({ handle: 'hlp-bowl', fieldType: 'MEDIA', media: 'https://static.wixstatic.com/media/hlp_bowl~mv2.jpg', mediaAltText: 'Ash glazed serving bowl' }));
    // 3. Trinket box with personalization modifier, unlimited stock
    r.push(row({ handle: 'hlp-box', fieldType: 'PRODUCT', name: 'Custom Engraved Trinket Box', visible: 'TRUE',
      plainDescription: 'Small lidded stoneware box. We hand-engrave the lid to order.',
      categorySlugs: 'Gifts', primaryCategorySlug: 'Gifts', ribbon: 'Best seller', brand: H,
      price: '32.00', cost: '11.00', inventory: 'IN_STOCK', sku: 'HLP-BOX-ENG', weight: '0.25',
      packageLength: '9', packageWidth: '9', packageHeight: '7', packageUnit: 'cm',
      'modifierName[1]': 'Engraving text', 'modifierType[1]': 'FREE_TEXT', 'modifierCharLimit[1]': '20',
      'modifierMandatory[1]': 'TRUE', 'modifierDescription[1]': 'Text for the lid' }));
    r.push(row({ handle: 'hlp-box', fieldType: 'MEDIA', media: 'hlp_trinket_box~mv2.jpg', mediaAltText: 'Engraved trinket box' }));
    // 4. Dinner plate set, 2 variants
    r.push(row({ handle: 'hlp-plates', fieldType: 'PRODUCT', name: 'Dinner Plate Set of 4', visible: 'TRUE',
      plainDescription: 'Four stoneware dinner plates, each one a little different.',
      categorySlugs: 'Dinnerware;Kitchen', primaryCategorySlug: 'Dinnerware', brand: H,
      price: '64.00', cost: '28.00', inventory: '9', weight: '2.4',
      packageLength: '28', packageWidth: '28', packageHeight: '12', packageUnit: 'cm',
      'productOptionName[1]': 'Finish', 'productOptionType[1]': 'SWATCH_CHOICES', 'productOptionChoices[1]': 'Speckled;Matte' }));
    r.push(row({ handle: 'hlp-plates', fieldType: 'MEDIA', media: 'hlp_plates_1~mv2.jpg', mediaAltText: 'Stack of speckled dinner plates' }));
    r.push(row({ handle: 'hlp-plates', fieldType: 'MEDIA', media: 'hlp_plates_2~mv2.jpg', mediaAltText: 'Matte dinner plate from above' }));
    r.push(row({ handle: 'hlp-plates', fieldType: 'VARIANT', inventory: '9', weight: '2.4', sku: 'HLP-PLATE-SPK', price: '64.00', 'productOptionChoices[1]': 'Speckled' }));
    r.push(row({ handle: 'hlp-plates', fieldType: 'VARIANT', inventory: '4', weight: '2.4', sku: 'HLP-PLATE-MAT', price: '68.00', 'productOptionChoices[1]': 'Matte' }));
    // 5. Vase with 4 Wix options and 8 combinations: Shopify limit is 3 options -> excluded there, kept for Woo
    r.push(row({ handle: 'hlp-vase', fieldType: 'PRODUCT', name: 'Hand-Thrown Vase', visible: 'TRUE',
      plainDescription: 'Tall stoneware vase thrown to order.',
      categorySlugs: 'Vases;Kitchen', primaryCategorySlug: 'Vases', brand: H,
      price: '88.00', cost: '34.00', inventory: '24', weight: '1.6',
      packageLength: '18', packageWidth: '18', packageHeight: '34', packageUnit: 'cm',
      'productOptionName[1]': 'Material', 'productOptionType[1]': 'TEXT_CHOICES', 'productOptionChoices[1]': 'Stoneware;Porcelain',
      'productOptionName[2]': 'Height', 'productOptionType[2]': 'TEXT_CHOICES', 'productOptionChoices[2]': 'Small;Tall',
      'productOptionName[3]': 'Finish', 'productOptionType[3]': 'SWATCH_CHOICES', 'productOptionChoices[3]': 'Natural;Midnight',
      'productOptionName[4]': 'Gift wrap', 'productOptionType[4]': 'TEXT_CHOICES', 'productOptionChoices[4]': 'None' }));
    r.push(row({ handle: 'hlp-vase', fieldType: 'MEDIA', media: 'hlp_vase_natural~mv2.jpg', mediaAltText: 'Natural glazed vase' }));
    var mats = ['Stoneware', 'Porcelain'], heights = ['Small', 'Tall'], finishes = ['Natural', 'Midnight'];
    var vid = 0;
    mats.forEach(function (m) { heights.forEach(function (h) { finishes.forEach(function (f) {
      vid++;
      r.push(row({ handle: 'hlp-vase', fieldType: 'VARIANT', inventory: '24', weight: '1.6',
        sku: 'HLP-VASE-' + vid, price: '88.00',
        'productOptionName[4]': 'Gift wrap',
        'productOptionChoices[1]': m, 'productOptionChoices[2]': h, 'productOptionChoices[3]': f, 'productOptionChoices[4]': 'None' }));
    }); }); });
    // 6. Hidden seconds mug, out of stock
    r.push(row({ handle: 'hlp-seconds', fieldType: 'PRODUCT', name: 'Seconds Sale Mug (Hidden)', visible: 'FALSE',
      plainDescription: 'Small glaze flaw, still holds a full cup.',
      categorySlugs: 'Sale;Mugs', primaryCategorySlug: 'Sale', brand: H,
      price: '9.00', inventory: 'OUT_OF_STOCK', sku: 'HLP-MUG-2ND', weight: '0.40' }));
    r.push(row({ handle: 'hlp-seconds', fieldType: 'MEDIA', media: 'hlp_mug_seconds~mv2.jpg', mediaAltText: 'Seconds mug' }));
    // 7. Voucher, no weight, unlimited stock
    r.push(row({ handle: 'hlp-voucher', fieldType: 'PRODUCT', name: 'Pottery Class Voucher', visible: 'TRUE',
      plainDescription: 'Two-hour wheel-throwing class for one person. No physical item is shipped.',
      categorySlugs: 'Gifts', primaryCategorySlug: 'Gifts', brand: H,
      price: '75.00', inventory: 'IN_STOCK', sku: 'HLP-VOUCHER' }));
    r.push(row({ handle: 'hlp-voucher', fieldType: 'MEDIA', media: 'hlp_class_voucher~mv2.jpg', mediaAltText: 'Pottery class voucher' }));
    // 8. Planter, zero tracked stock
    r.push(row({ handle: 'hlp-planter', fieldType: 'PRODUCT', name: 'Stoneware Planter', visible: 'TRUE',
      plainDescription: 'Indoor planter with a drainage hole and saucer.',
      categorySlugs: 'Garden', primaryCategorySlug: 'Garden', brand: H,
      price: '28.00', cost: '10.50', inventory: '0', sku: 'HLP-PLANTER', weight: '0.8',
      packageLength: '16', packageWidth: '16', packageHeight: '15', packageUnit: 'cm' }));
    r.push(row({ handle: 'hlp-planter', fieldType: 'MEDIA', media: 'hlp_planter~mv2.jpg', mediaAltText: 'Stoneware planter' }));
    // 9. Apron, two images and a category + ribbon
    r.push(row({ handle: 'hlp-apron', fieldType: 'PRODUCT', name: 'Weekend Workshop Apron', visible: 'TRUE',
      plainDescription: 'Heavy canvas apron with two front pockets.',
      categorySlugs: 'Kitchen;Aprons', primaryCategorySlug: 'Aprons', brand: H,
      price: '38.00', cost: '14.00', inventory: '12', sku: 'HLP-APRON', weight: '0.35',
      packageLength: '26', packageWidth: '20', packageHeight: '4', packageUnit: 'cm' }));
    r.push(row({ handle: 'hlp-apron', fieldType: 'MEDIA', media: 'hlp_apron_front~mv2.jpg', mediaAltText: 'Apron front' }));
    r.push(row({ handle: 'hlp-apron', fieldType: 'MEDIA', media: 'hlp_apron_pocket~mv2.jpg', mediaAltText: 'Apron pocket detail' }));
    // 10. Coaster set, price with currency formatting left plain
    r.push(row({ handle: 'hlp-coasters', fieldType: 'PRODUCT', name: 'Wool Felt Coaster Set', visible: 'TRUE',
      plainDescription: 'Four thick wool felt coasters.',
      categorySlugs: 'Kitchen;Gifts', primaryCategorySlug: 'Kitchen', ribbon: 'New', brand: H,
      price: '16.00', inventory: '25', sku: 'HLP-COASTERS', weight: '0.2' }));
    r.push(row({ handle: 'hlp-coasters', fieldType: 'MEDIA', media: 'hlp_coasters~mv2.jpg', mediaAltText: 'Wool felt coasters' }));
    return formatCsv(cols, r);
  }

  function sampleOldCsv() {
    var cols = ['handleId', 'fieldType', 'name', 'description', 'productImageUrl', 'collection', 'sku', 'ribbon', 'price',
      'surcharge', 'visible', 'discountMode', 'discountValue', 'inventory', 'weight', 'cost',
      'productOptionName1', 'productOptionType1', 'productOptionDescription1',
      'productOptionName2', 'productOptionType2', 'productOptionDescription2',
      'productOptionName3', 'productOptionType3', 'productOptionDescription3',
      'productOptionName4', 'productOptionType4', 'productOptionDescription4',
      'productOptionName5', 'productOptionType5', 'productOptionDescription5',
      'productOptionName6', 'productOptionType6', 'productOptionDescription6',
      'additionalInfoTitle1', 'additionalInfoDescription1', 'additionalInfoTitle2', 'additionalInfoDescription2',
      'additionalInfoTitle3', 'additionalInfoDescription3', 'additionalInfoTitle4', 'additionalInfoDescription4',
      'additionalInfoTitle5', 'additionalInfoDescription5', 'additionalInfoTitle6', 'additionalInfoDescription6',
      'customTextField1', 'customTextCharLimit1', 'customTextMandatory1',
      'customTextField2', 'customTextCharLimit2', 'customTextMandatory2', 'brand'];
    function row(o) {
      var out = {};
      cols.forEach(function (c) { out[c] = o[c] == null ? '' : String(o[c]); });
      return out;
    }
    var r = [];
    var imgBase = 'https://static.wixstatic.com/media/';
    var H = 'Harbour Lane Pottery';
    // 1. Apron with colour option, surcharge and 10% discount, 2 images, custom field + info section
    r.push(row({ handleId: 'product_hlp_apron_old', fieldType: 'Product', name: 'Cotton Canvas Apron',
      description: '<p>Heavy cotton canvas apron with two front pockets.</p>',
      productImageUrl: imgBase + 'hlp_apron_old_1~mv2.jpg;' + imgBase + 'hlp_apron_old_2~mv2.jpg',
      collection: 'Kitchen;All Products', ribbon: 'New', price: '22.0', visible: 'true',
      discountMode: 'PERCENT', discountValue: '10.0', inventory: '15', weight: '0.35', cost: '9.5',
      productOptionName1: 'Color', productOptionType1: 'COLOR', productOptionDescription1: '#2f4f4f:Slate;#c19a6b:Camel',
      additionalInfoTitle1: 'Care', additionalInfoDescription1: '<p>Wash cold, hang dry.</p>',
      additionalInfoTitle2: 'Shipping', additionalInfoDescription2: '<p>Ships in 2-3 days.</p>',
      customTextField1: 'Monogram initials', customTextCharLimit1: '3', customTextMandatory1: 'false', brand: H }));
    r.push(row({ handleId: 'product_hlp_apron_old', fieldType: 'Variant', sku: 'HLP-APRON-SLT', ribbon: '', price: '',
      surcharge: '', visible: 'true', inventory: '12', weight: '0.35', productOptionDescription1: 'Slate', brand: '' }));
    r.push(row({ handleId: 'product_hlp_apron_old', fieldType: 'Variant', sku: 'HLP-APRON-CML', ribbon: '', price: '',
      surcharge: '4.0', visible: 'true', inventory: '7', weight: '0.35', productOptionDescription1: 'Camel', brand: '' }));
    // 2. Coasters simple, no discount, media row
    r.push(row({ handleId: 'product_hlp_coaster_old', fieldType: 'Product', name: 'Wool Felt Coasters (Set of 4)',
      description: '<p>Thick wool felt coasters in mixed colours.</p>', collection: 'Home;All Products',
      sku: 'HLP-COASTER-OLD', ribbon: 'New', price: '16.0', visible: 'true', discountMode: 'PERCENT',
      discountValue: '0.0', inventory: '25', weight: '0.2', cost: '6.0', brand: H }));
    r.push(row({ handleId: 'product_hlp_coaster_old', fieldType: 'Media', productImageUrl: imgBase + 'hlp_coasters_old~mv2.jpg', brand: '' }));
    // 3. Coffee maker simple, 10% off, info section, no brand
    r.push(row({ handleId: 'product_hlp_brewer_old', fieldType: 'Product', name: 'Glass Pour-Over Coffee Maker',
      description: '<p>Borosilicate glass brewer with a stainless filter.</p>',
      collection: 'Kitchen;All Products', sku: 'HLP-BREWER-OLD', price: '42.0', visible: 'true',
      discountMode: 'PERCENT', discountValue: '10.0', inventory: '9', weight: '0.5', cost: '17.0',
      additionalInfoTitle1: 'What is in the box', additionalInfoDescription1: '<p>Brewer, filter and lid.</p>',
      brand: H }));
    r.push(row({ handleId: 'product_hlp_brewer_old', fieldType: 'Media', productImageUrl: imgBase + 'hlp_brewer_old~mv2.jpg' }));
    // 4. Hidden draft tote, fixed amount discount, size option with 2 variants
    r.push(row({ handleId: 'product_hlp_tote_old', fieldType: 'Product', name: 'Organic Cotton Tote (Draft)',
      description: 'Everyday tote with a long strap.', collection: 'Bags', price: '22.0', visible: 'false',
      discountMode: 'AMOUNT', discountValue: '2.0', inventory: 'InStock',
      productOptionName1: 'Size', productOptionType1: 'DROP_DOWN', productOptionDescription1: 'Small;Large' }));
    r.push(row({ handleId: 'product_hlp_tote_old', fieldType: 'Variant', sku: 'HLP-TOTE-S', visible: 'true', inventory: '15', productOptionDescription1: 'Small' }));
    r.push(row({ handleId: 'product_hlp_tote_old', fieldType: 'Variant', sku: 'HLP-TOTE-L', visible: 'true', inventory: '4', productOptionDescription1: 'Large' }));
    return formatCsv(cols, r);
  }

  return {
    SHOPIFY_COLUMNS: SHOPIFY_COLUMNS,
    parseCsv: parseCsv, formatCsv: formatCsv, parseWix: parseWix,
    buildShopify: buildShopify, buildWoo: buildWoo, wooColumns: wooColumns,
    sampleCsv: sampleCsv, sampleOldCsv: sampleOldCsv
  };
});
