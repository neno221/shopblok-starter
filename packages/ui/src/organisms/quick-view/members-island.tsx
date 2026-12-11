// Ours (M9 T139, ARCH-08): lazy per-variant loaders for the quick-view family so opening one
// variant in the browser downloads only that member's chunk (not all three members together).
// Each member is wrapped in `lazyIsland` (returning a real function component, not a raw
// `React.lazy` object, so Next.js RSC client references hydrate cleanly on design-system frames
// while keeping each member out of every route's first-load bundle). `preloadQuickViewMember`
// starts downloading the active variant chunk concurrently with `/next/quick-view` and caches it
// for synchronous render when `QuickViewIsland` opens.
"use client";
/* eslint-disable @typescript-eslint/no-require-imports -- the server's copies (`lazyIsland`'s `server`) */

import type { VariantOf } from "@shopblok/registry/contracts";
import { lazyIsland } from "@shopblok/ui/lib/lazy-island";
import { createElement, type ComponentType, type ReactElement } from "react";
import type * as CompactModule from "./compact";
import type * as DefaultModule from "./default";
import type * as DrawerModule from "./drawer";
import type { QuickViewDialogProps } from "./parts";

type QuickViewVariant = VariantOf<"quick-view">;
type QuickViewMemberComponent = ComponentType<QuickViewDialogProps>;

const preloadedMembers: Partial<Record<QuickViewVariant, QuickViewMemberComponent>> = {};
const pendingLoads: Partial<Record<QuickViewVariant, Promise<QuickViewMemberComponent>>> = {};

function loadMember(
  key: QuickViewVariant,
  importer: () => Promise<QuickViewMemberComponent>,
): Promise<QuickViewMemberComponent> {
  const preloaded = preloadedMembers[key];
  if (preloaded !== undefined) return Promise.resolve(preloaded);
  const existing = pendingLoads[key];
  if (existing !== undefined) return existing;
  const promise = importer().catch((error: unknown) => {
    delete pendingLoads[key];
    throw error;
  });
  pendingLoads[key] = promise;
  return promise;
}

const loadDefault = () =>
  loadMember("default", () => import("./default").then((module) => module.QuickViewDefault));
const loadDrawer = () =>
  loadMember("drawer", () => import("./drawer").then((module) => module.QuickViewDrawer));
const loadCompact = () =>
  loadMember("compact", () => import("./compact").then((module) => module.QuickViewCompact));

const LOADERS: Readonly<Record<QuickViewVariant, () => Promise<QuickViewMemberComponent>>> = {
  default: loadDefault,
  drawer: loadDrawer,
  compact: loadCompact,
};

function createQuickViewMember(
  key: QuickViewVariant,
  load: () => Promise<QuickViewMemberComponent>,
  server?: QuickViewMemberComponent,
): (props: QuickViewDialogProps) => ReactElement | null {
  const Island = lazyIsland<QuickViewDialogProps>(load, server === undefined ? {} : { server });
  function QuickViewMember(props: QuickViewDialogProps): ReactElement | null {
    // Only `preloadQuickViewMember` populates `preloadedMembers` (before `QuickViewIsland`
    // mounts the dialog), so SSR/DS hydration frames never switch tree shape between `<Activity>`
    // and a direct component.
    const Preloaded = preloadedMembers[key];
    if (Preloaded !== undefined) return createElement(Preloaded, props);
    return createElement(Island, props);
  }
  return QuickViewMember;
}

const QuickViewDefault = createQuickViewMember(
  "default",
  loadDefault,
  typeof window === "undefined"
    ? (require("./default") as typeof DefaultModule).QuickViewDefault
    : undefined,
);

const QuickViewDrawer = createQuickViewMember(
  "drawer",
  loadDrawer,
  typeof window === "undefined"
    ? (require("./drawer") as typeof DrawerModule).QuickViewDrawer
    : undefined,
);

const QuickViewCompact = createQuickViewMember(
  "compact",
  loadCompact,
  typeof window === "undefined"
    ? (require("./compact") as typeof CompactModule).QuickViewCompact
    : undefined,
);

/**
 * Preloads the active quick-view variant chunk (defaulting to `"default"` for unknown values,
 * matching `pickVariant`) so `QuickViewIsland` downloads the variant chunk in parallel with
 * `/next/quick-view` and renders without a subsequent Suspense gap.
 */
function preloadQuickViewMember(variant: string | undefined): Promise<void> {
  const key: QuickViewVariant =
    variant !== undefined && Object.hasOwn(LOADERS, variant)
      ? (variant as QuickViewVariant)
      : "default";
  return LOADERS[key]().then((Component) => {
    preloadedMembers[key] = Component;
  });
}

export { preloadQuickViewMember, QuickViewCompact, QuickViewDefault, QuickViewDrawer };
