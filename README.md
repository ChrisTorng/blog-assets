# blog-assets

Original article images and generated responsive variants for the blog. Public base URL: https://assets.christorng.idv.tw.

```sh
npm install
npm run build
npm start
```

Build reads JPG, PNG and WebP under `images/`, writes AVIF/JPEG variants to `responsive/` and updates the website's `data/responsive-images.json` manifest. Commit both repositories' related outputs together. Set `BLOG_REPO` or pass `--website-root=<path>` if the website repository is not adjacent.

The local server runs at http://localhost:3002/ with cache disabled and loopback-only access. Original URLs remain available.
