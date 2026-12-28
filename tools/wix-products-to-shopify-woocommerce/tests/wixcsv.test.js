'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const W = require('../wixcsv.js');

const FIX = path.join(__dirname, 'fixtures');
const NEW_CSV = fs.readFileSync(path.join(FIX, 'wix-products-new.csv'), 'utf8');
const OLD_CSV = fs.readFileSync(path.join(FIX, 'wix-products-old.csv'), 'utf8');

function rowsOf(csv) {
  const parsed = W.parseCsv(csv);
  const header = parsed.rows[0];
  return parsed.rows.slice(1).map((r) => {
    const o = {};
    header.forEach((h, i) => { o[h] = r[i] == null ? '' : r[i]; });
    return o;
  });
}

function byTitle(rows, title) {
  return rows.filter((r) => r['Title'] === title || (r['Name'] === title && r['Type'] !== 'variation'));
}

test('CSV parser handles BOM, quotes, commas, newlines, CRLF and semicolon files', () => {
  const t = '\ufeffa,b,c\r\n1,"x, y","he said ""hi"""\r\n2,"line1\nline2",3\r\n\r\n';
  const p = W.parseCsv(t);
  assert.equal(p.delimiter, ',');
  assert.deepEqual(p.rows, [
    ['a', 'b', 'c'],
    ['1', 'x, y', 'he said "hi"'],
    ['2', 'line1\nline2', '3']
  ]);
  const s = W.parseCsv('handle;fieldType;name\np1;PRODUCT;Mug\n');
  assert.equal(s.delimiter, ';');
  assert.equal(s.rows.length, 2);
  assert.equal(s.rows[1][2], 'Mug');
});

test('new Wix export parses: products, variants, options, media IDs, modifiers, stock', () => {
  const p = W.parseWix(NEW_CSV);
  assert.equal(p.ok, true);
  assert.equal(p.layout, 'new');
  assert.equal(p.stats.products, 10);
  assert.equal(p.stats.simple, 7);
  assert.equal(p.stats.variable, 3);
  assert.equal(p.stats.outputVariants, 19);
  assert.equal(p.stats.mediaIdsConverted, 12);
  assert.equal(p.stats.images, 13);
  assert.equal(p.stats.productsWithModifiers, 1);
  assert.equal(p.stats.hidden, 1);
  assert.equal(p.stats.outOfStock, 1);
  assert.equal(p.stats.unlimitedStock, 2);

  const mug = p.products.find((x) => x.name === 'Speckled Stoneware Mug');
  assert.deepEqual(mug.options, [{ name: 'Glaze', values: ['Oat', 'Sage'] }]);
  assert.equal(mug.variants.length, 2);
  assert.deepEqual(mug.variants.map((v) => v.values[0]), ['Oat', 'Sage']);
  assert.equal(mug.variants[0].sku, 'HLP-MUG-OAT');
  assert.equal(mug.variants[1].barcode, '5061000000028');
  assert.equal(mug.price, 18);
  assert.equal(mug.compareAt, 22);
  assert.equal(mug.images[0].url, 'https://static.wixstatic.com/media/hlp_mug_oat~mv2.jpg');
  assert.equal(mug.images[0].alt, 'Oat glazed mug');
  assert.match(mug.descriptionHtml, /<p>Wheel-thrown 350 ml mug/);
  assert.match(mug.descriptionHtml, /<\/p><p>Dishwasher/);

  const bowl = p.products.find((x) => x.name === 'Ash Glaze Serving Bowl');
  assert.equal(bowl.images[0].url, 'https://static.wixstatic.com/media/hlp_bowl~mv2.jpg');
  assert.equal(bowl.categories[0], 'Bowls');
  assert.deepEqual(bowl.dimensions, { length: 30, width: 30, height: 14, unit: 'cm' });

  const box = p.products.find((x) => x.name === 'Custom Engraved Trinket Box');
  assert.equal(box.inventory.mode, 'unlimited');
  assert.equal(box.modifiers.length, 1);
  assert.equal(box.modifiers[0].name, 'Engraving text');
  assert.equal(box.modifiers[0].type, 'FREE_TEXT');

  const vase = p.products.find((x) => x.name === 'Hand-Thrown Vase');
  assert.equal(vase.options.length, 4);
  assert.equal(vase.variants.length, 8);
  assert.equal(vase.variants[7].sku, 'HLP-VASE-8');

  const seconds = p.products.find((x) => x.name === 'Seconds Sale Mug (Hidden)');
  assert.equal(seconds.visible, false);
  assert.equal(seconds.inventory.mode, 'outofstock');

  const planter = p.products.find((x) => x.name === 'Stoneware Planter');
  assert.deepEqual(planter.inventory, { mode: 'qty', qty: 0 });
});

