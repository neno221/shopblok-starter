import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import type { CollectionBeforeValidateHook, PayloadRequest } from "payload";
import { describe, expect, it } from "vitest";
import {
  IMAGE_MIME_TYPES,
  MAX_MEDIA_FILESIZE,
  matchesMediaMagicBytes,
  Media,
  validateMediaFilename,
  validateMediaUpload,
} from "./media";

describe("Media hardening (SEC-14)", () => {
  it("excludes SVG from IMAGE_MIME_TYPES and sets X-Content-Type-Options: nosniff on served responses", () => {
    expect(IMAGE_MIME_TYPES).not.toContain("image/svg+xml");
    const upload = Media.upload as {
      modifyResponseHeaders?: ({ headers }: { headers: Headers }) => Headers | void;
    };
    const headers = upload.modifyResponseHeaders?.({
      headers: new Headers({ "content-type": "image/png" }),
    }) as Headers;
    expect(headers.get("X-Content-Type-Options")).toBe("nosniff");
    expect(headers.get("content-type")).toBe("image/png");
  });

  it("rejects path traversal, control characters, disallowed extensions, and mismatched MIME types", () => {
    for (const bad of ["../x.png", "a/b.png", "a\\b.png", "x\x00.png", "x.svg", "x.html", ""]) {
      expect(() => validateMediaFilename(bad), bad).toThrow();
    }
    expect(validateMediaFilename("hero-1.webp")).toBe("hero-1.webp");

    expect(() =>
      validateMediaUpload({
        filename: "pic.jpg",
        mimeType: "image/png",
        filesize: 100,
      }),
    ).toThrow(/does not match/);

    expect(() =>
      validateMediaUpload({
        filename: "big.png",
        mimeType: "image/png",
        filesize: MAX_MEDIA_FILESIZE + 1,
      }),
    ).toThrow(/between 1 and/);
  });

  it("verifies magic bytes for images, videos, and WebVTT captions", () => {
    const png = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00]);
    const jpg = Buffer.from([0xff, 0xd8, 0xff, 0xe0]);
    const gif = Buffer.from("GIF89a");
    const webp = Buffer.from("RIFF\x00\x00\x00\x00WEBP");
    const avif = Buffer.from("\x00\x00\x00\x1cftypavif\x00\x00\x00\x00");
    const shortBoxAvif = Buffer.from("\x00\x00\x00\x08ftypavif\x00\x00\x00\x00");
    const mp4 = Buffer.from("\x00\x00\x00\x18ftypmp42\x00\x00\x00\x00");
    const shortBoxMp4 = Buffer.from("\x00\x00\x00\x04ftypmp42\x00\x00\x00\x00");
    const webm = Buffer.from([0x1a, 0x45, 0xdf, 0xa3, 0x9f]);
    const vtt = Buffer.from("WEBVTT\n\n00:00.000 --> 00:02.000\nHello\n");
    const htmlAsPng = Buffer.from("<html><script>alert(1)</script></html>");
    const scriptVtt = Buffer.from("WEBVTT\n<script>alert(1)</script>");

    expect(matchesMediaMagicBytes("image/png", png)).toBe(true);
    expect(matchesMediaMagicBytes("image/jpeg", jpg)).toBe(true);
    expect(matchesMediaMagicBytes("image/gif", gif)).toBe(true);
    expect(matchesMediaMagicBytes("image/webp", webp)).toBe(true);
    expect(matchesMediaMagicBytes("image/avif", avif)).toBe(true);
    expect(matchesMediaMagicBytes("image/avif", shortBoxAvif)).toBe(false);
    expect(matchesMediaMagicBytes("video/mp4", mp4)).toBe(true);
    expect(matchesMediaMagicBytes("video/mp4", shortBoxMp4)).toBe(false);
    expect(matchesMediaMagicBytes("video/mp4", avif)).toBe(false);
    expect(matchesMediaMagicBytes("video/webm", webm)).toBe(true);
    expect(matchesMediaMagicBytes("text/vtt", vtt)).toBe(true);
    expect(matchesMediaMagicBytes("image/png", htmlAsPng)).toBe(false);
    expect(matchesMediaMagicBytes("text/vtt", scriptVtt)).toBe(false);
  });

  it("validates req.file.data and req.file.tempFilePath in beforeValidate and allows metadata-only updates", async () => {
    const hook = Media.hooks?.beforeValidate?.[0] as CollectionBeforeValidateHook;
    const png = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

    await expect(
      hook({
        data: { alt: "Updated alt" },
        operation: "update",
        req: {} as PayloadRequest,
      } as never),
    ).resolves.toEqual({ alt: "Updated alt" });

    await expect(
      hook({
        data: { alt: "Good" },
        operation: "create",
        req: {
          file: { name: "good.png", mimetype: "image/png", size: png.length, data: png },
        } as unknown as PayloadRequest,
      } as never),
    ).resolves.toEqual({ alt: "Good" });

    await expect(
      hook({
        data: { alt: "Spoofed" },
        operation: "create",
        req: {
          file: {
            name: "spoof.png",
            mimetype: "image/png",
            size: 10,
            data: Buffer.from("<svg/>"),
          },
        } as unknown as PayloadRequest,
      } as never),
    ).rejects.toThrow(/do not match declared MIME type/);

    // Payload's generateFileData sets req.file.size = undefined when sharp does not reprocess root images.
    await expect(
      hook({
        data: { alt: "Cleared size" },
        operation: "create",
        req: {
          file: {
            name: "cleared-size.png",
            mimetype: "image/png",
            size: undefined,
            data: png,
          },
        } as unknown as PayloadRequest,
      } as never),
    ).resolves.toEqual({ alt: "Cleared size" });

    // Empty 0-byte upload still fails even when size is undefined.
    await expect(
      hook({
        data: { alt: "Empty" },
        operation: "create",
        req: {
          file: {
            name: "empty.png",
            mimetype: "image/png",
            size: undefined,
            data: Buffer.alloc(0),
          },
        } as unknown as PayloadRequest,
      } as never),
    ).rejects.toThrow(/between 1 and/);

    // Client uploads via R2 stream into req.file.tempFilePath with an empty data Buffer.
    const dir = mkdtempSync(path.join(tmpdir(), "media-hook-"));
    try {
      const tempFilePath = path.join(dir, "upload.png");
      writeFileSync(tempFilePath, png);
      await expect(
        hook({
          data: { alt: "From R2 temp file" },
          operation: "create",
          req: {
            file: {
              name: "upload.png",
              mimetype: "image/png",
              size: undefined,
              data: Buffer.alloc(0),
              tempFilePath,
            },
          } as unknown as PayloadRequest,
        } as never),
      ).resolves.toEqual({ alt: "From R2 temp file" });
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
