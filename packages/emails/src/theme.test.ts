import { describe, expect, it } from "vitest";
import { directionOf } from "./direction";
import { THEME_TOKENS, theme } from "./theme";

// Cross-package alignment with `@shopblok/ui/tokens` is verified in `apps/storefront` so
// `@shopblok/emails` carries zero dependency on `@shopblok/ui` or `next` (M9 T139 ARCH-08).
describe("the e-mails' theme", () => {
  it.each(Object.entries(THEME_TOKENS))("%s (%s) is a literal hex colour", (key) => {
    expect(theme[key as keyof typeof THEME_TOKENS]).toMatch(/^#[0-9a-f]{6}$/i);
  });
});

describe("directionOf", () => {
  it.each([
    ["fa", "rtl"],
    ["ar-EG", "rtl"],
    ["he", "rtl"],
    ["el", "ltr"],
    ["en", "ltr"],
    ["", "ltr"],
  ])("%s is %s", (language, dir) => {
    expect(directionOf(language)).toBe(dir);
  });
});
