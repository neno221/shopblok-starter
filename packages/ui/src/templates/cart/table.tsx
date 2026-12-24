// Ours (T85, SETUP.md "Cart variants (T85)"; M5 plan §1a, D99). The cart page's `table` member: from
// `md` the lines are a table (the product with its picture, options and stock, the price of one,
// the quantity with its forms, the line's total; one column header each), and the summary is under
// it at the end. Below `md` a table has no room, so the lines are the default member's list of
// CartLineItems there; each layout is `display: none` at the other's widths, so a reader meets one.
// Every form is CartLineItem's own (its parts, `molecules/cart-line-item.tsx`), posting to the same
// actions as the default member's, so the page works before any script runs. A server component.
import { cn } from "@shopblok/ui/lib/utils";
import {
  CartLineDetails,
  CartLineMedia,
  CartLineQuantityForm,
  CartLineRemoveForm,
  CartLineStatus,
  CartLineTotal,
  CartLineUnitPrice,
  cartLineWords,
} from "@shopblok/ui/molecules/cart-line-item";
import {
  Table,
  TableBody,
  TableCaption,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@shopblok/ui/primitives/table";
import { CartFrame, CartFreeShipping, CartLines, CartSummary, type CartTemplateProps } from "./parts";

const head = "h-10 bg-muted/50 px-4 text-xs leading-snug font-medium text-muted-foreground";

/** The lines as a table: a row per line, its parts in five columns (remove has no header text). */
function CartTableRows({ props }: { props: CartTemplateProps }) {
  const { cart, copy, locale, updateAction, removeAction, prefetch, mainId = "main" } = props;
  const words = copy.page.table;
  return (
    <div className="overflow-hidden rounded-xl border border-border bg-card max-md:hidden">
      <Table data-slot="cart-table" className="min-w-0 max-md:hidden">
        <TableCaption className="sr-only">{copy.page.lines}</TableCaption>
        <TableHeader>
          <TableRow className="hover:bg-transparent">
            <TableHead scope="col" className={head}>
              {words.product}
            </TableHead>
            <TableHead scope="col" className={cn(head, "text-end")}>
              {words.price}
            </TableHead>
            <TableHead scope="col" className={head}>
              {words.quantity}
            </TableHead>
            <TableHead scope="col" className={cn(head, "text-end")}>
              {words.total}
            </TableHead>
            <td aria-hidden="true" className="w-12 bg-muted/50 pe-4" />
          </TableRow>
        </TableHeader>
        <TableBody>
          {cart.lines.map((line) => {
            const lineWords = cartLineWords(line, copy.line, locale);
            const parts = { line, copy: copy.line, locale, words: lineWords };
            const titleId = `${mainId}-line-${line.id}`;
            return (
              <TableRow
                key={line.id}
                data-slot="cart-table-row"
                data-stock={line.stock.status}
                className="align-middle"
              >
                <TableCell className="p-4">
                  <div className="flex min-w-0 gap-4">
                    <CartLineMedia line={line} className="w-20 shrink-0" />
                    <div className="flex min-w-0 flex-col gap-1">
                      <CartLineDetails
                        line={line}
                        words={lineWords}
                        titleId={titleId}
                        heading="h2"
                        prefetch={prefetch}
                      />
                    </div>
                  </div>
                </TableCell>
                <TableCell className="p-4">
                  <CartLineUnitPrice {...parts} className="min-h-8 items-center justify-end" />
                </TableCell>
                <TableCell className="p-4">
                  <div className="flex flex-col gap-1">
                    <CartLineQuantityForm {...parts} updateAction={updateAction} />
                    <CartLineStatus copy={copy.line} />
                  </div>
                </TableCell>
                <TableCell className="p-4 text-end">
                  <CartLineTotal
                    line={line}
                    copy={copy.line}
                    locale={locale}
                    className="flex min-h-8 items-center justify-end"
                  />
                </TableCell>
                <TableCell className="py-4 ps-2 pe-4 text-end">
                  <CartLineRemoveForm {...parts} removeAction={removeAction} />
                </TableCell>
              </TableRow>
            );
          })}
        </TableBody>
      </Table>
    </div>
  );
}

function CartTable(props: CartTemplateProps) {
  return (
    <CartFrame props={props} variant="table" className="max-w-5xl">
      <div className="flex min-w-0 flex-col gap-6">
        <CartFreeShipping props={props} />
        <CartLines props={props} className="md:hidden" />
        <CartTableRows props={props} />
      </div>
      <CartSummary props={props} className="w-full md:ms-auto md:max-w-sm" />
    </CartFrame>
  );
}

export { CartTable };
