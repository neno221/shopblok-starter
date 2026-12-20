import de from "./json/de.json" with { type: "json" };
import el from "./json/el.json" with { type: "json" };
import en from "./json/en.json" with { type: "json" };
import fr from "./json/fr.json" with { type: "json" };

// The namespace `markets`: the panels read it with `useTranslation("markets")`, so no key can
// collide with Medusa's own `translation` namespace or another plugin's.
export default {
  en: { markets: en },
  el: { markets: el },
  de: { markets: de },
  fr: { markets: fr },
};