test('old Wix export (handleId, 53 columns) parses discount, surcharge, info sections, custom fields', () => {
  const p = W.parseWix(OLD_CSV);
  assert.equal(p.ok, true);
  assert.equal(p.layout, 'old');
  assert.equal(p.stats.products, 4);
  assert.equal(p.stats.variable, 2);
  assert.equal(p.stats.hidden, 1);
  assert.equal(p.stats.productsWithInfoSections, 2);
  assert.equal(p.stats.productsWithCustomFields, 1);

  const apron = p.products.find((x) => x.name === 'Cotton Canvas Apron');
  assert.deepEqual(apron.options, [{ name: 'Color', values: ['Slate', 'Camel'] }]);
  assert.equal(apron.images.length, 2);
  assert.equal(apron.variants[0].price, 19.8);
  assert.equal(apron.variants[0].compareAt, 22);
  assert.equal(apron.variants[1].price, 23.8);
  assert.equal(apron.variants[1].compareAt, 26);
  assert.equal(apron.infoSections.length, 2);
  assert.equal(apron.customFields[0].name, 'Monogram initials');

  const brewer = p.products.find((x) => x.name === 'Glass Pour-Over Coffee Maker');
  assert.equal(brewer.price, 37.8);
  assert.equal(brewer.compareAt, 42);

  const coasters = p.products.find((x) => x.name === 'Wool Felt Coasters (Set of 4)');
  assert.equal(coasters.price, 16);
  assert.equal(coasters.compareAt, null);

  const tote = p.products.find((x) => x.name === 'Organic Cotton Tote (Draft)');
  assert.equal(tote.visible, false);
  assert.equal(tote.price, 20);
  assert.equal(tote.compareAt, 22);
  assert.equal(tote.inventory.mode, 'unlimited');
  assert.equal(tote.variants.length, 2);
  assert.equal(tote.variants[0].inventory.mode, 'qty');
  assert.equal(tote.variants[0].inventory.qty, 15);
});

test('Shopify output for the new sample: 9 products, vase excluded, variants, images, stock, sale prices', () => {
  const p = W.parseWix(NEW_CSV);
  const s = W.buildShopify(p, { weightUnit: 'kg' });
  assert.equal(s.columns.length, 47);
  assert.equal(s.stats.products, 9);
  assert.equal(s.stats.variants, 11);
  assert.equal(s.stats.imageRows, 3);
  assert.equal(s.excluded.length, 1);
  assert.equal(s.excluded[0].name, 'Hand-Thrown Vase');
  assert.match(s.excluded[0].reasons[0], /4 options/);

  const rows = rowsOf(s.csv);
  assert.equal(rows.length, s.rows.length);
  for (const r of rows) assert.equal(Object.keys(r).length, 47);

  const mug = rows.filter((r) => r['Handle'] === 'speckled-stoneware-mug');
  assert.equal(mug.length, 3);
  assert.equal(mug[0]['Title'], 'Speckled Stoneware Mug');
  assert.equal(mug[0]['Vendor'], 'Harbour Lane Pottery');
  assert.equal(mug[0]['Tags'], 'Mugs, Kitchen, Sale');
  assert.equal(mug[0]['Option1 Name'], 'Glaze');
  assert.equal(mug[0]['Option1 Value'], 'Oat');
  assert.equal(mug[0]['Variant SKU'], 'HLP-MUG-OAT');
  assert.equal(mug[0]['Variant Grams'], '420');
  assert.equal(mug[0]['Variant Inventory Tracker'], 'shopify');
  assert.equal(mug[0]['Variant Inventory Qty'], '14');
  assert.equal(mug[0]['Variant Inventory Policy'], 'deny');
  assert.equal(mug[0]['Variant Price'], '18.00');
  assert.equal(mug[0]['Variant Compare At Price'], '22.00');
  assert.equal(mug[0]['Variant Barcode'], '5061000000011');
  assert.equal(mug[0]['Cost per item'], '7.50');
  assert.equal(mug[0]['Image Src'], 'https://static.wixstatic.com/media/hlp_mug_oat~mv2.jpg');
  assert.equal(mug[0]['Image Position'], '1');
  assert.equal(mug[0]['Image Alt Text'], 'Oat glazed mug');
  assert.equal(mug[0]['Published'], 'TRUE');
  assert.equal(mug[0]['Status'], 'active');
  assert.equal(mug[1]['Title'], '');
  assert.equal(mug[1]['Option1 Name'], '');
  assert.equal(mug[1]['Option1 Value'], 'Sage');
  assert.equal(mug[1]['Variant SKU'], 'HLP-MUG-SAGE');
  assert.equal(mug[1]['Variant Barcode'], '5061000000028');
  assert.equal(mug[1]['Variant Inventory Qty'], '8');
  assert.equal(mug[1]['Image Src'], '');
  assert.equal(mug[2]['Title'], '');
  assert.equal(mug[2]['Option1 Value'], '');
  assert.equal(mug[2]['Image Src'], 'https://static.wixstatic.com/media/hlp_mug_sage~mv2.jpg');
  assert.equal(mug[2]['Image Position'], '2');
  assert.equal(mug[2]['Image Alt Text'], 'Sage glazed mug');

  const bowl = byTitle(rows, 'Ash Glaze Serving Bowl')[0];
  assert.equal(bowl['Option1 Name'], 'Title');
  assert.equal(bowl['Option1 Value'], 'Default Title');
  assert.equal(bowl['Variant Price'], '46.00');
  assert.equal(bowl['Variant Compare At Price'], '54.00');
  assert.equal(bowl['Variant Weight Unit'], 'kg');
  assert.equal(bowl['Cost per item'], '19.00');

  const box = byTitle(rows, 'Custom Engraved Trinket Box')[0];
  assert.equal(box['Variant Inventory Tracker'], '');
  assert.equal(box['Variant Inventory Qty'], '');
  assert.equal(box['Tags'], 'Gifts, Best seller');

  const hidden = byTitle(rows, 'Seconds Sale Mug (Hidden)')[0];
  assert.equal(hidden['Published'], 'FALSE');
  assert.equal(hidden['Status'], 'draft');
  assert.equal(hidden['Variant Inventory Tracker'], 'shopify');
  assert.equal(hidden['Variant Inventory Qty'], '0');

  const voucher = byTitle(rows, 'Pottery Class Voucher')[0];
  assert.equal(voucher['Variant Grams'], '');

  const planter = byTitle(rows, 'Stoneware Planter')[0];
  assert.equal(planter['Variant Inventory Qty'], '0');

  const apron = rows.filter((r) => r['Handle'] === 'weekend-workshop-apron');
  assert.equal(apron.length, 2);
  assert.equal(apron[0]['Title'], 'Weekend Workshop Apron');
  assert.equal(apron[1]['Title'], '');
  assert.equal(apron[1]['Image Src'], 'https://static.wixstatic.com/media/hlp_apron_pocket~mv2.jpg');
  assert.equal(apron[1]['Image Position'], '2');
});

