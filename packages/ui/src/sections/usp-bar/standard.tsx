// Ours (T63, SETUP.md "Blocks (T63)"; SPEC §7.4 `uspBar`, §9.5's "USP bar" gap). A shop's promises
// in a row: an icon from a fixed set (`USP_ICONS`) and a short title, with a line under it if the
// editor wrote one. One column on a phone, two from `sm`, and from `lg` up to four. The icons are
// decoration: the title says what each promise is. A server component.
import type { UspBarSection as UspBarSectionData, UspIcon } from "@shopblok/registry/contracts";
import { cn } from "@shopblok/ui/lib/utils";
import type { SectionsCopy } from "@shopblok/ui/sections/section-copy";
import { SectionFrame } from "@shopblok/ui/sections/section-frame";
import {
  BadgeCheckIcon,
  GiftIcon,
  HeadsetIcon,
  LeafIcon,
  type LucideIcon,
  RotateCcwIcon,
  ShieldCheckIcon,
  TruckIcon,
  ZapIcon,
} from "lucide-react";

/** The lucide icon each USP icon is drawn with. */
const icons: Record<UspIcon, LucideIcon> = {
  delivery: TruckIcon,
  returns: RotateCcwIcon,
  secure: ShieldCheckIcon,
  support: HeadsetIcon,
  sustainable: LeafIcon,
  gift: GiftIcon,
  quality: BadgeCheckIcon,
  fast: ZapIcon,
};

/** The columns from `lg` up: as many as there are items, at most four. */
const columns = ["lg:grid-cols-1", "lg:grid-cols-2", "lg:grid-cols-3", "lg:grid-cols-4"] as const;

type UspBarSectionProps = UspBarSectionData & {
  /** T82: the `strip` member's name for its row, which scrolls on a phone; the others draw no word. */
  copy: Pick<SectionsCopy, "uspBar">;
  className?: string;
};

function UspBarStandard({ settings, items, className }: UspBarSectionProps) {
  return (
    <SectionFrame
      data-variant="standard"
      settings={settings}
      slot="usp-bar-section"
      className={className}
    >
      <ul
        className={cn(
          "grid grid-cols-1 gap-3 sm:grid-cols-2",
          columns[Math.min(items.length, 4) - 1],
        )}
      >
        {items.map((item) => {
          const Icon = icons[item.icon];
          return (
            <li
              key={`${item.icon} ${item.title}`}
              data-slot="usp-item"
              className="flex min-w-0 items-start gap-3 rounded-xl border border-dashed border-border bg-card p-4 text-card-foreground"
            >
              <span
                aria-hidden="true"
                className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-muted text-foreground"
              >
                <Icon className="size-4" />
              </span>
              <div className="flex min-w-0 flex-col gap-0.5">
                <p className="text-sm font-medium tracking-tight wrap-anywhere">{item.title}</p>
                {item.text === undefined ? null : (
                  <p className="text-xs leading-relaxed text-muted-foreground wrap-anywhere">
                    {item.text}
                  </p>
                )}
              </div>
            </li>
          );
        })}
      </ul>
    </SectionFrame>
  );
}

export { UspBarStandard, icons as uspIcons };
export type { UspBarSectionProps };
