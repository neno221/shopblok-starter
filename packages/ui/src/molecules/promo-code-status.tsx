// Ours (WCAG 4.1.3). The text-only live region for PromoCodeField's applied codes: kept outside the
// interactive remove form so screen readers hear concise applied/removed announcements without
// placing interactive buttons inside a live region. Takes pre-formatted strings from the server
// component, so no catalog or formatter ships here.
"use client";

import { useState } from "react";

type PromoCodeStatusItem = {
  code: string;
  appliedMessage: string;
  removedMessage: string;
};

type PromoCodeStatusProps = {
  items: readonly PromoCodeStatusItem[];
  removing?: boolean;
  removingText: string;
};

function PromoCodeStatus({ items, removing = false, removingText }: PromoCodeStatusProps) {
  const key = items.map((item) => item.code).join("\0");
  const [prev, setPrev] = useState<{ key: string; items: readonly PromoCodeStatusItem[] }>({
    key,
    items,
  });
  const [announcement, setAnnouncement] = useState<{ text: string; seq: number }>({
    text: "",
    seq: 0,
  });

  if (prev.key !== key) {
    const prevCodes = new Set(prev.items.map((item) => item.code));
    const nextCodes = new Set(items.map((item) => item.code));
    const added = items
      .filter((item) => !prevCodes.has(item.code))
      .map((item) => item.appliedMessage);
    const removed = prev.items
      .filter((item) => !nextCodes.has(item.code))
      .map((item) => item.removedMessage);
    const messages = [...added, ...removed];
    setPrev({ key, items });
    if (messages.length > 0) {
      setAnnouncement((current) => ({ text: messages.join(" "), seq: current.seq + 1 }));
    }
  }

  return (
    <p role="status" aria-live="polite" data-slot="promo-code-applied-status" className="sr-only">
      {removing ? (
        removingText
      ) : announcement.text ? (
        <span key={announcement.seq}>{announcement.text}</span>
      ) : null}
    </p>
  );
}

export { PromoCodeStatus };
export type { PromoCodeStatusItem, PromoCodeStatusProps };
