// Ours. happy-dom (21) has no `option.defaultSelected`, so what React and the components write there
// is lost, and `form.reset()` puts a select back to its first option whatever its default. This adds
// the property as HTML defines it, the `selected` attribute. A test that resets a form imports it.
Object.defineProperty(HTMLOptionElement.prototype, "defaultSelected", {
  configurable: true,
  get(this: HTMLOptionElement) {
    return this.hasAttribute("selected");
  },
  set(this: HTMLOptionElement, value: boolean) {
    this.toggleAttribute("selected", value);
  },
});
