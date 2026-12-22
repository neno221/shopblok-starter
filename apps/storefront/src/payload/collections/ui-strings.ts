import { messageProblem } from "@shopblok/i18n/icu";
import type {
  CollectionBeforeChangeHook,
  CollectionConfig,
  FieldAccess,
  PayloadRequest,
  Validate,
} from "payload";
import { isAdmin, isStaff } from "../access/roles";
import { keepRefusalReason } from "../hooks/keep-refusal-reason";
import { revalidateOnPublish } from "../hooks/revalidate-on-publish";
import { keepingRequest } from "../keeping-request";

export const UI_STRINGS = "ui-strings";

/** A message's dotted path as the catalogs write it: `molecules.cartLineItem.remove`. */
const KEY = /^[A-Za-z][\w-]*(\.[A-Za-z0-9][\w-]*)+$/;

/** The namespace a key belongs to: its first segment (`molecules`). */
export const namespaceOf = (key: string): string => key.slice(0, key.indexOf("."));

/** Written by the seed alone, which runs with `overrideAccess` (T59's runner, D77). */
const seedOnly: FieldAccess = () => false;

export const validateKey: Validate<string> = (value) =>
  typeof value === "string" && KEY.test(value)
    ? true
    : "A key is the message's dotted path, such as molecules.cartLineItem.remove.";

/** `req.context` key: persisted `source.message` by document id, stashed from `originalDoc` before field validation. */
const ORIGINAL_SOURCE_BY_ID = "shopblokUiStringsSourceById";

const nonEmptyText = (text: string | null | undefined): string | undefined =>
  typeof text === "string" && text !== "" ? text : undefined;

const sourceMessageOf = (doc: unknown): string | undefined =>
  nonEmptyText((doc as { source?: { message?: string | null } } | undefined)?.source?.message);

function rememberSource(req: PayloadRequest | undefined, id: unknown, message: string): void {
  if (id === undefined || id === null || !req?.context) return;
  const byId = (req.context[ORIGINAL_SOURCE_BY_ID] ??= Object.create(null)) as Record<
    string,
    string
  >;
  byId[String(id)] = message;
}

function rememberedSource(req: PayloadRequest | undefined, id: unknown): string | undefined {
  if (id === undefined || id === null || !req?.context) return undefined;
  const byId = req.context[ORIGINAL_SOURCE_BY_ID] as Record<string, string> | undefined;
  return byId && Object.hasOwn(byId, String(id)) ? byId[String(id)] : undefined;
}

/**
 * Stashes `originalDoc.source.message` on `req.context` before Payload runs field validation
 * (M9 T138, LOG-18). Field `validate` receives `ValidateOptions` without `originalDoc`, so this
 * ensures partial `PATCH` updates that omit or blank read-only `source` still check ICU
 * placeholder parity against the persisted English source without an extra DB read.
 */
const stashOriginalSource: CollectionBeforeChangeHook = ({ data, originalDoc, req }) => {
  const message = sourceMessageOf(originalDoc);
  const id = (originalDoc as { id?: unknown } | undefined)?.id;
  if (message !== undefined) rememberSource(req, id, message);
  return data;
};

/**
 * The ICU check on save (D77, M9 T138 / LOG-18): a value must parse and use exactly the arguments
 * of the code's English (`source.message`), each of the same kind, or the save is refused with the
 * reason. When `data.source.message` is omitted or empty on a partial `PATCH`, falls back to
 * `siblingData.source.message`, the `originalDoc` source stashed by `stashOriginalSource`, or a
 * primary-key lookup by `id` (for admin live-form validation outside `beforeChange`). An empty
 * value is allowed: the language then falls back to English (Payload's fallback), then to the
 * code. A document without a source (an admin's own key) is checked for its syntax only.
 */