test('Shopify excludes products it cannot import and keeps valid ones; handles stay unique', () => {
  const csv = W.formatCsv([
    'handle', 'fieldType', 'name', 'visible', 'plainDescription', 'price', 'inventory', 'sku',
    'productOptionName[1]', 'productOptionType[1]', 'productOptionChoices[1]',
    'productOptionName[2]', 'productOptionType[2]', 'productOptionChoices[2]',
    'productOptionName[3]', 'productOptionType[3]', 'productOptionChoices[3]',
    'productOptionName[4]', 'productOptionType[4]', 'productOptionChoices[4]'
  ], [
    { handle: 'a1', fieldType: 'PRODUCT', name: 'Same Name', price: '10', inventory: '1', sku: 'A1' },
    { handle: 'a2', fieldType: 'PRODUCT', name: 'Same Name', price: '12', inventory: '1', sku: 'A2' },
    { handle: 'b1', fieldType: 'PRODUCT', name: 'Too Many Options', price: '10', inventory: '1',
      'productOptionName[1]': 'A', 'productOptionChoices[1]': 'x',
      'productOptionName[2]': 'B', 'productOptionChoices[2]': 'y',
      'productOptionName[3]': 'C', 'productOptionChoices[3]': 'z',
      'productOptionName[4]': 'D', 'productOptionChoices[4]': 'w' },
    { handle: 'c1', fieldType: 'PRODUCT', name: 'Dup Combo', price: '10', inventory: '1',
      'productOptionName[1]': 'Size', 'productOptionChoices[1]': 'S;M' },
    { handle: 'c1', fieldType: 'VARIANT', sku: 'C-S1', price: '10', 'productOptionChoices[1]': 'S' },
    { handle: 'c1', fieldType: 'VARIANT', sku: 'C-S2', price: '10', 'productOptionChoices[1]': 'S' },
    { handle: 'd1', fieldType: 'PRODUCT', name: 'Bad Price', price: '-3', inventory: '1' },
    { handle: 'e1', fieldType: 'PRODUCT', name: 'No Price', price: '', inventory: '1' }
  ]);
  const p = W.parseWix(csv);
  assert.equal(p.ok, true);
  const s = W.buildShopify(p);
  assert.equal(s.stats.products, 2);
  assert.deepEqual(s.excluded.map((e) => e.name), ['Too Many Options', 'Dup Combo', 'Bad Price', 'No Price']);
  assert.match(s.excluded[1].reasons.join(' '), /repeated option combination/);
  assert.match(s.excluded[2].reasons.join(' '), /missing or negative price/);
  const rows = rowsOf(s.csv);
  const handles = rows.filter((r) => r['Title']).map((r) => r['Handle']);
  assert.deepEqual(handles, ['same-name', 'same-name-2']);
});

test('Shopify weight units convert to grams', () => {
  const csv = W.formatCsv(['handle', 'fieldType', 'name', 'price', 'inventory', 'weight'], [
    { handle: 'p1', fieldType: 'PRODUCT', name: 'One', price: '5', inventory: '1', weight: '1' },
    { handle: 'p2', fieldType: 'PRODUCT', name: 'Two', price: '5', inventory: '1', weight: '16' }
  ]);
  const p = W.parseWix(csv);
  assert.equal(rowsOf(W.buildShopify(p, { weightUnit: 'kg' }).csv)[0]['Variant Grams'], '1000');
  assert.equal(rowsOf(W.buildShopify(p, { weightUnit: 'lb' }).csv)[0]['Variant Grams'], '454');
  assert.equal(rowsOf(W.buildShopify(p, { weightUnit: 'oz' }).csv)[1]['Variant Grams'], '454');
  assert.equal(rowsOf(W.buildShopify(p, { weightUnit: 'g' }).csv)[0]['Variant Grams'], '1');
});

