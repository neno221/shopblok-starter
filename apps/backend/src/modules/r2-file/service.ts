import type {
  FileTypes,
  IFileProvider,
  Logger,
  ProviderDeleteFileDTO,
  ProviderFileResultDTO,
  ProviderGetFileDTO,
  ProviderGetPresignedUploadUrlDTO,
  ProviderUploadFileDTO,
  ProviderUploadStreamDTO,
} from "@medusajs/framework/types";
import { AbstractFileProviderService, MedusaError } from "@medusajs/framework/utils";
import S3FileProvider from "@medusajs/medusa/file-s3";
import { posix } from "node:path";
import type { Readable } from "node:stream";

/** The provider's options (`modules.ts`, from the `S3_*` keys; M6 D127). */
export type R2FileOptions = {
  endpoint: string;
  /** `auto` for R2 (`S3_REGION` blank). */
  region: string;
  access_key_id: string;
  secret_access_key: string;
  /** Public files (product pictures), served from `file_url`. */
  bucket: string;
  /** Private files (CSV imports and exports): a bucket with no public access, read only through presigned URLs. */
  private_bucket: string;
  /** `S3_PUBLIC_URL`: the public bucket's domain (a custom domain, or `r2.dev` for a dev bucket). */
  file_url: string;
  /** How long a presigned download link lives, in seconds (file-s3's default: an hour). */
  download_file_duration?: number;
  /** Maximum buffered download size for `getAsBuffer` (default 25 MiB). */
  max_buffer_bytes?: number;
};

/** Where a public file's key starts, in `bucket`. */
export const PUBLIC_PREFIX = "medusa/";

/**
 * Where a private file's key starts, in `private_bucket`. Medusa names a file by its key alone when
 * it reads or deletes it (`retrieveFile(id)`, `deleteFiles(id)`: the module passes `{ fileKey }` and
 * nothing else), so the key itself says which bucket holds it. A public key always starts with
 * `PUBLIC_PREFIX`, so a public file named `private/x.png` is `medusa/private/x-<ulid>.png`, never
 * routed to the private bucket.
 */
export const PRIVATE_PREFIX = "private/";

const DEFAULT_MAX_BUFFER_BYTES = 25 * 1024 * 1024;

const CONTROL_CHARS = /[\u0000-\u001f\u007f]/;
const ENCODED_UNSAFE_SEGMENT = /%(?:2e|2f|5c|7f|[01][0-9a-f])/i;

const PUBLIC_RASTER_MIME_EXTENSIONS = new Map<string, readonly string[]>([
  ["image/jpeg", [".jpg", ".jpeg"]],
  ["image/png", [".png"]],
  ["image/webp", [".webp"]],
  ["image/avif", [".avif"]],
  ["image/gif", [".gif"]],
]);

const PUBLIC_RASTER_EXTENSIONS = new Set([...PUBLIC_RASTER_MIME_EXTENSIONS.values()].flat());

function validateRelativeObjectPath(raw: string, label: string): string {
  if (
    typeof raw !== "string" ||
    raw === "" ||
    raw.startsWith("/") ||
    raw.includes("\\") ||
    CONTROL_CHARS.test(raw) ||
    ENCODED_UNSAFE_SEGMENT.test(raw)
  ) {
    throw new MedusaError(MedusaError.Types.INVALID_DATA, `r2: invalid ${label}.`);
  }
  const segments = raw.split("/");
  if (segments.some((segment) => segment === "" || segment === "." || segment === "..")) {
    throw new MedusaError(MedusaError.Types.INVALID_DATA, `r2: invalid ${label}.`);
  }
  const canonical = posix.normalize(raw);
  if (
    canonical !== raw ||
    canonical.startsWith("/") ||
    canonical === "." ||
    canonical === ".." ||
    canonical.startsWith("../")
  ) {
    throw new MedusaError(MedusaError.Types.INVALID_DATA, `r2: invalid ${label}.`);
  }
  return canonical;
}

