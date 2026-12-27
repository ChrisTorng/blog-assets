import { mkdir, readFile, readdir, rename, rm, writeFile } from "fs/promises";
import path from "path";
import sharp from "sharp";

const imageWidths = [320, 480, 768, 1024, 1280, 1600];
const supportedExtensions = new Set([".jpg", ".jpeg", ".png", ".webp"]);
const outputFormats = [
  { key: "avif", extension: ".avif" },
  { key: "jpeg", extension: ".jpg" },
];
const assetRoot = process.cwd();
const sourceRoot = path.join(assetRoot, "images");
const outputRoot = path.join(assetRoot, "responsive");
const temporaryOutputRoot = path.join(assetRoot, ".responsive-build");
const manifestPath = path.join(assetRoot, "responsive-images.json");
const outputNames = new Map();
const concurrency = Math.max(
  1,
  Number.parseInt(process.env.IMAGE_BUILD_CONCURRENCY || "4", 10),
);

function encodePath(relativePath) {
  return relativePath.split(path.sep).map(encodeURIComponent).join("/");
}

function originalUrl(relativePath) {
  return `/blog-assets/images/${encodePath(relativePath)}`;
}

function responsiveUrl(relativePath) {
  return `/blog-assets/responsive/${encodePath(relativePath)}`;
}

async function collectImageFiles(directory) {
  const entries = await readdir(directory, { withFileTypes: true });
  const files = [];

  for (const entry of entries) {
    const absolutePath = path.join(directory, entry.name);

    if (entry.isDirectory()) {
      files.push(...(await collectImageFiles(absolutePath)));
    } else if (
      entry.isFile() &&
      supportedExtensions.has(path.extname(entry.name).toLowerCase())
    ) {
      files.push(absolutePath);
    }
  }

  return files;
}

async function resizeImage(sourceBuffer, width, format) {
  const image = sharp(sourceBuffer)
    .rotate()
    .resize({ width, withoutEnlargement: true });

  if (format === "avif") return image.avif({ quality: 58 }).toBuffer();

  return image
    .flatten({ background: "#ffffff" })
    .jpeg({ quality: 82, mozjpeg: true })
    .toBuffer();
}

async function generateVariant(sourceMetadata, sourcePath, sourceBuffer, width, format) {
  const sourceRelative = path.relative(sourceRoot, sourcePath);
  const sourceDirectory = path.dirname(sourceRelative);
  const sourceBaseName = outputNames.get(sourcePath);
  const outputRelative = path.join(
    sourceDirectory,
    `${sourceBaseName}-${width}w${format.extension}`,
  );
  const outputPath = path.join(temporaryOutputRoot, outputRelative);
  const resized = await resizeImage(sourceBuffer, width, format.key);
  const dimensions = await sharp(resized).metadata();
  const height = dimensions.height;

  await mkdir(path.dirname(outputPath), { recursive: true });
  await writeFile(outputPath, resized);

  return { src: responsiveUrl(outputRelative), width: dimensions.width, height, bytes: resized.length };
}

async function generateImageEntry(sourcePath) {
  const sourceBuffer = await readFile(sourcePath);
  const sourceMetadata = await sharp(sourceBuffer).metadata();
  if (!sourceMetadata.width || !sourceMetadata.height) {
    throw new Error(
      `Unable to read dimensions: ${path.relative(assetRoot, sourcePath)}`,
    );
  }

  const sourceRelative = path.relative(sourceRoot, sourcePath);
  const dims = sourceMetadata.autoOrient ?? sourceMetadata;
  sourceMetadata.width = dims.width;
  sourceMetadata.height = dims.height;
  const maxWidth = Math.min(sourceMetadata.width, imageWidths.at(-1));
  const widths = [...new Set([...imageWidths.filter((width) => width < maxWidth), maxWidth])];
  const formats = Object.fromEntries(
    outputFormats.map((format) => [format.key, []]),
  );

  for (const width of widths) {
    const variants = await Promise.all(
      outputFormats.map((format) =>
        generateVariant(sourceMetadata, sourcePath, sourceBuffer, width, format),
      ),
    );
    variants.forEach((variant, index) =>
      formats[outputFormats[index].key].push(variant),
    );
  }

  if (formats.jpeg.length === 0) {
    throw new Error(
      `Image is too small for responsive variants: ${sourceRelative}`,
    );
  }

  return {
    key: originalUrl(sourceRelative),
    entry: {
      width: sourceMetadata.width,
      height: sourceMetadata.height,
      bytes: sourceBuffer.length,
      hasAlpha: Boolean(sourceMetadata.hasAlpha),
      animated: (sourceMetadata.pages ?? 1) > 1,
      formats,
      fallback: formats.jpeg.find(v => v.width >= 768) ?? formats.jpeg.at(-1),
    },
    variantCount: widths.length * outputFormats.length,
  };
}

async function mapWithConcurrency(items, workerCount, callback) {
  const results = new Array(items.length);
  let nextIndex = 0;

  async function worker() {
    while (nextIndex < items.length) {
      const index = nextIndex++;
      results[index] = await callback(items[index]);
    }
  }

  await Promise.all(
    Array.from({ length: Math.min(workerCount, items.length) }, worker),
  );
  return results;
}

async function main() {
  const files = (await collectImageFiles(sourceRoot)).sort((a, b) =>
    a.localeCompare(b, "en"),
  );
  if (files.length === 0)
    throw new Error(`No source images found in ${sourceRoot}`);

  // Preserve established paths; a second file with the same stem gets an
  // extension-qualified stem so the two images cannot overwrite each other.
  const names = new Set();
  for (const file of files) {
    const stem = path.basename(file, path.extname(file));
    const dir = path.relative(sourceRoot, path.dirname(file));
    let name = stem;
    let n = 0;
    while (names.has(path.join(dir, name).toLowerCase()))
      name = stem + "-" + path.extname(file).slice(1).toLowerCase() + (n++ ? "-" + n : "");
    names.add(path.join(dir, name).toLowerCase());
    outputNames.set(file, name);
  }
  await rm(temporaryOutputRoot, { recursive: true, force: true });
  await mkdir(temporaryOutputRoot, { recursive: true });

  const results = await mapWithConcurrency(
    files,
    concurrency,
    generateImageEntry,
  );
  const manifest = Object.fromEntries(
    results.map(({ key, entry }) => [key, entry]),
  );
  const variantCount = results.reduce(
    (total, result) => total + result.variantCount,
    0,
  );

  await rm(outputRoot, { recursive: true, force: true });
  await rename(temporaryOutputRoot, outputRoot);
  await writeFile(
    `${manifestPath}.tmp`,
    `${JSON.stringify(manifest, null, 2)}\n`,
  );
  await rm(manifestPath, { force: true });
  await rename(`${manifestPath}.tmp`, manifestPath);

  console.log(
    `Generated ${variantCount} variants for ${files.length} source images`,
  );
  console.log(`Updated ${manifestPath}`);
}

main().catch(async (error) => {
  await rm(temporaryOutputRoot, { recursive: true, force: true }).catch(
    () => {},
  );
  console.error(error);
  process.exitCode = 1;
});
