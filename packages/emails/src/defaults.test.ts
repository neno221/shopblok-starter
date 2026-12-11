import { describe, expect, it } from "vitest";
import { BUILT_IN_EMAIL_COPY, DEFAULT_EMAIL_TEMPLATES, DEFAULT_EMAIL_VARIABLES } from "./defaults";
import { EMAIL_TYPES, EMAIL_VARIABLES } from "./types";

describe("@shopblok/emails/defaults (ARCH-02)", () => {
  it("covers every EmailType in all four seeded languages and matches EMAIL_VARIABLES", () => {
    expect(Object.keys(DEFAULT_EMAIL_TEMPLATES)).toEqual([...EMAIL_TYPES]);
    expect(Object.keys(BUILT_IN_EMAIL_COPY)).toEqual([...EMAIL_TYPES]);
    expect(DEFAULT_EMAIL_VARIABLES).toEqual(EMAIL_VARIABLES);

    for (const type of EMAIL_TYPES) {
      expect(BUILT_IN_EMAIL_COPY[type]).toEqual(DEFAULT_EMAIL_TEMPLATES[type]?.["en"]);
      for (const language of ["en", "el", "de", "fr"] as const) {
        const copy = DEFAULT_EMAIL_TEMPLATES[type]?.[language];
        expect(copy, `${type} ${language}`).toBeDefined();
        expect(copy!.subject.trim().length).toBeGreaterThan(0);
        expect(copy!.heading.trim().length).toBeGreaterThan(0);
        expect(copy!.body.length).toBeGreaterThan(0);
        expect(copy!.cta.trim().length).toBeGreaterThan(0);
      }
    }
  });
});