test('WooCommerce output for the new sample: simple + variable rows, parent first, variation linking', () => {
  const p = W.parseWix(NEW_CSV);
  const w = W.buildWoo(p, { weightUnit: 'kg', wooWeightUnit: 'kg', appendInfoSections: true });
  assert.equal(w.rows.length, 22);
  assert.equal(w.stats.products, 10);
  assert.equal(w.stats.variable, 3);
  assert.equal(w.stats.variations, 12);
  assert.equal(w.stats.generatedParentSkus, 3);
  assert.equal(w.stats.generatedVariationSkus, 0);
  assert.ok(w.columns.includes('Weight (kg)'));
  assert.ok(w.columns.includes('Length (cm)'));
  assert.ok(w.columns.includes('GTIN, UPC, EAN, or ISBN'));
  assert.ok(w.columns.includes('Attribute 4 name'));

  const rows = rowsOf(w.csv);
  assert.equal(rows.length, 22);
  for (const r of rows) assert.equal(Object.keys(r).length, w.columns.length);

  const mugIdx = rows.findIndex((r) => r['Name'] === 'Speckled Stoneware Mug' && r['Type'] === 'variable');
  assert.ok(mugIdx >= 0);
  const parent = rows[mugIdx];
  assert.equal(parent['SKU'], 'speckled-stoneware-mug');
  assert.equal(parent['Regular price'], '');
  assert.equal(parent['Sale price'], '');
  assert.equal(parent['Images'], 'https://static.wixstatic.com/media/hlp_mug_oat~mv2.jpg, https://static.wixstatic.com/media/hlp_mug_sage~mv2.jpg');
  assert.equal(parent['Categories'], 'Mugs, Kitchen');
  assert.equal(parent['Tags'], 'Mugs, Kitchen, Sale');
  assert.equal(parent['Attribute 1 name'], 'Glaze');
  assert.equal(parent['Attribute 1 value(s)'], 'Oat, Sage');
  assert.equal(parent['Attribute 1 visible'], '1');
  assert.equal(parent['Attribute 1 global'], '0');
  assert.equal(parent['Weight (kg)'], '0.42');
  assert.equal(parent['Length (cm)'], '12');
  assert.equal(parent['Width (cm)'], '9');
  assert.equal(parent['Height (cm)'], '10');
  assert.equal(parent['GTIN, UPC, EAN, or ISBN'], '');

  const oat = rows[mugIdx + 1];
  assert.equal(oat['Type'], 'variation');
  assert.equal(oat['Parent'], 'speckled-stoneware-mug');
  assert.equal(oat['SKU'], 'HLP-MUG-OAT');
  assert.equal(oat['Name'], 'Speckled Stoneware Mug - Oat');
  assert.equal(oat['Regular price'], '22.00');
  assert.equal(oat['Sale price'], '18.00');
  assert.equal(oat['Stock'], '14');
  assert.equal(oat['In stock?'], '1');
  assert.equal(oat['GTIN, UPC, EAN, or ISBN'], '5061000000011');
  assert.equal(oat['Attribute 1 value(s)'], 'Oat');
  assert.equal(oat['Description'], '');
  assert.equal(rows[mugIdx + 2]['Parent'], 'speckled-stoneware-mug');
  assert.equal(rows[mugIdx + 2]['SKU'], 'HLP-MUG-SAGE');
  assert.equal(rows[mugIdx + 2]['Stock'], '8');

  const bowl = rows.find((r) => r['Name'] === 'Ash Glaze Serving Bowl');
  assert.equal(bowl['Type'], 'simple');
  assert.equal(bowl['SKU'], 'HLP-BOWL-ASH');
  assert.equal(bowl['Regular price'], '54.00');
  assert.equal(bowl['Sale price'], '46.00');
  assert.equal(bowl['Stock'], '6');
  assert.equal(bowl['GTIN, UPC, EAN, or ISBN'], '5061000000035');
  assert.equal(bowl['Weight (kg)'], '1.1');

  const box = rows.find((r) => r['Name'] === 'Custom Engraved Trinket Box');
  assert.equal(box['Stock'], '');
  assert.equal(box['In stock?'], '1');
  assert.equal(box['Regular price'], '32.00');
  assert.equal(box['Sale price'], '');

  const hidden = rows.find((r) => r['Name'] === 'Seconds Sale Mug (Hidden)');
  assert.equal(hidden['Published'], '-1');
  assert.equal(hidden['Visibility in catalog'], 'hidden');
  assert.equal(hidden['In stock?'], '0');
  assert.equal(hidden['Stock'], '0');

  const voucher = rows.find((r) => r['Name'] === 'Pottery Class Voucher');
  assert.equal(voucher['Weight (kg)'], '');
  assert.equal(voucher['SKU'], 'HLP-VOUCHER');

  const vaseIdx = rows.findIndex((r) => r['Name'] === 'Hand-Thrown Vase' && r['Type'] === 'variable');
  assert.ok(vaseIdx >= 0);
  assert.equal(rows[vaseIdx]['Attribute 4 name'], 'Gift wrap');
  assert.equal(rows[vaseIdx]['Attribute 4 value(s)'], 'None');
  const vaseVars = rows.slice(vaseIdx + 1, vaseIdx + 9);
  assert.equal(vaseVars.length, 8);
  assert.ok(vaseVars.every((r) => r['Type'] === 'variation' && r['Parent'] === 'hand-thrown-vase'));
  assert.equal(vaseVars[0]['Attribute 1 value(s)'], 'Stoneware');
  assert.equal(vaseVars[7]['Attribute 1 value(s)'], 'Porcelain');
  assert.equal(vaseVars[7]['SKU'], 'HLP-VASE-8');
});

