// Ours (M8 T126, D164, D169): The wishlist family's entry file (`grid` and `list`).
import { pickVariant, type Members } from "@shopblok/ui/lib/variant";
import type * as React from "react";
import {
  WishlistGrid,
  wishlistCopy,
  type WishlistCopy,
  type WishlistErrors,
  type WishlistTemplateProps,
} from "./wishlist/grid";
import { WishlistList } from "./wishlist/list";
import { WishlistContent, type WishlistContentProps } from "./wishlist/parts";

const MEMBERS: Members<"wishlist", (props: WishlistTemplateProps) => React.ReactNode> = {
  grid: WishlistGrid,
  list: WishlistList,
};

function WishlistTemplate(props: WishlistTemplateProps) {
  const Member = pickVariant("wishlist", MEMBERS, props.variant);
  return <Member {...props} />;
}

export { WishlistContent, WishlistTemplate, wishlistCopy };
export type { WishlistContentProps, WishlistCopy, WishlistErrors, WishlistTemplateProps };
