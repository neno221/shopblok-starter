import type { CheckboxField, TextField } from "payload";
import { describe, expect, it } from "vitest";
import { Media, validateMediaAlt } from "./media";

const field = (name: string) => Media.fields.find((each) => "name" in each && each.name === name);

describe("Media decorative flag & alt validation (S16)", () => {
  it("shows decorative only for image uploads and hides alt when decorative is true", () => {
    const decorative = field("decorative") as CheckboxField | undefined;
    const alt = field("alt") as TextField | undefined;
    expect(decorative?.type).toBe("checkbox");
    expect(decorative?.defaultValue).toBe(false);
    expect(decorative?.admin?.condition?.({ mimeType: "image/webp" }, {}, {} as never)).toBe(true);
    expect(decorative?.admin?.condition?.({ mimeType: "video/mp4" }, {}, {} as never)).toBe(false);
    expect(decorative?.admin?.condition?.({ mimeType: "text/vtt" }, {}, {} as never)).toBe(false);

    expect(alt?.required).toBe(false);
    expect(alt?.admin?.condition?.({}, { decorative: false }, {} as never)).toBe(true);
    expect(alt?.admin?.condition?.({}, { decorative: true }, {} as never)).toBe(false);
  });

  it("requires non-empty trimmed alt text unless decorative is checked", () => {
    const req = { t: (key: string) => key, payload: { config: {} } };
    const check = (value: string | null | undefined, decorative?: boolean) =>
      validateMediaAlt(value, { siblingData: { decorative }, req } as never);

    expect(check("Linen shirt on hanger", false)).toBe(true);
    expect(check("Video description", undefined)).toBe(true);
    expect(check("", false)).toMatch(/decorative/);
    expect(check("   ", false)).toMatch(/decorative/);
    expect(check(null, false)).toMatch(/decorative/);
    expect(check("", true)).toBe(true);
    expect(check(null, true)).toBe(true);
  });
});
