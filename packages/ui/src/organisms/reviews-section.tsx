// Ours (T38, SETUP.md "Product-page organisms (T38)"; SPEC §8.4, D41, D42, D99, M8 D162). The
// `reviews-section` family's entry file: what `@shopblok/ui/organisms/reviews-section` reaches. It
// draws the member of `variant` (`standard` or `cards`, picked in the `templates` global), and a
// value the family does not have draws `standard` (`pickVariant`). Both members are server
// components: every molecule they use is one, and a page of reviews is a plain link.
import { pickVariant, type Members } from "@shopblok/ui/lib/variant";
import type * as React from "react";
import { ReviewsSectionCards } from "./reviews-section/cards";
import type { ReviewsSectionProps } from "./reviews-section/parts";
import { ReviewsSectionStandard } from "./reviews-section/standard";

const MEMBERS: Members<"reviews-section", (props: ReviewsSectionProps) => React.ReactNode> = {
  standard: ReviewsSectionStandard,
  cards: ReviewsSectionCards,
};

function ReviewsSection(props: ReviewsSectionProps) {
  const Member = pickVariant("reviews-section", MEMBERS, props.variant);
  return <Member {...props} />;
}

export { ReviewsSection };
export type { ReviewsSectionProps };
