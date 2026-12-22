import { MedusaError } from "@medusajs/framework/utils";

/**
 * Whether a write lost to a unique index. Medusa's module services hide Postgres' `23505` behind a
 * `MedusaError` with no `code` (`invalid_data`, "... already exists."), so the code alone misses it.
 */
export function isUniqueViolation(error: unknown): boolean {
  if (typeof error !== "object" || error === null) return false;
  if ((error as { code?: unknown }).code === "23505") return true;
  if (!MedusaError.isMedusaError(error)) return false;
  const { type, message } = error as InstanceType<typeof MedusaError>;
  if (type === MedusaError.Types.DUPLICATE_ERROR) return true;
  return type === MedusaError.Types.INVALID_DATA && /already exists\.$/.test(message);
}
