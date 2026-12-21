import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  DEFAULT_LOCALE,
  directionOf,
  EU_LANGUAGES,
  EXTRA_LANGUAGES,
  LANGUAGES,
  MEDUSA_LOCALES,
} from "./languages";

describe("languages.json", () => {
  // The markets plugin (CommonJS, built by `medusa plugin:build`) cannot load this package's raw
  // TypeScript, so it reads the same list as JSON (M4b, T73). The two must not drift.
  it("is LANGUAGES, in the same order", () => {
    const json = JSON.parse(readFileSync(new URL("./languages.json", import.meta.url), "utf8"));
    expect(json).toEqual([...LANGUAGES]);
  });

  it("holds 43 languages, English first, with no duplicate", () => {
    expect(LANGUAGES).toHaveLength(43);
    expect(new Set(LANGUAGES).size).toBe(LANGUAGES.length);
    expect(DEFAULT_LOCALE).toBe("en");
    expect(LANGUAGES[0]).toBe(DEFAULT_LOCALE);
  });

  it("covers the EU's 24, the language of every Medusa locale and the seven extra", () => {
    expect(EU_LANGUAGES).toHaveLength(24);
    for (const code of [...EU_LANGUAGES, ...EXTRA_LANGUAGES]) expect(LANGUAGES).toContain(code);
    for (const locale of MEDUSA_LOCALES) expect(LANGUAGES).toContain(locale.slice(0, 2));
  });
});

describe("directionOf", () => {
  it("is rtl for the right-to-left languages, whatever the region or case", () => {
    for (const code of ["ar", "fa", "he", "ur", "ar-EG", "FA_IR"])
      expect(directionOf(code), code).toBe("rtl");
    for (const code of ["en", "el", "de-CH", ""]) expect(directionOf(code), code).toBe("ltr");
    expect(LANGUAGES.filter((code) => directionOf(code) === "rtl").sort()).toEqual([
      "ar",
      "fa",
      "he",
    ]);
  });
});
