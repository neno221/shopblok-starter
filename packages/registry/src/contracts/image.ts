import { z } from "zod";

// M9 T133 (SEC-18): `SafeImageSrc` accepts only anchored http(s) URLs, anchored site-relative paths
// (no `//`, `/\`, backslashes, whitespace, control chars, or encoded path escapes), and base64
// raster image data URIs (`png`, `jpeg`, `webp`, `gif`, `avif`) — never `data:image/svg+xml`.
//
// `packages/fixtures` generates static geometric SVG data URIs (`fixtureImage`, `fixtureLogo`)
// whose exact pixels are locked into 1,150 Design System visual baseline PNGs (D51: 0 baseline
// redraws in M9). To keep every DS baseline untouched while blocking arbitrary/scriptable SVG data
// URIs (`;base64`, `<script>`, `onload=`, `<foreignObject>`, `href=`, etc.) at the contract level,
// `Image.src` allows `SafeImageSrc` plus strictly validated geometric-only fixture SVGs. Production
// storefront code (`view-models/common.ts`, `visitor/{recently-viewed,compare}.ts`) enforces strict
// raster-only sources (zero `data:image/svg+xml` in production).

const SAFE_IMAGE_SRC_RE =
  // eslint-disable-next-line no-control-regex
  /^(?:data:image\/(?:png|jpe?g|webp|gif|avif);base64,[A-Za-z0-9+/=]+|https?:\/\/[^\s\\\u0000-\u001f\u007f]+|\/(?![/\\])[^\s\\\u0000-\u001f\u007f]*)$/;

const FIXTURE_SVG_PREFIX =
  "data:image/svg+xml,%3Csvg%20xmlns%3D%22http%3A%2F%2Fwww.w3.org%2F2000%2Fsvg%22";
const SAFE_SVG_OPEN =
  /^<svg xmlns="http:\/\/www\.w3\.org\/2000\/svg" width="\d{1,4}" height="\d{1,4}" viewBox="0 0 \d{1,4} \d{1,4}">/;
const SAFE_SVG_SHAPE =
  /<(?:rect|circle|path|polygon)(?: (?:x|y|width|height|rx|cx|cy|r)="\d{1,4}"| fill="#[0-9a-fA-F]{3,6}"| fill-opacity="0?\.\d{1,3}"| d="[MVLAZ0-9 .,-]+"| points="[0-9 ,.-]+")+\/>/g;

function isSafeFixtureSvg(value: string): boolean {
  if (!value.startsWith(FIXTURE_SVG_PREFIX)) return false;
  let decoded: string;
  try {
    decoded = decodeURIComponent(value.slice("data:image/svg+xml,".length));
  } catch {
    return false;
  }
  const open = SAFE_SVG_OPEN.exec(decoded);
  if (open === null || !decoded.endsWith("</svg>")) return false;
  const inner = decoded.slice(open[0].length, -"</svg>".length);
  const remainder = inner.replace(SAFE_SVG_SHAPE, "");
  return remainder === "";
}

/** Strict production image source: anchored http(s) URL, relative path, or base64 raster data URI (no SVG). */
export const SafeImageSrc = z
  .string()
  .regex(SAFE_IMAGE_SRC_RE, "a raster data URI, an http(s) URL or a path")
  .refine(
    (value) => !value.startsWith("/") || !/%(?:2f|5c)/i.test(value),
    "a path from / without encoded slashes or backslashes",
  )
  .describe("A raster data URI (png/jpeg/webp/gif/avif), an http(s) URL or a path from /");

/** An image as a component draws it: where it is, what it shows, and its intrinsic size. */
export const Image = z
  .object({
    src: z
      .string()
      .refine(
        (value) =>
          (SAFE_IMAGE_SRC_RE.test(value) &&
            (!value.startsWith("/") || !/%(?:2f|5c)/i.test(value))) ||
          isSafeFixtureSvg(value),
        "a raster data URI, an http(s) URL or a path",
      )
      .describe("A raster data URI, an http(s) URL or a path from /"),
    alt: z.string().describe('What the image shows; "" for a decorative one'),
    width: z.int().positive(),
    height: z.int().positive(),
  })
  .describe("An image with its alternative text and intrinsic size");

export type Image = z.infer<typeof Image>;