function assertPublicRasterFile(
  filename: string,
  mimeType: string | undefined,
  requireMime: boolean,
): void {
  const ext = posix.extname(filename).toLowerCase();
  if (!PUBLIC_RASTER_EXTENSIONS.has(ext)) {
    throw new MedusaError(
      MedusaError.Types.INVALID_DATA,
      `r2: public uploads only allow raster image extensions (${[...PUBLIC_RASTER_EXTENSIONS].join(", ")}).`,
    );
  }
  const normalizedMime = mimeType?.trim().toLowerCase().split(";")[0]?.trim();
  if (normalizedMime === undefined || normalizedMime === "") {
    if (requireMime) {
      throw new MedusaError(
        MedusaError.Types.INVALID_DATA,
        "r2: public uploads require a raster image MIME type.",
      );
    }
    return;
  }
  const allowedExts = PUBLIC_RASTER_MIME_EXTENSIONS.get(normalizedMime);
  if (allowedExts === undefined) {
    throw new MedusaError(
      MedusaError.Types.INVALID_DATA,
      `r2: public uploads do not allow MIME type "${normalizedMime}".`,
    );
  }
  if (!allowedExts.includes(ext)) {
    throw new MedusaError(
      MedusaError.Types.INVALID_DATA,
      `r2: extension "${ext}" does not match MIME type "${normalizedMime}".`,
    );
  }
}

/** The private bucket holds the key (`PRIVATE_PREFIX`); every other safe key is in the public one. */
export const isPrivateKey = (key: string): boolean => {
  try {
    return validateRelativeObjectPath(key, "fileKey").startsWith(PRIVATE_PREFIX);
  } catch {
    return false;
  }
};

/**
 * Medusa's own S3 provider (`@medusajs/file-s3`, 2.22.6), whose class is not exported on its own:
 * the module provider's only service. Its options are file-s3's (`file_url`, `bucket`, `prefix`,
 * `acl`, `additional_client_config`…).
 */
type S3FileServiceClass = new (
  deps: { logger: Logger },
  options: Record<string, unknown>,
) => IFileProvider;

const S3FileService = (S3FileProvider as { services: unknown[] }).services[0] as S3FileServiceClass;

type InjectedDependencies = { logger: Logger };

/**
 * Medusa's files on Cloudflare R2 over its S3 API (M6 D127, SPEC §10.7), in two buckets: Medusa's
 * File Module takes exactly one provider, and `file-s3` one bucket (its code says a private bucket
 * is still to come), so this provider holds two of `file-s3`'s services and sends each call to one.
 *
 * - **Public** (`access: "public"`: Medusa Admin's uploads, the product pictures): `S3_BUCKET`, keys
 *   under `medusa/`, linked from `S3_PUBLIC_URL`.
 * - **Private** (everything else, and Medusa's default when `access` is not given: the CSV imports'
 *   presigned uploads, the product, order, customer and inventory exports): `S3_PRIVATE_BUCKET`,
 *   which has no public access, keys under `private/`; Medusa reads them only through presigned
 *   URLs (an export's notification links one).
 *
 * `acl: false` on both: R2 sets access per bucket, and its PutObject takes no `x-amz-acl` header
 * (file-s3 would otherwise send `public-read` or `private`). Path-style requests (`forcePathStyle`),
 * as Payload's R2 guide sets them, so a presigned URL names its bucket in its path.
 */
export class R2FileProviderService extends AbstractFileProviderService {
  static identifier = "r2";

  protected readonly logger_: Logger;
  protected readonly public_: IFileProvider;
  protected readonly private_: IFileProvider;
  protected readonly maxBufferBytes_: number;

  static validateOptions(options: Record<string, unknown>): void {
    const missing = [
      "endpoint",
      "access_key_id",
      "secret_access_key",
      "bucket",
      "private_bucket",
      "file_url",
    ].filter((key) => typeof options[key] !== "string" || (options[key] as string).trim() === "");
    if (missing.length > 0) {
      throw new MedusaError(
        MedusaError.Types.INVALID_DATA,
        `The R2 file provider needs ${missing.join(", ")} (the S3_* keys, M6 D127)`,
      );
    }
    if (options.bucket === options.private_bucket) {
      throw new MedusaError(
        MedusaError.Types.INVALID_DATA,
        "S3_PRIVATE_BUCKET must be another bucket than S3_BUCKET: R2 makes a whole bucket public, so private files in the public one could be read by anyone who learns a key (M6 D127)",
      );
    }
  }

