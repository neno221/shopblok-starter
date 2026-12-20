import {
  RichText,
  type JSXConverters,
  type JSXConvertersFunction,
} from "@payloadcms/richtext-lexical/react";
import { catalogs, isLocale } from "@shopblok/i18n";
import { NewTabNote } from "@shopblok/ui/atoms/link";
import type { ReactNode } from "react";
import { resolveLink, type LinkValue } from "../../lib/cms/link";
import type { LexicalState, ResolveContext } from "../../lib/cms/resolve/sections";

type LinkFields = {
  linkType?: "custom" | "internal";
  url?: string | null;
  doc?: { relationTo: string; value: unknown } | null;
  newTab?: boolean | null;
};

type HeadingTag = "h2" | "h3" | "h4" | "h5" | "h6";

/** A Lexical link's fields as a `link` field's value, so both resolve by one rule (SPEC §7.5). */
function linkValue(fields: LinkFields): LinkValue {
  return fields.linkType === "internal"
    ? { type: "reference", reference: fields.doc ?? null, newTab: fields.newTab ?? false }
    : { type: "custom", url: fields.url ?? null, newTab: fields.newTab ?? false };
}

/** Clamps Lexical heading tags so rich text never emits a duplicate `<h1>` (or above `minLevel`). */
function headingTag(tag: unknown, minLevel: 2 | 3): HeadingTag {
  const match = typeof tag === "string" ? /^h([1-6])$/.exec(tag) : null;
  const level = match ? Number(match[1]) : minLevel;
  const clamped = Math.max(minLevel, Math.min(6, level));
  return `h${clamped}` as HeadingTag;
}

/**
 * Lexical's converters with the link rule of the `link` field: an internal link goes to the
 * document's URL in the current market, a custom one through the same check (a path in the market,
 * https, mailto, tel), and a link that cannot be resolved (a deleted product, `javascript:`) is
 * drawn as its text. A new tab gets `rel="noopener noreferrer"` and a visually-hidden note for
 * screen readers. Headings are clamped to at least `minHeadingLevel` (default `h2`).
 */
function converters(
  context: ResolveContext,
  newTabLabel: string,
  minHeadingLevel: 2 | 3,
): JSXConvertersFunction {
  const anchor = (fields: LinkFields, children: ReactNode) => {
    const resolved = resolveLink(linkValue(fields), context);
    if (resolved === null) return <>{children}</>;
    return (
      <a href={resolved.href} {...(resolved.newTab ? { target: "_blank", rel: resolved.rel } : {})}>
        {children}
        <NewTabNote target={resolved.newTab ? "_blank" : undefined} label={newTabLabel} />
      </a>
    );
  };
  return ({ defaultConverters }) =>
    ({
      ...defaultConverters,
      heading: ({ node, nodesToJSX }) => {
        const Tag = headingTag(node.tag, minHeadingLevel);
        return <Tag>{nodesToJSX({ nodes: node.children })}</Tag>;
      },
      link: ({ node, nodesToJSX }) =>
        anchor(node.fields as LinkFields, nodesToJSX({ nodes: node.children })),
      // A URL typed into the text: a custom link, through the same check as any other.
      autolink: ({ node, nodesToJSX }) =>
        anchor(
          { ...(node.fields as LinkFields), linkType: "custom" },
          nodesToJSX({ nodes: node.children }),
        ),
    }) as JSXConverters;
}

/**
 * A block's rich text (T63) as plain elements, for a section's `Prose`: Payload's `RichText`
 * without its container, with the market's link rule, new-tab screen-reader notice, and defensive
 * heading clamping. A server component.
 */
export function CmsRichText({
  data,
  context,
  newTabLabel,
  minHeadingLevel = 2,
}: {
  data: LexicalState;
  context: ResolveContext;
  newTabLabel?: string;
  minHeadingLevel?: 2 | 3;
}) {
  const resolvedNewTabLabel =
    newTabLabel ??
    context.newTabLabel ??
    (isLocale(context.market.language)
      ? catalogs[context.market.language].atoms.link.newTab
      : catalogs.en.atoms.link.newTab);
  return (
    <RichText
      data={data as never}
      converters={converters(context, resolvedNewTabLabel, minHeadingLevel)}
      disableContainer
    />
  );
}
