import { open } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { APIError, type CollectionBeforeValidateHook, type CollectionConfig } from "payload";
import { linkedTags } from "../../lib/cms/tags";
import { isStaff } from "../access/roles";
import { seedKey } from "../fields/seed-key";
import { revalidateWhenChanged } from "../hooks/revalidate-on-publish";

const dirname = path.dirname(fileURLToPath(import.meta.url));

/**
 * The pictures an upload may be, and SVG is not one of them: an SVG can carry script, and the
 * browser runs it when the file is opened on its own URL. A file may be 10 MiB (SPEC §7.1, the root
 * config's `upload.limits`; HTTP 413 above it).
 */
export const IMAGE_MIME_TYPES = [
  "image/jpeg",
  "image/png",
  "image/webp",
  "image/avif",
  "image/gif",
];

/**
 * The `video` block's files (T63, D79): MP4 and WebM videos, and WebVTT captions. Only pictures
 * get the sizes below; Payload stores any other file as it came.
 */
export const VIDEO_MIME_TYPES = ["video/mp4", "video/webm", "text/vtt"];

export const MAX_MEDIA_FILESIZE = 10 * 1024 * 1024;

export const MEDIA_MIME_EXTENSIONS: Readonly<Record<string, readonly string[]>> = {
  "image/jpeg": [".jpg", ".jpeg"],
  "image/png": [".png"],
  "image/webp": [".webp"],
  "image/avif": [".avif"],
  "image/gif": [".gif"],
  "video/mp4": [".mp4", ".m4v"],
  "video/webm": [".webm"],
  "text/vtt": [".vtt"],
};

const ALLOWED_MEDIA_EXTENSIONS = new Set(Object.values(MEDIA_MIME_EXTENSIONS).flat());

// eslint-disable-next-line no-control-regex
const CONTROL_CHARS = /[\u0000-\u001f\u007f]/;

export function normalizeMediaMime(mimeType: string | undefined): string {
  return (mimeType ?? "").trim().toLowerCase().split(";")[0]?.trim() ?? "";
}

export function validateMediaFilename(raw: string): string {
  if (
    typeof raw !== "string" ||
    raw === "" ||
    raw.trim() !== raw ||
    raw === "." ||
    raw === ".." ||
    raw.includes("/") ||
    raw.includes("\\") ||
    CONTROL_CHARS.test(raw)
  ) {
    throw new APIError("Invalid media filename.", 400);
  }
  const ext = path.posix.extname(raw).toLowerCase();
  if (!ALLOWED_MEDIA_EXTENSIONS.has(ext)) {
    throw new APIError(`Media extension "${ext}" is not allowed.`, 400);
  }
  return raw;
}

export function matchesMediaMagicBytes(mimeType: string, head: Buffer): boolean {
  const mime = normalizeMediaMime(mimeType);
  switch (mime) {
    case "image/jpeg":
      return head.length >= 3 && head[0] === 0xff && head[1] === 0xd8 && head[2] === 0xff;
    case "image/png":
      return (
        head.length >= 8 &&
        head[0] === 0x89 &&
        head[1] === 0x50 &&
        head[2] === 0x4e &&
        head[3] === 0x47 &&
        head[4] === 0x0d &&
        head[5] === 0x0a &&
        head[6] === 0x1a &&
        head[7] === 0x0a
      );
    case "image/gif": {
      if (head.length < 6) return false;
      const sig = head.subarray(0, 6).toString("ascii");
      return sig === "GIF87a" || sig === "GIF89a";
    }
    case "image/webp":
      return (
        head.length >= 12 &&
        head.subarray(0, 4).toString("ascii") === "RIFF" &&
        head.subarray(8, 12).toString("ascii") === "WEBP"
      );
    case "image/avif": {
      if (
        head.length < 12 ||
        head.readUInt32BE(0) < 12 ||
        head.subarray(4, 8).toString("ascii") !== "ftyp"
      ) {
        return false;
      }
      const box = head.subarray(8, Math.min(head.length, 64)).toString("ascii");
      return box.includes("avif") || box.includes("avis");
    }
    case "video/mp4": {
      if (
        head.length < 12 ||
        head.readUInt32BE(0) < 12 ||
        head.subarray(4, 8).toString("ascii") !== "ftyp"
      ) {
        return false;
      }
      const major = head.subarray(8, 12).toString("ascii");
      return major !== "avif" && major !== "avis";
    }
    case "video/webm":
      return (
        head.length >= 4 &&
        head[0] === 0x1a &&
        head[1] === 0x45 &&
        head[2] === 0xdf &&
        head[3] === 0xa3
      );
    case "text/vtt": {
      if (head.length < 6 || head.includes(0)) return false;
      const text = head.toString("utf8").replace(/^\uFEFF/, "");
      if (!/^WEBVTT(?:$|[ \t\r\n])/.test(text)) return false;
      return !/<(?:script|svg|html|iframe)\b/i.test(text);
    }
    default:
      return false;
  }
}