  constructor({ logger }: InjectedDependencies, options: R2FileOptions) {
    super();
    R2FileProviderService.validateOptions(options);
    this.logger_ = logger;
    this.maxBufferBytes_ = options.max_buffer_bytes ?? DEFAULT_MAX_BUFFER_BYTES;
    const shared = {
      endpoint: options.endpoint,
      region: options.region || "auto",
      access_key_id: options.access_key_id,
      secret_access_key: options.secret_access_key,
      acl: false,
      additional_client_config: { forcePathStyle: true },
      ...(options.download_file_duration === undefined
        ? {}
        : { download_file_duration: options.download_file_duration }),
    };
    this.public_ = new S3FileService(
      { logger },
      {
        ...shared,
        bucket: options.bucket,
        prefix: PUBLIC_PREFIX,
        file_url: options.file_url.replace(/\/+$/, ""),
      },
    );
    // A private file has no public URL. file-s3 still returns `<file_url>/<key>` as its `url`, so
    // this one is the S3 API's own address of the object, which answers nobody without a signature.
    this.private_ = new S3FileService(
      { logger },
      {
        ...shared,
        bucket: options.private_bucket,
        prefix: PRIVATE_PREFIX,
        file_url: `${options.endpoint.replace(/\/+$/, "")}/${options.private_bucket}`,
        // An export is read once, from the admin's notification: not cached anywhere.
        cache_control: "private, no-store",
      },
    );
  }

  /** The store a new file goes to: public only when Medusa says so. */
  protected storeFor(access: FileTypes.FileAccessPermission | undefined): IFileProvider {
    return access === "public" ? this.public_ : this.private_;
  }

  /** The store that holds a file, from its validated key. */
  protected storeOf(key: string): IFileProvider {
    const safeKey = validateRelativeObjectPath(key, "fileKey");
    return safeKey.startsWith(PRIVATE_PREFIX) ? this.private_ : this.public_;
  }

  async upload(file: ProviderUploadFileDTO): Promise<ProviderFileResultDTO> {
    const filename = validateRelativeObjectPath(file.filename, "filename");
    if (file.access === "public") assertPublicRasterFile(filename, file.mimeType, true);
    return this.storeFor(file.access).upload({ ...file, filename });
  }

  async getUploadStream(fileData: ProviderUploadStreamDTO) {
    const filename = validateRelativeObjectPath(fileData.filename, "filename");
    if (fileData.access === "public") assertPublicRasterFile(filename, fileData.mimeType, true);
    return this.storeFor(fileData.access).getUploadStream({ ...fileData, filename });
  }

  async getPresignedUploadUrl(
    fileData: ProviderGetPresignedUploadUrlDTO,
  ): Promise<ProviderFileResultDTO> {
    const filename = validateRelativeObjectPath(fileData.filename, "filename");
    if (fileData.access === "public") {
      assertPublicRasterFile(
        filename,
        (fileData as ProviderGetPresignedUploadUrlDTO & { mimeType?: string }).mimeType,
        false,
      );
    }
    return this.storeFor(fileData.access).getPresignedUploadUrl!({ ...fileData, filename });
  }

  async delete(files: ProviderDeleteFileDTO | ProviderDeleteFileDTO[]): Promise<void> {
    const list = (Array.isArray(files) ? files : [files]).map((file) => ({
      ...file,
      fileKey: validateRelativeObjectPath(file.fileKey, "fileKey"),
    }));
    const priv = list.filter((file) => file.fileKey.startsWith(PRIVATE_PREFIX));
    const pub = list.filter((file) => !file.fileKey.startsWith(PRIVATE_PREFIX));
    await Promise.all([
      priv.length > 0 ? this.private_.delete(priv) : undefined,
      pub.length > 0 ? this.public_.delete(pub) : undefined,
    ]);
  }

  async getPresignedDownloadUrl(fileData: ProviderGetFileDTO): Promise<string> {
    const fileKey = validateRelativeObjectPath(fileData.fileKey, "fileKey");
    return this.storeOf(fileKey).getPresignedDownloadUrl({ ...fileData, fileKey });
  }

  async getDownloadStream(fileData: ProviderGetFileDTO): Promise<Readable> {
    const fileKey = validateRelativeObjectPath(fileData.fileKey, "fileKey");
    return this.storeOf(fileKey).getDownloadStream({ ...fileData, fileKey });
  }

  async getAsBuffer(fileData: ProviderGetFileDTO): Promise<Buffer> {
    const fileKey = validateRelativeObjectPath(fileData.fileKey, "fileKey");
    const stream = await this.storeOf(fileKey).getDownloadStream({ ...fileData, fileKey });
    const limit = this.maxBufferBytes_;
    const chunks: Buffer[] = [];
    let total = 0;
    try {
      for await (const chunk of stream) {
        const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
        total += buf.byteLength;
        if (total > limit) {
          stream.destroy();
          throw new MedusaError(
            MedusaError.Types.INVALID_DATA,
            `r2: "${fileKey}" exceeds maximum buffer size of ${limit} bytes.`,
          );
        }
        chunks.push(buf);
      }
      return Buffer.concat(chunks, total);
    } finally {
      if (!stream.destroyed) stream.destroy();
    }
  }
}
