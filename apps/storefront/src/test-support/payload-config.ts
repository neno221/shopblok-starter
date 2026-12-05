// Vitest's stand-in for `@payload-config` when client-island tests transitively analyze `"use server"`
// actions that import `lib/cms/features`. `getPayloadClient()` is mocked or unused in unit tests.
const emptyConfig = {};

export default emptyConfig;
