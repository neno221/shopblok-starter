import { expect, type FrameLocator, type Locator, type Page } from "@playwright/test";
import { TEST_CARDS } from "./purchase";

/** Link's sign-up modal, which opens over the page when its button is pressed. */
export const linkModal = (page: Page): FrameLocator =>
  page.frameLocator('iframe[src*="universal-link-modal-inner"]');

/**
 * Types `digits` into one of Link's card fields until it holds them (spaces and the slash aside):
 * the fields format as they go and move focus on, and a key typed meanwhile can be lost.
 */
export async function typeInto(field: Locator, digits: string): Promise<void> {
  await expect(field).toBeVisible({ timeout: 30_000 });
  for (let attempt = 0; attempt < 3; attempt += 1) {
    await field.fill("");
    await field.pressSequentially(digits, { delay: 40 });
    if ((await field.inputValue()).replace(/\D/g, "") === digits) return;
  }
  expect((await field.inputValue()).replace(/\D/g, "")).toBe(digits);
}

/** The modal's last button ("Continue", or "Pay" on its summary), once it can be pressed. */
export async function next(modal: FrameLocator): Promise<void> {
  const button = modal.getByRole("button", { name: /./ }).last();
  await expect(button).toBeEnabled({ timeout: 30_000 });
  await button.click();
}

/**
 * Opens Link's sheet from the rail and signs a new e-mail up (a test phone, the sandbox passcode),
 * up to Link's shipping address form: answers the modal.
 */
export async function openLink(page: Page, email: string): Promise<FrameLocator> {
  await page
    .frameLocator('[data-slot="express-checkout"] iframe')
    .first()
    .getByRole("button")
    .first()
    .click();
  const modal = linkModal(page);
  await modal.locator("input").first().fill(email, { timeout: 30_000 });
  await next(modal);
  // A new Link account: a test phone, then Stripe's sandbox passcode.
  await modal.locator('input[type="tel"]').fill("2015550123", { timeout: 30_000 });
  await next(modal);
  await modal
    .locator('input[name="search-codeControllingInput"]')
    .fill("000000", { timeout: 30_000 });
  return modal;
}

/** Link's shipping address form, filled with a Nicosia or New York address under `name`. */
export async function fillLinkAddress(
  modal: FrameLocator,
  name: string,
  street: string,
  { country = "CY", postalCode = "1065", city = "Nicosia" } = {},
): Promise<void> {
  const select = modal.locator('select[name="country"]');
  await expect(select).toBeVisible({ timeout: 30_000 });
  await modal.locator('input[name="name"]').fill(name);
  await select.selectOption(country);
  await modal.locator('input[name="addressLine1"]').fill(street);
  await modal.locator('input[name="postalCode"]').fill(postalCode);
  await modal.locator('input[name="locality"]').fill(city);
}

/** Completes Link's card form with `card` and submits Link's summary ("Pay"). */
export async function payWithLinkCard(
  modal: FrameLocator,
  name: string,
  { card = TEST_CARDS.visa as string, billingCountry = "CY" } = {},
): Promise<void> {
  await typeInto(modal.locator('input[name="cardNumber"]'), card);
  await typeInto(modal.locator('input[name="cardExpiry"]'), "1234");
  await typeInto(modal.locator('input[name="cardCvc"]'), "123");
  await modal.locator('select[name="billingAddress.country"]').selectOption(billingCountry);
  const billingName = modal.locator('input[name="billingAddress.name"]');
  await expect(billingName).toBeVisible();
  await billingName.fill(name);
  await next(modal);
  await expect(modal.locator("body")).toContainText(card.slice(-4), { timeout: 30_000 });
  await next(modal);
}
