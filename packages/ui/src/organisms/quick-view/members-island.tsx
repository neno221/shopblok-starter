// Ours (M9 T139, ARCH-08): lazy per-variant loaders for the quick-view family so opening one
// variant in the browser downloads only that member's chunk (not all three members together).
// On the server (`typeof window === "undefined"`), each member resolves synchronously so SSR and
// design-system frames render without waiting; Next's client build drops the `require` branch.
"use client";
/* eslint-disable @typescript-eslint/no-require-imports -- the server's copies (dropped in client bundles) */

import { lazy, type ComponentType } from "react";
import type * as CompactModule from "./compact";
import type * as DefaultModule from "./default";
import type * as DrawerModule from "./drawer";
import type { QuickViewDialogProps } from "./parts";

const QuickViewDefault: ComponentType<QuickViewDialogProps> =
  typeof window === "undefined"
    ? (require("./default") as typeof DefaultModule).QuickViewDefault
    : lazy(() => import("./default").then((module) => ({ default: module.QuickViewDefault })));

const QuickViewDrawer: ComponentType<QuickViewDialogProps> =
  typeof window === "undefined"
    ? (require("./drawer") as typeof DrawerModule).QuickViewDrawer
    : lazy(() => import("./drawer").then((module) => ({ default: module.QuickViewDrawer })));

const QuickViewCompact: ComponentType<QuickViewDialogProps> =
  typeof window === "undefined"
    ? (require("./compact") as typeof CompactModule).QuickViewCompact
    : lazy(() => import("./compact").then((module) => ({ default: module.QuickViewCompact })));

export { QuickViewCompact, QuickViewDefault, QuickViewDrawer };