export const validateValue: Validate<string | null | undefined> = (
  value,
  { data, siblingData, id, req },
) => {
  if (value === undefined || value === null || value === "") return true;
  const known = sourceMessageOf(data) ?? sourceMessageOf(siblingData) ?? rememberedSource(req, id);
  if (known !== undefined) {
    return messageProblem(value, known) ?? true;
  }
  if (id !== undefined && id !== null && typeof req?.payload?.findByID === "function") {
    // Remembered on the request itself: what the callback's copy holds is lost with it.
    return keepingRequest(req, (req) =>
      req.payload.findByID({
        collection: UI_STRINGS,
        id,
        depth: 0,
        select: { source: true },
        overrideAccess: true,
        req,
      }),
    ).then(
      (doc) => {
        const persisted = sourceMessageOf(doc);
        if (persisted !== undefined) rememberSource(req, id, persisted);
        return messageProblem(value, persisted ?? value) ?? true;
      },
      () => messageProblem(value, value) ?? true,
    );
  }
  return messageProblem(value, value) ?? true;
};

/** The namespace follows the key, so a namespace new in the catalog needs no migration (D77). */
const setNamespace: CollectionBeforeChangeHook = ({ data, originalDoc }) => {
  const key = (data["key"] ?? originalDoc?.["key"]) as unknown;
  return typeof key === "string" ? { ...data, namespace: namespaceOf(key) } : data;
};

const revalidate = revalidateOnPublish({ tags: (locale) => [`ui-strings:${locale}`] });

/**
 * The shop's microcopy (D77): one document per message of the code catalogs, edited in each
 * language and read by next-intl's loader (`src/i18n/request.ts`) over the code's text. No drafts:
 * a save is live, and it revalidates `ui-strings:<locale>` in every language, since a language
 * without its own value falls back to English's.
 *
 * - **Access:** read is public (it is the shop's own copy, on every page anyway); update is staff;
 *   create and delete are the seed's and admins' (the seed adds and removes keys as the code does).
 * - **`key`**, **`namespace`** and **`source`** are read-only: the seed writes them, and the
 *   namespace (the key's first segment) is what the list view filters by.
 * - **`seeded`** is the value the seed last wrote in each language, hidden. A later seed changes a
 *   value only while it still equals that, so an editor's text survives `pnpm bootstrap`.
 * - CSV export and import (`@payloadcms/plugin-import-export`, admins only) in `payload.config.ts`.
 */
export const UiStrings: CollectionConfig = {
  slug: UI_STRINGS,
  labels: { singular: "UI string", plural: "UI strings" },
  admin: {
    useAsTitle: "key",
    defaultColumns: ["key", "value", "namespace", "updatedAt"],
    listSearchableFields: ["key", "value"],
    description:
      "The shop's microcopy, one message per document. Placeholders such as {count} must stay as the English text has them; a save that changes one is refused.",
    pagination: { defaultLimit: 50 },
    // D107 (T89): "Not translated in …", the messages English has and one language lacks.
    components: {
      beforeListTable: ["/payload/components/not-translated-filter#NotTranslatedFilter"],
    },
  },
  access: {
    read: () => true,
    create: isAdmin,
    update: isStaff,
    delete: isAdmin,
  },
  hooks: {
    ...revalidate,
    beforeChange: [...revalidate.beforeChange, setNamespace, stashOriginalSource],
    afterError: [keepRefusalReason],
  },
  fields: [
    {
      name: "key",
      type: "text",
      required: true,
      unique: true,
      index: true,
      validate: validateKey,
      admin: { readOnly: true },
      access: { update: () => false },
    },
    {
      name: "namespace",
      type: "text",
      index: true,
      admin: { readOnly: true, position: "sidebar" },
      access: { create: seedOnly, update: seedOnly },
    },
    {
      name: "value",
      type: "textarea",
      localized: true,
      validate: validateValue,
      hooks: {
        // An empty value is no value: stored as `null`, Payload's fallback gives English's.
        beforeChange: [({ value }) => (value === "" ? null : value)],
      },
    },
    {
      name: "source",
      type: "group",
      admin: {
        readOnly: true,
        description: "The code's English text and its arguments, which every language keeps.",
      },
      access: { create: seedOnly, update: seedOnly },
      fields: [
        { name: "message", type: "textarea" },
        { name: "arguments", type: "text" },
      ],
    },
    { name: "note", type: "textarea", admin: { description: "For translators." } },
    {
      name: "seeded",
      type: "textarea",
      localized: true,
      admin: { hidden: true },
      access: { read: seedOnly, create: seedOnly, update: seedOnly },
      custom: { "plugin-import-export": { disabled: true } },
    },
  ],
};
