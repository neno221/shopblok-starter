"use client";

import type { Messages } from "@shopblok/i18n";
import { CompareToggle } from "@shopblok/ui/molecules/compare-toggle";
import { useState } from "react";

export function CompareToggleDemo({
  productTitle,
  copy,
  locale,
}: {
  productTitle: string;
  copy: Messages["molecules"]["compareToggle"];
  locale: string;
}) {
  const [pressed, setPressed] = useState(false);
  return (
    <div className="flex flex-wrap items-center gap-4">
      <CompareToggle
        productTitle={productTitle}
        pressed={pressed}
        count={pressed ? 1 : 0}
        max={4}
        appearance="chip"
        copy={copy}
        locale={locale}
        onToggle={() => {
          const next = !pressed;
          setPressed(next);
          return { ok: true, count: next ? 1 : 0 };
        }}
      />
      <CompareToggle
        productTitle={productTitle}
        pressed={pressed}
        count={pressed ? 1 : 0}
        max={4}
        appearance="button"
        copy={copy}
        locale={locale}
        onToggle={() => {
          const next = !pressed;
          setPressed(next);
          return { ok: true, count: next ? 1 : 0 };
        }}
      />
    </div>
  );
}
