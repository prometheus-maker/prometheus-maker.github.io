# Wix blog to WordPress WXR converter

Free, client-side page: drop a Wix blog RSS feed (`blog-feed.xml`) to download a WordPress WXR 1.2
import file (`wix-blog-wordpress.xml`). One `wp:author` WordPress user per Wix author, publish or draft,
feed categories as tags or categories, excerpt note toggle, per-post WXR preview.

- Page: `index.html` (reuses the site stylesheet, fonts at `../fonts/`, `mark.svg` at `../../mark.svg`)
- Core: `wxr.js` (RSS/Atom parser, feed check, WXR builder, sample feed; no dependencies; UMD: `window.WxrTool`, Node `require`)
- Tests: `node --test tools/wix-blog-to-wordpress/tests/` (from the site repo root)
- Fixture: `tests/fixtures/blog-feed.xml` (invented 20-post Harbour Lane Pottery feed, fake data)
- Quiet link to Blog Backup: Blog Export (`https://www.wix.com/app-market/prometheus-blog-backup-export`)
  in the top bar, the WXR check card and the footer; no large CTA button.
- Live: https://prometheus-maker.github.io/tools/wix-blog-to-wordpress/
