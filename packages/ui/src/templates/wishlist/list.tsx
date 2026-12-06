// Ours (M8 T126, D164): Wishlist list layout.
import { WishlistFrame, type WishlistTemplateProps } from "./parts";

function WishlistList(props: WishlistTemplateProps) {
  return <WishlistFrame {...props} variant="list" />;
}

export { WishlistList };
