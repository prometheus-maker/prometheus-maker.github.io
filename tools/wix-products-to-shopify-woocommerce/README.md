# Wix products to Shopify & WooCommerce CSV converter

Free, client-side page: drop a Wix Stores product export CSV to download a Shopify product CSV
(`wix-products-shopify.csv`) or a WooCommerce product CSV (`wix-products-woocommerce.csv`).
Reads both Wix export layouts: current (`handle`, `PRODUCT` / `VARIANT` / `MEDIA` rows,
`plainDescription`, `productOptionName[n]` / `productOptionChoices[n]`) and older
(`handleId`, 53 columns, `Product` / `Variant` / `Media` rows, `productOptionName1..6`,
`additionalInfoTitle1..6`).

- Page: `index.html` (reuses the site stylesheet, fonts at `../fonts/`, `mark.svg` at `../../mark.svg`)
- Core: `wixcsv.js` (CSV parser/writer, Wix CSV parser, Shopify and WooCommerce builders, samples;
  no dependencies; UMD: `window.WixProducts`, Node `require`)
- Tests: `node --test tools/wix-products-to-shopify-woocommerce/tests/` (from the site repo root)
- Fixtures: `tests/fixtures/wix-products-new.csv`, `tests/fixtures/wix-products-old.csv`
  (invented Harbour Lane Pottery data, fake)
- Quiet link to Blog Backup: Blog Export (`https://www.wix.com/app-market/prometheus-blog-backup-export`)
  in the top bar, the product check card and the footer; no large CTA button.
- Live (after publish): https://prometheus-maker.github.io/tools/wix-products-to-shopify-woocommerce/