test('WooCommerce old layout: surcharge + discount, info sections toggle, hidden draft, unlimited stock', () => {
  const p = W.parseWix(OLD_CSV);
  const wOn = W.buildWoo(p, { weightUnit: 'kg', wooWeightUnit: 'kg', appendInfoSections: true });
  const rows = rowsOf(wOn.csv);
  assert.equal(wOn.rows.length, 8);

  const apronIdx = rows.findIndex((r) => r['Name'] === 'Cotton Canvas Apron' && r['Type'] === 'variable');
  const apron = rows[apronIdx];
  assert.equal(apron['Type'], 'variable');
  assert.equal(apron['SKU'], 'cotton-canvas-apron');
  assert.equal(apron['Attribute 1 name'], 'Color');
  assert.equal(apron['Attribute 1 value(s)'], 'Slate, Camel');
  assert.match(apron['Description'], /<h3>Care<\/h3>/);
  assert.match(apron['Description'], /Wash cold/);
  assert.match(apron['Description'], /<h3>Shipping<\/h3>/);
  assert.equal(apron['Tags'], 'Kitchen, All Products, New');
  assert.equal(apron['Images'], 'https://static.wixstatic.com/media/hlp_apron_old_1~mv2.jpg, https://static.wixstatic.com/media/hlp_apron_old_2~mv2.jpg');

  const slate = rows[apronIdx + 1];
  assert.equal(slate['SKU'], 'HLP-APRON-SLT');
  assert.equal(slate['Parent'], 'cotton-canvas-apron');
  assert.equal(slate['Name'], 'Cotton Canvas Apron - Slate');
  assert.equal(slate['Regular price'], '22.00');
  assert.equal(slate['Sale price'], '19.80');
  assert.equal(slate['Stock'], '12');
  assert.equal(slate['Weight (kg)'], '0.35');
  assert.equal(slate['Attribute 1 value(s)'], 'Slate');

  const camel = rows[apronIdx + 2];
  assert.equal(camel['SKU'], 'HLP-APRON-CML');
  assert.equal(camel['Regular price'], '26.00');
  assert.equal(camel['Sale price'], '23.80');
  assert.equal(camel['Stock'], '7');

  const brewer = rows.find((r) => r['Name'] === 'Glass Pour-Over Coffee Maker');
  assert.equal(brewer['Regular price'], '42.00');
  assert.equal(brewer['Sale price'], '37.80');
  assert.equal(brewer['Stock'], '9');

  const coasters = rows.find((r) => r['Name'] === 'Wool Felt Coasters (Set of 4)');
  assert.equal(coasters['Regular price'], '16.00');
  assert.equal(coasters['Sale price'], '');

  const toteIdx = rows.findIndex((r) => r['Name'] === 'Organic Cotton Tote (Draft)' && r['Type'] === 'variable');
  const tote = rows[toteIdx];
  assert.equal(tote['Published'], '-1');
  assert.equal(tote['Visibility in catalog'], 'hidden');
  assert.equal(tote['Attribute 1 name'], 'Size');
  assert.equal(tote['Attribute 1 value(s)'], 'Small, Large');
  const toteVars = rows.slice(toteIdx + 1, toteIdx + 3);
  assert.equal(toteVars[0]['Regular price'], '22.00');
  assert.equal(toteVars[0]['Sale price'], '20.00');
  assert.equal(toteVars[0]['Stock'], '15');
  assert.equal(toteVars[1]['Stock'], '4');

  const wOff = W.buildWoo(p, { appendInfoSections: false });
  const apronOff = rowsOf(wOff.csv).find((r) => r['Name'] === 'Cotton Canvas Apron' && r['Type'] === 'variable');
  assert.doesNotMatch(apronOff['Description'], /Care/);

  const wLb = W.buildWoo(p, { weightUnit: 'kg', wooWeightUnit: 'lb' });
  assert.ok(wLb.columns.includes('Weight (lbs)'));
  assert.ok(wLb.columns.includes('Length (in)'));
  const apronLb = rowsOf(wLb.csv)[0];
  assert.equal(apronLb['Weight (lbs)'], '0.772');
});

