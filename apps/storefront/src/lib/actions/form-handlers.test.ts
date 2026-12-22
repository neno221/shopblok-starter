// The forms' server action (D81, T67): what it checks before it stores a submission, and how it
// stores one. The form reads (`readForm`, `isFormPlaced`) and the Local API are stand-ins and the market map is the
// seeded one, so nothing here touches Payload's database or the network.

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { formFields } from "../forms/fields";
import { seeded } from "../markets/test-maps";

vi.mock("next/cache", () => ({ cacheTag: vi.fn(), cacheLife: vi.fn(), updateTag: vi.fn() }));
vi.mock("../markets/cached-market-map", () => ({ getRenderMarketMap: async () => seeded }));
const readForm = vi.fn();
const placed = vi.fn();
vi.mock("../cms/forms", () => ({
  readForm,
  isFormPlaced: async (_reader: unknown, id: number) => ((await placed()) as number[]).includes(id),
}));
const create = vi.fn();
vi.mock("../cms/payload", () => ({ getPayloadClient: async () => ({ create }) }));
// M7 D142 (T108): Medusa's answer for the storefront's limits (the real client is `rate-limit.test.ts`').
const consumeLimit = vi.fn();
vi.mock("../security/rate-limit", () => ({
  consumeLimit: (...args: unknown[]) => consumeLimit(...args),
}));

const { submitFormAction, formState, postedFieldNames } = await import("./form-handlers");
const { submitForm } = await import("./form");

const contact = {
  id: 7,
  fields: formFields([
    { blockType: "text", name: "name", label: "Name", required: true },
    { blockType: "email", name: "email", label: "Email", required: true },
    { blockType: "checkbox", name: "consent", label: "I agree", required: true },
  ]),
};
const answers = { name: "Ann", email: "ann@example.com", consent: "on", website: "" };

beforeEach(() => {
  readForm.mockReset().mockResolvedValue(contact);
  placed.mockReset().mockResolvedValue([3, 7]);
  create.mockReset().mockResolvedValue({ id: 1 });
  consumeLimit.mockReset().mockResolvedValue({ allowed: true });
});

describe("submitFormAction: a post to a form built in the admin (D81)", () => {
  it("stores a valid post through the Local API, past the closed REST create, as the form's fields", async () => {
    expect(await submitFormAction({ market: "en-us", form: "7", answers })).toEqual({
      ok: true,
      data: { stored: true },
    });
    expect(readForm).toHaveBeenCalledWith(
      expect.objectContaining({ market: expect.objectContaining({ key: "en-us" }), draft: false }),
      7,
    );
    expect(create).toHaveBeenCalledWith({
      collection: "form-submissions",
      data: {
        form: 7,
        submissionData: [
          { field: "name", value: "Ann" },
          { field: "email", value: "ann@example.com" },
          { field: "consent", value: "true" },
        ],
      },
      depth: 0,
      overrideAccess: true,
      user: null,
      disableTransaction: true,
      locale: "en",
    });
  });

  it("stores it in the visitor's language, outside a transaction (bug audit 2026-12-19, H22, H23)", async () => {
    await submitFormAction({ market: "el-cy", form: "7", answers });
    expect(create).toHaveBeenCalledWith(
      expect.objectContaining({ locale: "el", disableTransaction: true }),
    );
  });

  it("answers a filled spam trap with success and stores nothing, without reading the form", async () => {
    const result = await submitFormAction({
      market: "en-us",
      form: "7",
      answers: { ...answers, website: "https://spam.example" },
    });
    expect(result).toEqual({ ok: true, data: { stored: false } });
    expect(readForm).not.toHaveBeenCalled();
    expect(create).not.toHaveBeenCalled();
  });

  it("finds the spam trap posted twice, with any copy filled", async () => {
    const result = await submitFormAction({
      market: "en-us",
      form: "7",
      answers: { ...answers, website: ["", "https://spam.example"] },
    });
    expect(result).toEqual({ ok: true, data: { stored: false } });
    expect(create).not.toHaveBeenCalled();
  });

  it("answers not-found for a form no footer or published page shows, and stores nothing", async () => {
    placed.mockResolvedValueOnce([3]);
    expect(await submitFormAction({ market: "en-us", form: "7", answers })).toMatchObject({
      ok: false,
      form: "not-found",
    });
    expect(create).not.toHaveBeenCalled();
  });

  it("refuses the fields the form's schema refuses, by kind, and stores nothing", async () => {
    const result = await submitFormAction({
      market: "en-us",
      form: "7",
      answers: { name: "", email: "ann@", website: "" },
    });
    expect(result).toEqual({
      ok: false,
      errors: { name: "required", email: "pattern", consent: "required" },
    });
    expect(create).not.toHaveBeenCalled();
  });

  it("answers not-found for a market or form that is not there, and a bad bound part as fields", async () => {
    expect(await submitFormAction({ market: "atlantis", form: "7", answers })).toMatchObject({
      ok: false,
      form: "not-found",
    });
    readForm.mockResolvedValueOnce(null);
    expect(await submitFormAction({ market: "en-us", form: "8", answers })).toMatchObject({
      ok: false,
      form: "not-found",
    });
    expect(await submitFormAction({ market: "en-us", form: "../7", answers })).toMatchObject({
      ok: false,
      errors: { form: "pattern" },
    });
    expect(create).not.toHaveBeenCalled();
  });

  it("answers unavailable when the submission cannot be stored", async () => {
    create.mockRejectedValueOnce(new Error("database down"));
    vi.spyOn(console, "error").mockImplementationOnce(() => {});
    expect(await submitFormAction({ market: "en-us", form: "7", answers })).toEqual({
      ok: false,
      errors: {},
      form: "unavailable",
    });
  });
});

