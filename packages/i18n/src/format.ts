import { IntlMessageFormat } from "intl-messageformat";

// The formatters: money, dates, numbers, country names and ICU messages. `locale` is always a BCP
// 47 tag such as `el-CY` or `de-CH` (the market's `<html lang>`), so a number or a plural follows the
// market, not only the language. Building an Intl formatter costs far more than one `format()`
// call, and a listing page formats dozens of prices and labels, so each kind keeps the ones it built.
// A client component imports them from `@shopblok/i18n/format` (T35): the package's index also
// carries the four catalogs, which the browser has no use for.

const MAX_INTL_CACHE = 256;

function cachedIntl<T>(
  cache: Map<string, T>,
  key: string,
  locale: string,
  make: (tag: string) => T,
): T {
  const existing = cache.get(key);
  if (existing !== undefined) {
    cache.delete(key);
    cache.set(key, existing);
    return existing;
  }
  let created: T;
  try {
    created = make(locale);
  } catch (error) {
    if (!(error instanceof RangeError)) throw error;
    created = make("en");
  }
  if (cache.size >= MAX_INTL_CACHE) {
    const oldest = cache.keys().next().value;
    if (oldest !== undefined) cache.delete(oldest);
  }
  cache.set(key, created);
  return created;
}

const currencyFormats = new Map<string, Intl.NumberFormat>();

/**
 * Formats an amount in major units: Medusa v2 returns 12.5 for €12.50, so the amount is never
 * divided or multiplied by 100. `currency` is an ISO 4217 code in either case (Medusa's are
 * lowercase).
 */
export function formatMoney(amount: number, currency: string, locale: string): string {
  const code = currency.toUpperCase();
  try {
    return cachedIntl(
      currencyFormats,
      `${locale}|${code}`,
      locale,
      (tag) => new Intl.NumberFormat(tag, { style: "currency", currency }),
    ).format(amount);
  } catch (error) {
    if (error instanceof RangeError) return `${code} ${formatNumber(amount, locale)}`;
    throw error;
  }
}

export function formatDate(
  date: Date | string | number,
  locale: string,
  options: Intl.DateTimeFormatOptions = { dateStyle: "medium" },
): string {
  const value = new Date(date);
  try {
    return new Intl.DateTimeFormat(locale, options).format(value);
  } catch (error) {
    if (error instanceof RangeError) return new Intl.DateTimeFormat("en", options).format(value);
    throw error;
  }
}

const numberFormats = new Map<string, Intl.NumberFormat>();

/** Formats a number in the locale (`4,5` in German); `options` as `Intl.NumberFormat` takes them. */
export function formatNumber(
  value: number,
  locale: string,
  options: Intl.NumberFormatOptions = {},
): string {
  return cachedIntl(
    numberFormats,
    `${locale}|${JSON.stringify(options)}`,
    locale,
    (tag) => new Intl.NumberFormat(tag, options),
  ).format(value);
}

/**
 * Formats a range in the locale (`88–92`, `34,6–36,2` in German), as `Intl.NumberFormat`'s
 * `formatRange` writes it: the dash and its spacing are the locale's, so no message carries them
 * (T38: the size guide's measurements). `options` as `Intl.NumberFormat` takes them.
 */
export function formatNumberRange(
  from: number,
  to: number,
  locale: string,
  options: Intl.NumberFormatOptions = {},
): string {
  return cachedIntl(
    numberFormats,
    `${locale}|${JSON.stringify(options)}`,
    locale,
    (tag) => new Intl.NumberFormat(tag, options),
  ).formatRange(from, to);
}

const listFormats = new Map<string, Intl.ListFormat>();

/**
 * Joins names into a list in the locale ("Colour and Size", "Χρώμα και Μέγεθος"), with
 * `Intl.ListFormat`: "and" for `conjunction`, "or" for `disjunction`, and commas alone for `unit`
 * ("Black, M": the values of one variant). T38: what is left to choose, and what is chosen.
 */
export function formatList(
  items: readonly string[],
  locale: string,
  type: "conjunction" | "disjunction" | "unit" = "conjunction",
): string {
  return cachedIntl(
    listFormats,
    `${locale}|${type}`,
    locale,
    (tag) => new Intl.ListFormat(tag, { style: "long", type }),
  ).format(items);
}

const regionNames = new Map<string, Intl.DisplayNames>();

function displayName(names: Intl.DisplayNames, code: string): string {
  try {
    return names.of(code) ?? code;
  } catch (error) {
    if (error instanceof RangeError) return code;
    throw error;
  }
}

/** A country's name in the locale (`Κύπρος` for `cy` in Greek), from `Intl`, never a literal. */
export function countryName(code: string, locale: string): string {
  return displayName(
    cachedIntl(
      regionNames,
      locale,
      locale,
      (tag) => new Intl.DisplayNames(tag, { type: "region" }),
    ),
    code.toUpperCase(),
  );
}

const languageNames = new Map<string, Intl.DisplayNames>();

/**
 * A language's name in `inLocale` (`Ελληνικά` for `el` in `el`, `Deutsch` for `de` in `de-CH`), from
 * `Intl`, never a literal. The market switcher names each language in its own language, so a shopper
 * who cannot read the page's language can still find theirs. `Intl` writes some languages in
 * lower case (`français`); the caller capitalises for a menu if it wants to. A code `Intl` does not
 * know comes back as it was given.
 */
export function languageName(language: string, inLocale: string): string {
  return displayName(
    cachedIntl(
      languageNames,
      inLocale,
      inLocale,
      (tag) => new Intl.DisplayNames(tag, { type: "language" }),
    ),
    language,
  );
}

/** What a message's placeholders take. */
export type MessageValues = Record<string, string | number | Date>;

// Bounded LRU cache (256 entries) keyed by locale and message.
const messageFormats = new Map<string, IntlMessageFormat>();

/**
 * Formats an ICU message (D43): `formatMessage(copy.stock.low, { count: 3 }, "el-CY")` gives
 * "Απομένουν μόνο 3". A plural picks the locale's CLDR category, and `#` is the count in the
 * locale's number format. A placeholder with no value throws, so a missing argument is found by
 * the first test that renders it rather than shown to a shopper as `{count}`.
 */
export function formatMessage(message: string, values: MessageValues, locale: string): string {
  // Only plain values go in, so the result is a string (rich elements would give an array).
  return String(
    cachedIntl(
      messageFormats,
      `${locale}\u0000${message}`,
      locale,
      (tag) => new IntlMessageFormat(message, tag),
    ).format(values),
  );
}