test('WooCommerce converts Wix weight and package units, and escapes commas in categories', () => {
  const csv = W.formatCsv([
    'handle', 'fieldType', 'name', 'price', 'inventory', 'weight',
    'packageLength', 'packageWidth', 'packageHeight', 'packageUnit', 'categorySlugs'
  ], [
    { handle: 'p1', fieldType: 'PRODUCT', name: 'Metric One', price: '5', inventory: '1', weight: '500',
      packageLength: '10', packageWidth: '5', packageHeight: '2', packageUnit: 'mm', categorySlugs: 'Cards, Notes;Gifts' },
    { handle: 'p2', fieldType: 'PRODUCT', name: 'Imperial One', price: '5', inventory: '1', weight: '1',
      packageLength: '2', packageWidth: '1', packageHeight: '1', packageUnit: 'in' }
  ]);
  const p = W.parseWix(csv);
  const kg = W.buildWoo(p, { weightUnit: 'g', wooWeightUnit: 'kg' });
  const r = rowsOf(kg.csv);
  assert.equal(r[0]['Weight (kg)'], '0.5');
  assert.equal(r[0]['Length (cm)'], '1');
  assert.equal(r[0]['Width (cm)'], '0.5');
  assert.equal(r[0]['Height (cm)'], '0.2');
  assert.equal(r[0]['Categories'], 'Cards\\, Notes, Gifts');
  assert.equal(r[1]['Weight (kg)'], '0.001');
  assert.equal(r[1]['Length (cm)'], '5.08');

  const kg2 = W.buildWoo(p, { weightUnit: 'g', wooWeightUnit: 'lb' });
  const r2 = rowsOf(kg2.csv);
  assert.equal(r2[0]['Weight (lbs)'], '1.102');
  assert.equal(r2[0]['Length (in)'], '0.39');
  const lbIn = W.formatCsv(['handle', 'fieldType', 'name', 'price', 'inventory', 'weight'], [
    { handle: 'p3', fieldType: 'PRODUCT', name: 'One Pound', price: '5', inventory: '1', weight: '1' }
  ]);
  const r3 = rowsOf(W.buildWoo(W.parseWix(lbIn), { weightUnit: 'lb', wooWeightUnit: 'lb' }).csv);
  assert.equal(r3[0]['Weight (lbs)'], '1');
});

test('WooCommerce generates and de-duplicates SKUs so variations can attach to parents', () => {
  const csv = W.formatCsv([
    'handle', 'fieldType', 'name', 'price', 'inventory', 'sku',
    'productOptionName[1]', 'productOptionType[1]', 'productOptionChoices[1]'
  ], [
    { handle: 'h1', fieldType: 'PRODUCT', name: 'Mug', price: '10', inventory: '2', sku: '',
      'productOptionName[1]': 'Color', 'productOptionChoices[1]': 'Red;Blue' },
    { handle: 'h1', fieldType: 'VARIANT', price: '10', inventory: '1', sku: '', 'productOptionChoices[1]': 'Red' },
    { handle: 'h1', fieldType: 'VARIANT', price: '11', inventory: '1', sku: '', 'productOptionChoices[1]': 'Blue' },
    { handle: 'h2', fieldType: 'PRODUCT', name: 'Mug', price: '10', inventory: '2', sku: '',
      'productOptionName[1]': 'Color', 'productOptionChoices[1]': 'Red' },
    { handle: 'h2', fieldType: 'VARIANT', price: '10', inventory: '1', sku: 'mug-red', 'productOptionChoices[1]': 'Red' },
    { handle: 'h3', fieldType: 'PRODUCT', name: 'Plain A', price: '3', inventory: '1', sku: 'DUP' },
    { handle: 'h4', fieldType: 'PRODUCT', name: 'Plain B', price: '4', inventory: '1', sku: 'DUP' },
    { handle: 'h5', fieldType: 'PRODUCT', name: 'Plain C', price: '5', inventory: '1', sku: '' }
  ]);
  const p = W.parseWix(csv);
  const w = W.buildWoo(p);
  const rows = rowsOf(w.csv);
  const parent1 = rows.find((r) => r['Type'] === 'variable' && r['Name'] === 'Mug');
  const parents = rows.filter((r) => r['Type'] === 'variable').map((r) => r['SKU']);
  assert.deepEqual(parents, ['mug', 'mug-2']);
  const vars = rows.filter((r) => r['Type'] === 'variation');
  assert.equal(vars[0]['Parent'], 'mug');
  assert.equal(vars[0]['SKU'], 'mug-red');
  assert.equal(vars[1]['SKU'], 'mug-blue');
  assert.equal(vars[0]['Name'], 'Mug - Red');
  assert.equal(vars[2]['Parent'], 'mug-2');
  assert.equal(vars[2]['SKU'], 'mug-red-2');
  const plain = rows.filter((r) => r['Type'] === 'simple');
  assert.deepEqual(plain.map((r) => r['SKU']), ['DUP', 'DUP-2', '']);
  assert.equal(w.stats.generatedParentSkus, 2);
  assert.equal(w.stats.generatedVariationSkus, 2);
  assert.equal(w.stats.renamedSkus, 2);
  assert.ok(w.notes.length >= 3);
  assert.ok(parent1);
});