describe("submitForm and formState: the island's state (T67)", () => {
  it("is done for a person and for a bot alike", async () => {
    const data = new FormData();
    for (const [name, value] of Object.entries(answers)) data.set(name, value);
    expect(await submitForm({ market: "en-us", form: "7" }, { status: "idle" }, data)).toEqual({
      status: "done",
    });
    data.set("website", "bot");
    expect(await submitForm({ market: "en-us", form: "7" }, { status: "idle" }, data)).toEqual({
      status: "done",
    });
    expect(create).toHaveBeenCalledTimes(1);
  });

  it("types back the form's own fields only, never what else was posted", () => {
    expect(
      formState(
        { ok: false, errors: { email: "pattern" } },
        {
          name: "Ann",
          email: "ann@",
          website: "x",
          $ACTION_KEY: "k",
          list: ["a", "b"],
          made: "up",
        },
        ["name", "email", "consent", "list"],
      ),
    ).toEqual({
      status: "error",
      errors: { email: "pattern" },
      values: { name: "Ann", email: "ann@" },
    });
    expect(formState({ ok: false, errors: {}, form: "unavailable" }, {}, [])).toEqual({
      status: "error",
      errors: {},
      values: {},
      form: "unavailable",
    });
  });

  it("reads the names to type back from the post's form, and none for a form it cannot reach", async () => {
    expect(await postedFieldNames({ market: "en-us", form: "7" })).toEqual([
      "name",
      "email",
      "consent",
    ]);
    placed.mockResolvedValueOnce([]);
    expect(await postedFieldNames({ market: "en-us", form: "7" })).toEqual([]);
    expect(await postedFieldNames({ market: "atlantis", form: "7" })).toEqual([]);
    expect(await postedFieldNames({ market: "en-us", form: "../7" })).toEqual([]);
    const data = new FormData();
    data.set("name", "Ann");
    data.set("email", "ann@");
    data.set("made", "up");
    expect(await submitForm({ market: "en-us", form: "7" }, { status: "idle" }, data)).toEqual({
      status: "error",
      errors: { email: "pattern", consent: "required" },
      values: { name: "Ann", email: "ann@" },
    });
  });

  it("takes a bound part that is not an object as a bad post", async () => {
    expect(await submitForm(null, { status: "idle" }, new FormData())).toMatchObject({
      status: "error",
      errors: { market: "required", form: "required" },
    });
  });
});