export function validateMediaUpload(input: {
  filename: string;
  mimeType: string;
  filesize: number;
  head?: Buffer;
}): void {
  const filename = validateMediaFilename(input.filename);
  const mime = normalizeMediaMime(input.mimeType);
  if (!Object.hasOwn(MEDIA_MIME_EXTENSIONS, mime)) {
    throw new APIError(`Media MIME type "${mime}" is not allowed.`, 400);
  }
  const ext = path.posix.extname(filename).toLowerCase();
  if (!MEDIA_MIME_EXTENSIONS[mime]!.includes(ext)) {
    throw new APIError(`Media extension "${ext}" does not match MIME type "${mime}".`, 400);
  }
  if (
    typeof input.filesize !== "number" ||
    !Number.isFinite(input.filesize) ||
    input.filesize < 1 ||
    input.filesize > MAX_MEDIA_FILESIZE
  ) {
    throw new APIError(`Media file size must be between 1 and ${MAX_MEDIA_FILESIZE} bytes.`, 400);
  }
  if (input.head !== undefined && !matchesMediaMagicBytes(mime, input.head)) {
    throw new APIError(`Media file contents do not match declared MIME type "${mime}".`, 400);
  }
}

async function readMediaFileInfo(file: {
  data?: Buffer;
  tempFilePath?: string;
  size?: number;
}): Promise<{ head: Buffer; filesize: number }> {
  const reportedSize = typeof file.size === "number" ? file.size : undefined;
  if (Buffer.isBuffer(file.data) && file.data.length > 0) {
    return {
      head: file.data.subarray(0, 128),
      filesize: reportedSize ?? file.data.length,
    };
  }
  if (typeof file.tempFilePath === "string" && file.tempFilePath !== "") {
    const handle = await open(file.tempFilePath, "r");
    try {
      const buf = Buffer.alloc(128);
      const [{ bytesRead }, info] = await Promise.all([
        handle.read(buf, 0, 128, 0),
        reportedSize === undefined ? handle.stat() : Promise.resolve(undefined),
      ]);
      return {
        head: buf.subarray(0, bytesRead),
        filesize: reportedSize ?? info?.size ?? 0,
      };
    } finally {
      await handle.close();
    }
  }
  return { head: Buffer.alloc(0), filesize: reportedSize ?? 0 };
}

const validateMediaBeforeValidate: CollectionBeforeValidateHook = async ({ data, req }) => {
  if (req.file !== undefined) {
    const { head, filesize } = await readMediaFileInfo(req.file);
    const filename = req.file.name || (typeof data?.filename === "string" ? data.filename : "");
    validateMediaUpload({
      filename,
      mimeType: req.file.mimetype || (typeof data?.mimeType === "string" ? data.mimeType : ""),
      filesize,
      head,
    });
  }
  return data;
};

/**
 * The sizes every image is stored in (T59, SPEC §7.1), cropped around the editor's focal point:
 * WebP for the page's own pictures, JPEG for `og` because not every crawler reads WebP. A read
 * returns each size's URL under `sizes.<name>.url`.
 */
export const IMAGE_SIZES = [
  { name: "thumb", width: 400, formatOptions: { format: "webp", options: { quality: 80 } } },
  { name: "card", width: 800, formatOptions: { format: "webp", options: { quality: 80 } } },
  { name: "hero", width: 1920, formatOptions: { format: "webp", options: { quality: 80 } } },
  {
    name: "og",
    width: 1200,
    height: 630,
    formatOptions: { format: "jpeg", options: { quality: 85 } },
  },
] satisfies NonNullable<Exclude<CollectionConfig["upload"], boolean | undefined>["imageSizes"]>;

const revalidationHooks = revalidateWhenChanged({
  fields: ["filename", "url", "alt", "width", "height", "mimeType"],
  tags: linkedTags,
});

export const Media: CollectionConfig = {
  slug: "media",
  admin: { useAsTitle: "filename" },
  access: {
    read: () => true,
    create: isStaff,
    update: isStaff,
    delete: isStaff,
  },
  // The content globals, the pages' blocks and the catalog's content embed an upload's file, size
  // and alt text (a logo, a block's picture or video, a category's banner): a replaced file or a
  // new alt text refreshes them (T61, T63, T69). Note: direct R2 public URLs bypass `/api/media/file/*`,
  // so production Cloudflare R2 custom domains must also enforce `X-Content-Type-Options: nosniff`
  // via a Response Header Transform Rule (`docs/DEPLOY.md` / `docs/GO-LIVE.md`).
  hooks: {
    ...revalidationHooks,
    beforeValidate: [validateMediaBeforeValidate],
  },
  upload: {
    // `apps/storefront/media`, git-ignored (T01), without the S3_* keys; with them the files are on
    // R2 (`payload/storage.ts`, M6 D127), which adds the `prefix` and `_objectKey` fields.
    staticDir: path.resolve(dirname, "../../../media"),
    mimeTypes: [...IMAGE_MIME_TYPES, ...VIDEO_MIME_TYPES],
    imageSizes: IMAGE_SIZES,
    focalPoint: true,
    // The admin's list shows the small size instead of the original.
    adminThumbnail: "thumb",
    modifyResponseHeaders: ({ headers }) => {
      const next = new Headers(headers);
      next.set("X-Content-Type-Options", "nosniff");
      return next;
    },
  },
  fields: [
    {
      name: "alt",
      type: "text",
      localized: true,
      required: true,
      admin: { description: "What the picture shows; for a video or captions file, what it is." },
    },
    { name: "caption", type: "textarea", localized: true },
    // The seeded Home's hero picture (T65) is found again by its key.
    seedKey(),
  ],
};
