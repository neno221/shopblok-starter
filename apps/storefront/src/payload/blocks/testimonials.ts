import { hideDeletedExceptHeld } from "../fields/link";
import { headingField, imageField, sectionBlock } from "./section-block";

const whenManual = (_: unknown, sibling: { source?: unknown } | undefined) =>
  (sibling?.source ?? "manual") === "manual";
const whenReviews = (_: unknown, sibling: { source?: unknown } | undefined) =>
  sibling?.source === "reviews";

// bug audit 2026-12-19, L7: a custom `validate` replaces Payload's own, `required` with it, so a
// required field says so here to refuse an empty value.
const wholeInRange =
  (min: number, max: number, { required = false } = {}) =>
  (value: number | null | undefined) =>
    (value == null ? !required : Number.isInteger(value) && value >= min && value <= max)
      ? true
      : `A whole number from ${min} to ${max}.`;

const DEFAULT_MIN_RATING = 4;
const DEFAULT_LIMIT = 6;

/** `testimonials` (SPEC §7.4, M8 D163): manual quotes or featured approved reviews from Medusa. */
export const TestimonialsBlock = sectionBlock({
  slug: "testimonials",
  interfaceName: "TestimonialsBlock",
  plural: "Testimonials",
  fields: [
    headingField,
    {
      name: "source",
      type: "select",
      required: true,
      defaultValue: "manual",
      options: [
        { value: "manual", label: "Written quotes" },
        { value: "reviews", label: "Featured reviews" },
      ],
      enumName: ({ tableName = "testimonials" }: { tableName?: string }) => `enum_${tableName}_src`,
    },
    {
      name: "quotes",
      type: "array",
      required: true,
      minRows: 1,
      maxRows: 12,
      admin: { condition: whenManual },
      fields: [
        { name: "quote", type: "textarea", localized: true, required: true },
        // A person's name is the same in every language.
        { name: "author", type: "text", required: true },
        {
          name: "role",
          type: "text",
          localized: true,
          admin: { description: "Where they are from, or what they bought." },
        },
        {
          name: "rating",
          type: "number",
          min: 1,
          max: 5,
          admin: { step: 1, description: "Stars, from 1 to 5; none leaves them out." },
          validate: wholeInRange(1, 5),
        },
        imageField("avatar", { description: "Drawn small beside the name." }),
      ],
    },
    {
      name: "product",
      type: "relationship",
      relationTo: "products",
      filterOptions: hideDeletedExceptHeld("product"),
      admin: {
        condition: whenReviews,
        description: "Optional: only featured reviews of this product.",
      },
    },
    {
      name: "category",
      type: "relationship",
      relationTo: "categories",
      filterOptions: hideDeletedExceptHeld("category"),
      admin: {
        condition: whenReviews,
        description: "Optional: only featured reviews in this category.",
      },
    },
    {
      name: "collection",
      type: "relationship",
      relationTo: "collections",
      filterOptions: hideDeletedExceptHeld("collection"),
      admin: {
        condition: whenReviews,
        description: "Optional: only featured reviews in this collection.",
      },
    },
    {
      name: "minRating",
      type: "number",
      required: true,
      min: 1,
      max: 5,
      defaultValue: DEFAULT_MIN_RATING,
      // PR 197 review, item 2: blocks stored with an empty number before the check would otherwise
      // make the Medusa sync and every publish fail.
      hooks: { beforeValidate: [({ value }) => value ?? DEFAULT_MIN_RATING] },
      validate: wholeInRange(1, 5, { required: true }),
      admin: {
        step: 1,
        condition: whenReviews,
        description: "Lowest star rating to show (1 to 5).",
      },
    },
    {
      name: "limit",
      type: "number",
      required: true,
      min: 1,
      max: 12,
      defaultValue: DEFAULT_LIMIT,
      // PR 197 review, item 2: blocks stored with an empty number before the check would otherwise
      // make the Medusa sync and every publish fail.
      hooks: { beforeValidate: [({ value }) => value ?? DEFAULT_LIMIT] },
      validate: wholeInRange(1, 12, { required: true }),
      admin: {
        step: 1,
        condition: whenReviews,
        description: "Maximum number of featured reviews to show (1 to 12).",
      },
    },
  ],
});