// M7 D142, D143 (T108): Turnstile's token first, then the form's limit, then everything else.
describe("submitFormAction: the limit and the challenge", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });

  it("counts each post against the form's limit, keyed by the form", async () => {
    await submitFormAction({ market: "en-us", form: "7", answers });
    expect(consumeLimit).toHaveBeenCalledWith("form", "7");
  });

  it("refuses a post over the limit with the wait, before the spam trap or the form is read", async () => {
    consumeLimit.mockResolvedValue({ allowed: false, retryAfter: 1234 });
    const result = await submitFormAction({
      market: "en-us",
      form: "7",
      answers: { ...answers, website: "https://spam.example" },
    });
    expect(result).toEqual({ ok: false, errors: {}, form: "too-many", retryAfter: 1234 });
    expect(readForm).not.toHaveBeenCalled();
    expect(create).not.toHaveBeenCalled();
    expect(formState(result, answers, ["name"])).toEqual({
      status: "error",
      errors: {},
      values: { name: "Ann" },
      form: "too-many",
      retryAfter: 1234,
    });
  });

  it("with Turnstile's keys, refuses a token Cloudflare refuses before anything else", async () => {
    vi.stubEnv("NEXT_PUBLIC_TURNSTILE_SITE_KEY", "2x00000000000000000000AB");
    vi.stubEnv("TURNSTILE_SECRET_KEY", "2x0000000000000000000000000000000AA");
    const siteverify = vi.fn(
      async () =>
        new Response(
          JSON.stringify({ success: false, "error-codes": ["invalid-input-response"] }),
          { status: 200 },
        ),
    );
    vi.stubGlobal("fetch", siteverify);
    const result = await submitFormAction({
      market: "en-us",
      form: "7",
      answers: { ...answers, "cf-turnstile-response": "XXXX.DUMMY.TOKEN.XXXX" },
    });
    expect(result).toMatchObject({ ok: false, form: "challenge" });
    expect(siteverify).toHaveBeenCalledTimes(1);
    expect(consumeLimit).not.toHaveBeenCalled();
    expect(create).not.toHaveBeenCalled();
  });

  it("with Turnstile's keys, takes a post without a token under the no-script limit", async () => {
    vi.stubEnv("NEXT_PUBLIC_TURNSTILE_SITE_KEY", "1x00000000000000000000AA");
    vi.stubEnv("TURNSTILE_SECRET_KEY", "1x0000000000000000000000000000000AA");
    expect(await submitFormAction({ market: "en-us", form: "7", answers })).toMatchObject({
      ok: true,
    });
    expect(consumeLimit.mock.calls.map((call) => call[0])).toEqual(["form-no-script", "form"]);
    consumeLimit.mockResolvedValueOnce({ allowed: false, retryAfter: 3000 });
    expect(await submitFormAction({ market: "en-us", form: "7", answers })).toMatchObject({
      form: "too-many",
      retryAfter: 3000,
    });
  });

  it("never calls readForm for an unplaced form and skips postedFieldNames on rejection paths (SEC-06)", async () => {
    placed.mockResolvedValueOnce([3]);
    expect(await submitFormAction({ market: "en-us", form: "999", answers })).toMatchObject({
      ok: false,
      form: "not-found",
    });
    expect(readForm).not.toHaveBeenCalled();

    // Rejection through submitForm on not-found / challenge does not trigger a second readForm.
    placed.mockResolvedValue([3]);
    const data = new FormData();
    data.set("email", "ann@example.com");
    const state = await submitForm({ market: "en-us", form: "999" }, { status: "idle" }, data);
    expect(state).toMatchObject({ status: "error", form: "not-found", values: {} });
    expect(readForm).not.toHaveBeenCalled();

    // typedBack ignores prototype/forbidden keys (SEC-19).
    const safeState = formState(
      { ok: false, errors: { email: "pattern" } },
      { email: "ann@example.com" },
      ["email", "__proto__", "constructor", "toString"],
    );
    expect(safeState.status === "error" ? safeState.values : undefined).toEqual({
      email: "ann@example.com",
    });
  });
});
