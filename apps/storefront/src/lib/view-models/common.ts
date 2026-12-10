import type { CurrencyCode, Image, Money } from "@shopblok/registry/contracts";
import type { Money as MoneyDto } from "../medusa/products";

// What the mappers share (D41): the data layer's DTOs become the registry's view models here, and
// nowhere else. Every mapper is pure: the market's URLs come in as functions, so a test feeds any.

/** Medusa's lowercase currency as the contracts have it (ISO 4217, upper case). */
export function toCurrencyCode(code: string): CurrencyCode {
  return code.toUpperCase();
}

/** An amount in major units, as Medusa gives it (never ÷100). */
export function toMoney(money: MoneyDto): Money {
  return { amount: money.amount, currencyCode: toCurrencyCode(money.currencyCode) };
}

/**
 * The size a Medusa image is drawn at. Medusa stores no width or height, and the contracts need
 * both for the space a picture reserves (CLS): the catalog's pictures are 3:4 portraits, the
 * fixtures' product ratio (`imageRatios["3:4"]`). An image of another shape is fitted into it by the
 * component's `object-fit`.
 */
export const PRODUCT_IMAGE_SIZE = { width: 1200, height: 1600 } as const;

/** A neutral 3:4 picture (`#e7e5e4`) for a product with none, as a 1×1 PNG data URI (M9 T133, SEC-18). */
export const PLACEHOLDER_IMAGE: Image = {
  src: "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADElEQVR4nGN4/vQJAAVnArFjlSldAAAAAElFTkSuQmCC",
  alt: "",
  ...PRODUCT_IMAGE_SIZE,
};

/** A product picture: a URL Medusa answered with, or the placeholder for a URL that is not one. */
export function toProductImage(url: string, alt: string): Image {
  return (
    // eslint-disable-next-line no-control-regex
    /^(?:https?:\/\/[^\s\\\u0000-\u001f\u007f]+|\/(?![/\\])[^\s\\\u0000-\u001f\u007f]*)$/.test(
      url,
    ) &&
      (!url.startsWith("/") || !/%(?:2f|5c)/i.test(url))
      ? { src: url, alt, ...PRODUCT_IMAGE_SIZE }
      : PLACEHOLDER_IMAGE
  );
}

/** The URLs a mapper needs, built by the caller for its market (`buildPublicUrl`). */
export type Hrefs = {
  product: (handle: string) => string;
  category: (handle: string) => string;
  collection?: (handle: string) => string;
};
