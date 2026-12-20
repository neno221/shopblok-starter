import type { EmailTotalKind } from "./types";

/**
 * The words of an order's summary and of a form's answers (D122), in the four languages the seed
 * writes the copy in; any other language reads English, as its copy does when Payload has none.
 * They are the layout's own, not copy an editor changes: the copy (subject, heading, body, button)
 * is Payload's `email-templates`, and these only name the columns and the sums under it.
 */
export type EmailLabels = {
  order: string;
  placed: string;
  item: string;
  summaryItem: string;
  amount: string;
  quantity: string;
  quantityFull: string;
  totals: Record<EmailTotalKind, string>;
  shipTo: string;
  tracking: string;
  trackParcel: string;
  answers: string;
  directLink: string;
};

const LABELS: Readonly<Record<string, EmailLabels>> = {
  en: {
    order: "Order",
    placed: "Placed",
    item: "Item",
    summaryItem: "Description",
    amount: "Amount",
    quantity: "Qty",
    quantityFull: "Quantity",
    totals: {
      subtotal: "Subtotal",
      discount: "Discount",
      shipping: "Shipping",
      tax: "Taxes",
      total: "Total",
      refunded: "Refunded",
    },
    shipTo: "Ship to",
    tracking: "Tracking",
    trackParcel: "Track shipment {number}",
    answers: "Answers",
    directLink: "direct link",
  },
  el: {
    order: "Παραγγελία",
    placed: "Ημερομηνία",
    item: "Προϊόν",
    summaryItem: "Περιγραφή",
    amount: "Ποσό",
    quantity: "Ποσ.",
    quantityFull: "Ποσότητα",
    totals: {
      subtotal: "Υποσύνολο",
      discount: "Έκπτωση",
      shipping: "Αποστολή",
      tax: "Φόροι",
      total: "Σύνολο",
      refunded: "Επιστροφή χρημάτων",
    },
    shipTo: "Αποστολή σε",
    tracking: "Παρακολούθηση",
    trackParcel: "Παρακολούθηση αποστολής {number}",
    answers: "Απαντήσεις",
    directLink: "απευθείας σύνδεσμος",
  },
  de: {
    order: "Bestellung",
    placed: "Datum",
    item: "Artikel",
    summaryItem: "Beschreibung",
    amount: "Betrag",
    quantity: "Menge",
    quantityFull: "Menge",
    totals: {
      subtotal: "Zwischensumme",
      discount: "Rabatt",
      shipping: "Versand",
      tax: "Steuern",
      total: "Gesamt",
      refunded: "Erstattet",
    },
    shipTo: "Lieferadresse",
    tracking: "Sendungsverfolgung",
    trackParcel: "Sendung {number} verfolgen",
    answers: "Antworten",
    directLink: "Direktlink",
  },
  fr: {
    order: "Commande",
    placed: "Date",
    item: "Article",
    summaryItem: "Description",
    amount: "Montant",
    quantity: "Qté",
    quantityFull: "Quantité",
    totals: {
      subtotal: "Sous-total",
      discount: "Remise",
      shipping: "Livraison",
      tax: "Taxes",
      total: "Total",
      refunded: "Remboursé",
    },
    shipTo: "Livrer à",
    tracking: "Suivi",
    trackParcel: "Suivre l'envoi {number}",
    answers: "Réponses",
    directLink: "lien direct",
  },
};

/** The language code whose labels `labelsFor(language)` actually returns (`"en"` on fallback). */
export function labelsLanguageOf(language: string): string {
  const base = language.toLowerCase().split(/[-_]/)[0] ?? "";
  return base in LABELS ? base : "en";
}

/** The labels in `language` (`el`, `de-CH` reads `de`), or English. */
export function labelsFor(language: string): EmailLabels {
  return LABELS[labelsLanguageOf(language)]!;
}

export const LABEL_LANGUAGES = Object.keys(LABELS);
