// Jest-only stand-in for domutils 4, an ES module that Jest 29 cannot `require` (see
// jest.config.js). htmlparser2 10 `require`s domutils when it loads but html-to-text, the only
// user here, never calls it; any call fails loudly so a test that does need it is noticed.
module.exports = new Proxy(
  {},
  {
    get(_target, key) {
      if (typeof key !== "string" || key === "__esModule" || key === "then") return undefined;
      return () => {
        throw new Error(`domutils.${key} is stubbed in Jest (apps/backend/jest.config.js)`);
      };
    },
  },
);
