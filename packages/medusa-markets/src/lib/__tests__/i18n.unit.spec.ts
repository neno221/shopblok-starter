import de from "../../admin/i18n/json/de.json";
import el from "../../admin/i18n/json/el.json";
import en from "../../admin/i18n/json/en.json";
import fr from "../../admin/i18n/json/fr.json";

function leafEntries(obj: Record<string, unknown>, prefix = ""): [string, string][] {
  const entries: [string, string][] = [];
  for (const [key, value] of Object.entries(obj)) {
    const path = prefix ? `${prefix}.${key}` : key;
    if (typeof value === "string") {
      entries.push([path, value]);
    } else if (value !== null && typeof value === "object") {
      entries.push(...leafEntries(value as Record<string, unknown>, path));
    }
  }
  return entries.sort(([a], [b]) => a.localeCompare(b));
}

function placeholders(text: string): string[] {
  return [...text.matchAll(/\{\{(\w+)\}\}/g)].map((match) => match[1]!).sort();
}

describe("medusa-markets admin i18n bundles", () => {
  const baseEntries = leafEntries(en);
  const baseKeys = baseEntries.map(([key]) => key);
  const baseMap = new Map(baseEntries);

  it.each([
    ["el", el],
    ["de", de],
    ["fr", fr],
  ] as const)("%s has identical keys and placeholders to en", (_locale, bundle) => {
    const entries = leafEntries(bundle);
    expect(entries.map(([key]) => key)).toEqual(baseKeys);
    for (const [key, value] of entries) {
      expect(value.trim()).not.toBe("");
      expect(placeholders(value)).toEqual(placeholders(baseMap.get(key)!));
    }
  });
});
