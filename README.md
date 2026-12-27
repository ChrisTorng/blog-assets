# blog-assets

Original blog image sources. Public base URL: https://assets.christorng.idv.tw.

- Upload original JPG, PNG, WebP or other source images to `images/`. Use the original path in article Markdown, e.g. `![Caption](/blog-assets/images/2026/example.png)`.
- Do not commit generated images or the responsive manifest. GitHub Actions builds the AVIF and JPEG renditions and publishes them, originals, and branding with GitHub Pages. Existing `/images/` and `/responsive/` URLs stay stable.
- `npm ci`, then `npm run build` generates ignored `responsive/` and `responsive-images.json`. `npm start` starts the loopback-only server on port 3002.
- The public manifest at `/responsive-images.json` describes actual image dimensions and available sizes. Production web pages use it for responsive images. Links to an original image are preserved.
- Project preview images belong in their individual public repositories and are linked directly, not copied here.
