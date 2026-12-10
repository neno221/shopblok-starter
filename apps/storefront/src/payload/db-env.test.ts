import { describe, expect, it } from "vitest";
import { EnvError } from "../lib/env";
import { payloadDbSettings } from "./db-env";

describe("payloadDbSettings (SEC-15)", () => {
  it("allows PAYLOAD_DB_PUSH and database creation only when deployEnv() is undefined", () => {
    expect(payloadDbSettings({})).toEqual({ push: false, disableCreateDatabase: false });
    expect(payloadDbSettings({ NODE_ENV: "development", PAYLOAD_DB_PUSH: "true" })).toEqual({
      push: true,
      disableCreateDatabase: false,
    });
    expect(payloadDbSettings({ NODE_ENV: "test", PAYLOAD_DB_PUSH: "false" })).toEqual({
      push: false,
      disableCreateDatabase: false,
    });
  });

  it("enables disableCreateDatabase for any deployEnv(), even when NODE_ENV is development", () => {
    for (const source of [
      { DEPLOY_ENV: "staging", NODE_ENV: "development" },
      { DEPLOY_ENV: "production", NODE_ENV: "development" },
      { VERCEL_ENV: "preview", NODE_ENV: "development" },
      { VERCEL_ENV: "production", NODE_ENV: "test" },
      { NODE_ENV: "production" },
    ]) {
      expect(payloadDbSettings(source), JSON.stringify(source)).toEqual({
        push: false,
        disableCreateDatabase: true,
      });
    }
  });

  it("refuses PAYLOAD_DB_PUSH=true whenever deployEnv() is staging or production", () => {
    for (const source of [
      { DEPLOY_ENV: "staging", NODE_ENV: "development", PAYLOAD_DB_PUSH: "true" },
      { DEPLOY_ENV: "production", NODE_ENV: "development", PAYLOAD_DB_PUSH: "true" },
      { VERCEL_ENV: "preview", PAYLOAD_DB_PUSH: "TRUE" },
      { VERCEL_ENV: "production", PAYLOAD_DB_PUSH: " true " },
      { NODE_ENV: "production", PAYLOAD_DB_PUSH: "true" },
    ]) {
      expect(() => payloadDbSettings(source), JSON.stringify(source)).toThrow(EnvError);
    }
  });

  it("throws EnvError on an invalid DEPLOY_ENV", () => {
    expect(() => payloadDbSettings({ DEPLOY_ENV: "prod" })).toThrow(EnvError);
  });
});