test('options without variant rows expand into combinations; swatch codes become labels', () => {
  const csv = W.formatCsv([
    'handle', 'fieldType', 'name', 'price', 'strikethroughPrice', 'inventory', 'sku',
    'productOptionName[1]', 'productOptionType[1]', 'productOptionChoices[1]',
    'productOptionName[2]', 'productOptionType[2]', 'productOptionChoices[2]'
  ], [
    { handle: 'tee', fieldType: 'PRODUCT', name: 'Tee', price: '20', strikethroughPrice: '25', inventory: '7', sku: 'TEE',
      'productOptionName[1]': 'Color', 'productOptionType[1]': 'SWATCH_CHOICES', 'productOptionChoices[1]': '#111111:Black;#ffffff:White',
      'productOptionName[2]': 'Size', 'productOptionType[2]': 'TEXT_CHOICES', 'productOptionChoices[2]': 'S;M' }
  ]);
  const p = W.parseWix(csv);
  assert.equal(p.stats.expandedProducts, 1);
  assert.equal(p.stats.expandedVariants, 4);
  const tee = p.products[0];
  assert.deepEqual(tee.options, [{ name: 'Color', values: ['Black', 'White'] }, { name: 'Size', values: ['S', 'M'] }]);
  assert.deepEqual(tee.variants.map((v) => v.values.join('/')), ['Black/S', 'Black/M', 'White/S', 'White/M']);
  assert.ok(tee.variants.every((v) => v.price === 20 && v.compareAt === 25 && v.inventory.qty === 7));

  const s = W.buildShopify(p);
  const srows = rowsOf(s.csv);
  assert.equal(srows.length, 4);
  assert.equal(srows[0]['Option1 Name'], 'Color');
  assert.equal(srows[0]['Option2 Name'], 'Size');
  assert.equal(srows[1]['Option1 Name'], '');
  assert.equal(srows[1]['Option1 Value'], 'Black');
  assert.equal(srows[1]['Option2 Value'], 'M');
  assert.equal(srows[2]['Option1 Value'], 'White');
  assert.equal(srows[0]['Variant Price'], '20.00');
  assert.equal(srows[0]['Variant Compare At Price'], '25.00');
  assert.equal(srows[0]['Variant Inventory Qty'], '7');

  const w = W.buildWoo(p);
  const wrows = rowsOf(w.csv);
  assert.equal(wrows.length, 5);
  assert.equal(wrows[0]['Type'], 'variable');
  assert.equal(wrows[0]['Attribute 1 value(s)'], 'Black, White');
  assert.equal(wrows[1]['Type'], 'variation');
  assert.equal(wrows[1]['Parent'], 'TEE');
  assert.equal(wrows[1]['SKU'], 'TEE-black-s');
  assert.equal(wrows[1]['Regular price'], '25.00');
  assert.equal(wrows[1]['Sale price'], '20.00');
});

test('old layout options with variant rows and media row URLs; new media ID forms', () => {
  const oldCsv = W.formatCsv([
    'handleId', 'fieldType', 'name', 'description', 'productImageUrl', 'collection', 'sku', 'ribbon', 'price',
    'surcharge', 'visible', 'discountMode', 'discountValue', 'inventory', 'weight', 'cost',
    'productOptionName1', 'productOptionType1', 'productOptionDescription1',
    'productOptionName2', 'productOptionType2', 'productOptionDescription2',
    'additionalInfoTitle1', 'additionalInfoDescription1', 'customTextField1', 'customTextCharLimit1', 'customTextMandatory1', 'brand'
  ], [
    { handleId: 'p1', fieldType: 'Product', name: 'Shirt', description: 'Plain <b>shirt</b>', productImageUrl: 'https://x.test/1.jpg;https://x.test/2.jpg',
      collection: 'Tops', price: '30', visible: 'true', inventory: '5', weight: '0.2', cost: '10',
      productOptionName1: 'Color', productOptionType1: 'COLOR', productOptionDescription1: 'Red;Blue',
      productOptionName2: 'Size', productOptionType2: 'DROP_DOWN', productOptionDescription2: 'S;M',
      additionalInfoTitle1: 'Fit', additionalInfoDescription1: '<p>True to size.</p>', customTextField1: 'Name', brand: 'Acme' },
    { handleId: 'p1', fieldType: 'Variant', sku: 'SHIRT-R-S', inventory: '2', productOptionDescription1: 'Red', productOptionDescription2: 'S' },
    { handleId: 'p1', fieldType: 'Variant', sku: 'SHIRT-B-M', price: '35', surcharge: '2', inventory: '3', productOptionDescription1: 'Blue', productOptionDescription2: 'M' },
    { handleId: 'p1', fieldType: 'Media', productImageUrl: 'https://x.test/3.jpg' }
  ]);
  const p = W.parseWix(oldCsv);
  assert.equal(p.ok, true);
  assert.equal(p.products.length, 1);
  const shirt = p.products[0];
  assert.deepEqual(shirt.options, [{ name: 'Color', values: ['Red', 'Blue'] }, { name: 'Size', values: ['S', 'M'] }]);
  assert.equal(shirt.images.map((i) => i.url).join(','), 'https://x.test/1.jpg,https://x.test/2.jpg,https://x.test/3.jpg');
  assert.deepEqual(shirt.variants[0].values, ['Red', 'S']);
  assert.deepEqual(shirt.variants[1].values, ['Blue', 'M']);
  assert.equal(shirt.variants[0].price, 30);
  assert.equal(shirt.variants[1].price, 37); // own price 35 + surcharge 2
  assert.equal(shirt.variants[0].cost, 10);
  assert.equal(shirt.variants[0].weight, 0.2);
  assert.equal(shirt.modifiers.length, 0);
  assert.equal(shirt.customFields.length, 1);
  assert.equal(shirt.infoSections.length, 1);
  const srows = rowsOf(W.buildShopify(p).csv);
  assert.equal(srows.length, 4); // 2 variants + 2 extra image rows
  assert.equal(srows[1]['Option1 Value'], 'Blue');
  assert.equal(srows[1]['Option2 Value'], 'M');
  assert.equal(srows[2]['Image Src'], 'https://x.test/2.jpg');
  assert.equal(srows[2]['Image Position'], '2');
  assert.equal(srows[3]['Image Src'], 'https://x.test/3.jpg');
  assert.equal(srows[3]['Image Position'], '3');

  const newCsv = W.formatCsv(['handle', 'fieldType', 'name', 'visible', 'plainDescription', 'media', 'mediaAltText', 'price', 'inventory', 'sku'], [
    { handle: 'n1', fieldType: 'product', name: 'Lamp', visible: 'false', plainDescription: 'Warm "brass" lamp, 30 cm.\nSecond line.',
      media: 'wix:image://v1/abc_lamp~mv2.jpg#originWidth=800&originHeight=600', mediaAltText: 'Brass lamp', price: '$1,299.50', inventory: 'OUT_OF_STOCK', sku: 'LAMP' },
    { handle: 'n1', fieldType: 'MEDIA', media: 'https://cdn.test/lamp2.jpg', mediaAltText: 'Lamp on' },
    { handle: 'n1', fieldType: 'MEDIA', media: 'https://cdn.test/lamp2.jpg', mediaAltText: 'Duplicate' }
  ]);
  const pn = W.parseWix(newCsv);
  assert.equal(pn.ok, true);
  const lamp = pn.products[0];
  assert.equal(lamp.price, 1299.5);
  assert.equal(lamp.visible, false);
  assert.equal(lamp.images.length, 2);
  assert.equal(lamp.images[0].url, 'https://static.wixstatic.com/media/abc_lamp~mv2.jpg');
  assert.equal(lamp.images[0].alt, 'Brass lamp');
  assert.match(lamp.descriptionHtml, /Warm &quot;brass&quot; lamp, 30 cm\.<br>Second line\./);
  assert.equal(pn.stats.mediaIdsConverted, 1);
});

