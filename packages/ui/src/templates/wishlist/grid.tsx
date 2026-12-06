// Ours (M8 T126, D164): Wishlist grid layout.
import {
  WishlistFrame,
  wishlistCopy,
  type WishlistCopy,
  type WishlistErrors,
  type WishlistTemplateProps,
} from "./parts";

function WishlistGrid(props: WishlistTemplateProps) {
  return <WishlistFrame {...props} variant="grid" />;
}

export { WishlistGrid, wishlistCopy };
export type { WishlistCopy, WishlistErrors, WishlistTemplateProps };
