import { directionOf } from "@shopblok/i18n/languages";
import { MarketSuggestionBanner } from "@shopblok/ui/organisms/market-suggestion-banner";
import { Providers } from "@shopblok/ui/providers";
import type { Metadata } from "next";
import { NextIntlClientProvider } from "next-intl";
import { getMessages, getTranslations } from "next-intl/server";
import { Suspense, type ReactNode } from "react";
import { pickShell } from "../../../i18n/messages";
import { getCurrentMarket } from "../../../lib/current-market";
import { inter } from "../../../lib/fonts";
import { MarketChoiceIsland } from "../../../components/shell/market-choice-island";
import { CompareTrayIsland } from "../../../components/compare/compare-tray-island";
import { SiteFooter } from "../../../components/shell/footer";
import { SiteHeader } from "../../../components/shell/header";
import { getShellData } from "../../../components/shell/shell-data";
import { ShellLinksProvider } from "../../../components/shell/shell-context";
import { SuggestionBannerIsland } from "../../../components/shell/suggestion-banner";
import { getMarketMap } from "../../../lib/markets/get-market-map";
import { listMarkets } from "../../../lib/markets/market";
import { withSeo } from "../../../lib/seo/meta";
import { siteBase } from "../../../lib/seo/product";
import { taintServerSecrets } from "../../../lib/security/taint";
import { COOKIE_POLICY_PATH, SHELL_PREFETCH } from "../../../lib/site";
import { VisitorCookieConsent } from "../../../lib/visitor/cookie-consent";
import { VisitorSource } from "../../../lib/visitor/visitor-source";
import "../../../styles/globals.css";

// A page's title is "{page} | Shopblok", or the site settings' template and store name (T61, D78);
// `metadataBase` turns the pages' relative canonical, hreflang and Open Graph URLs into absolute
// ones (SPEC §12), from `NEXT_PUBLIC_BASE_URL`.
// T68 (D82): the site settings' description and picture are every page's that sets none of its own.
export async function generateMetadata(): Promise<Metadata> {
  const { settings } = await getShellData();
  return withSeo(
    {
      title: { default: settings.storeName, template: settings.titleTemplate },
      metadataBase: siteBase(),
    },
    null,
    settings.seo,
  );
}

// With Cache Components every root param needs at least one value, or the build fails. The keys
// come from the market map; keys it gains later render on request.
export async function generateStaticParams() {
  return listMarkets(await getMarketMap()).map((market) => ({
    market: market.key,
  }));
}

// This is the root layout: there is no `app/layout.tsx`, so `market` is a root param that any
// server component can read through `next/root-params`.
//
// D62: the copy comes from next-intl, which reads the same market (`src/i18n/request.ts`). The client
// provider is given the shell's namespaces only; without `messages` it would send the whole catalog.
//
// D66 (T48): the shell. The header and the footer read only `cached()` entries (the map, the
// category tree, the regions), so the layout reads nothing per request and a catalog page's
// `ensureStatic = "navigation"` covers it; the layout itself sets none, because it is above the
// cart, the checkout and the account too. What is the visitor's is an island that draws nothing on
// the server (D44): the store's source, the choice of market, the suggestion banner, the cookie
// banner, and in the header the cart's count and the search. A page's `<main id="main">` is the
// skip link's target.
//
// T61: the header, the footer and the title come from the `header`, `footer` and `site-settings`
// globals in the market's language (`getShellData`), their drafts in Draft Mode. Live preview's
// island is not here but on the market's home, where a global is previewed: whatever this layout
// imports is an entry script of every page under it, even behind a dynamic `import()` (1.8 KB on
// each, measured), and the home is the one page that needs it.
export default async function RootLayout({ children }: { children: ReactNode }) {
  // M9 T133 (SEC-20): ensure all server secrets are tainted inside the RSC `react-server` graph
  // on first server render (idempotent with `instrumentation.ts` via `globalThis` dedupe).
  taintServerSecrets(process.env);
  const [market, t, messages, shell] = await Promise.all([
    getCurrentMarket(),
    getTranslations("primitives.toast"),
    getMessages(),
    getShellData(),
  ]);
  const home = shell.url("/");
  // Arabic, Persian and Hebrew are read right to left (bug audit 2026-12-19, M19). Base UI takes the
  // direction from `Providers`, not from the document.
  const dir = directionOf(market.language);
  return (
    <html lang={market.htmlLang} dir={dir} className={inter.variable}>
      <body className="flex min-h-svh flex-col">
        <NextIntlClientProvider messages={pickShell(messages, market.locale)}>
          <Providers dir={dir} copy={{ toastRegion: t("region"), toastClose: t("close") }}>
            <VisitorSource market={market.key} />
            <MarketChoiceIsland current={{ key: market.key, home }} markets={shell.homes} />
            <SiteHeader />
            {/* The island reads the path, which a page with a segment known only at run time (the
                receipt's order id, T52) does not have while the shell is prerendered. */}
            <Suspense fallback={null}>
              <SuggestionBannerIsland market={market.key} />
            </Suspense>
            {/* Draws nothing; it is what puts the banner's client part in this page (see the island). */}
            <MarketSuggestionBanner
              copy={messages.organisms.marketSuggestionBanner}
              locale={market.htmlLang}
            />
            <ShellLinksProvider value={{ home }}>
              <div className="flex flex-1 flex-col">{children}</div>
            </ShellLinksProvider>
            <SiteFooter />
            <VisitorCookieConsent
              market={market.key}
              analyticsLocale={market.medusaLocale}
              policyHref={shell.url(COOKIE_POLICY_PATH)}
              copy={messages.organisms.cookieConsent}
              locale={market.htmlLang}
              prefetch={SHELL_PREFETCH}
            />
            {shell.features?.compare ? (
              <Suspense fallback={null}>
                <CompareTrayIsland
                  market={market.key}
                  locale={market.htmlLang}
                  comparePath={shell.url("/compare")}
                  copy={messages.organisms.compareTray}
                  prefetch={SHELL_PREFETCH}
                />
              </Suspense>
            ) : null}
          </Providers>
        </NextIntlClientProvider>
      </body>
    </html>
  );
}
