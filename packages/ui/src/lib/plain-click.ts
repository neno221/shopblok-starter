// Ours. Whether a click on a link opens it in this tab: the primary button with no modifier. A
// click with one opens a new tab or window, or saves the page, and leaves this one as it is, so
// whatever closes when a link is followed stays open.
import type { MouseEvent } from "react";

function isPlainClick(event: MouseEvent): boolean {
  return event.button === 0 && !event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey;
}

export { isPlainClick };