test('both outputs are valid CSV with consistent column counts and survive re-parsing', () => {
  const p = W.parseWix(NEW_CSV);
  const s = W.buildShopify(p);
  const w = W.buildWoo(p, { appendInfoSections: true });
  for (const out of [s, w]) {
    const parsed = W.parseCsv(out.csv);
    assert.equal(parsed.rows[0].length, out.columns.length);
    for (const row of parsed.rows) assert.equal(row.length, out.columns.length);
  }
  // body HTML with commas and quotes stays inside one cell
  const srows = rowsOf(s.csv);
  assert.ok(srows[0]['Body (HTML)'].includes('Wheel-thrown'));
  const prow = W.parseWix(W.formatCsv(['handle', 'fieldType', 'name', 'price', 'inventory', 'plainDescription'], [
    { handle: 'q1', fieldType: 'PRODUCT', name: 'Quote, "Test"', plainDescription: 'He said "hello", then left.', price: '9', inventory: '1' }
  ]));
  const qs = rowsOf(W.buildShopify(prow).csv);
  assert.equal(qs[0]['Title'], 'Quote, "Test"');
  assert.match(qs[0]['Body (HTML)'], /&quot;hello&quot;, then left/);
  const qw = rowsOf(W.buildWoo(prow).csv);
  assert.equal(qw[0]['Name'], 'Quote, "Test"');
});

test('bad input gives clear errors instead of throwing', () => {
  assert.equal(W.parseWix('').ok, false);
  assert.match(W.parseWix('').error, /Paste or drop/);
  const wrong = W.parseWix('Name,Price\nMug,10\n');
  assert.equal(wrong.ok, false);
  assert.match(wrong.error, /handleId|handle/);
  const none = W.parseWix('handle,fieldType,name,price\np1,MEDIA,,\n');
  assert.equal(none.ok, false);
  assert.match(none.error, /No product rows/);
  const p = W.parseWix(W.sampleCsv());
  assert.equal(p.ok, true);
  assert.equal(W.parseWix(W.sampleOldCsv()).ok, true);
});

test('missing handle on a product row is tolerated and reported', () => {
  const csv = W.formatCsv(['handle', 'fieldType', 'name', 'price', 'inventory'], [
    { handle: '', fieldType: 'PRODUCT', name: 'Nameless Handle', price: '4', inventory: '1' },
    { handle: 'ok', fieldType: 'PRODUCT', name: 'Fine', price: '5', inventory: '1' }
  ]);
  const p = W.parseWix(csv);
  assert.equal(p.ok, true);
  assert.equal(p.products.length, 2);
  assert.ok(p.warnings.some((w) => /no handle/.test(w)));
  const s = W.buildShopify(p);
  assert.equal(s.stats.products, 2);
  assert.ok(rowsOf(s.csv).some((r) => r['Title'] === 'Nameless Handle'));
});
