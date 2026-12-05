import type { ReviewStatus } from "../../modules/reviews/models/review";

export type DemoReviewerSpec = {
  email: string;
  first_name: string;
  last_name: string;
};

export type DemoReviewSpec = {
  reviewerEmail: string;
  productHandle: string;
  rating: number;
  title: string | null;
  body: string;
  language: "en" | "el" | "de" | "fr";
  status: ReviewStatus;
  featured: boolean;
};

/**
 * 12 deterministic demo customers used to seed realistic verified-purchase reviews.
 * Each reviewer gets one real demo order holding every product they review (`metadata.demo: true`).
 */
export const DEMO_REVIEWERS: readonly DemoReviewerSpec[] = [
  { email: "demo-reviewer-01@shopblok.test", first_name: "Elena", last_name: "Katsou" },
  { email: "demo-reviewer-02@shopblok.test", first_name: "Lukas", last_name: "Weber" },
  { email: "demo-reviewer-03@shopblok.test", first_name: "Camille", last_name: "Laurent" },
  { email: "demo-reviewer-04@shopblok.test", first_name: "Nikos", last_name: "Papadopoulos" },
  { email: "demo-reviewer-05@shopblok.test", first_name: "Hannah", last_name: "Becker" },
  { email: "demo-reviewer-06@shopblok.test", first_name: "Julien", last_name: "Moreau" },
  { email: "demo-reviewer-07@shopblok.test", first_name: "Sophia", last_name: "Georgiou" },
  { email: "demo-reviewer-08@shopblok.test", first_name: "Jonas", last_name: "Fischer" },
  { email: "demo-reviewer-09@shopblok.test", first_name: "Claire", last_name: "Dubois" },
  { email: "demo-reviewer-10@shopblok.test", first_name: "Marcus", last_name: "Reed" },
  { email: "demo-reviewer-11@shopblok.test", first_name: "Oliver", last_name: "Grant" },
  { email: "demo-reviewer-12@shopblok.test", first_name: "Nadia", last_name: "Benali" },
];

/**
 * Deterministic demo reviews across the 8 demo products (0 to 10 per product, across en/el/de/fr):
 * - `demo-heritage-hoodie`: 8 approved (+ 1 pending + 1 rejected) so T122 has page 2.
 * - `demo-dotted-notebook`: 0 reviews so T122 has an empty state with no AggregateRating JSON-LD.
 * - Featured approved reviews exist in all four store languages for `testimonials` (T124).
 */
export const DEMO_REVIEWS: readonly DemoReviewSpec[] = [
  // demo-heritage-hoodie: 8 approved, 1 pending, 1 rejected
  {
    reviewerEmail: "demo-reviewer-01@shopblok.test",
    productHandle: "demo-heritage-hoodie",
    rating: 5,
    title: "Warm heavyweight fleece",
    body: "Thick organic fleece with neat stitching and a hood that holds its shape after washing.",
    language: "en",
    status: "approved",
    featured: true,
  },
  {
    reviewerEmail: "demo-reviewer-02@shopblok.test",
    productHandle: "demo-heritage-hoodie",
    rating: 5,
    title: "Sehr angenehmer Stoff",
    body: "Der Hoodie sitzt locker, ist innen schön weich und behält auch nach mehreren Wäschen die Form.",
    language: "de",
    status: "approved",
    featured: true,
  },
  {
    reviewerEmail: "demo-reviewer-03@shopblok.test",
    productHandle: "demo-heritage-hoodie",
    rating: 4,
    title: "Coupe confortable",
    body: "Matière épaisse et douce pour l'hiver, taille fidèle aux mesures indiquées sur la fiche.",
    language: "fr",
    status: "approved",
    featured: false,
  },
  {
    reviewerEmail: "demo-reviewer-04@shopblok.test",
    productHandle: "demo-heritage-hoodie",
    rating: 5,
    title: "Πολύ ζεστό φούτερ",
    body: "Χοντρό ύφασμα με μαλακή εσωτερική επένδυση, ιδανικό για κρύο καιρό και καθημερινή χρήση.",
    language: "el",
    status: "approved",
    featured: false,
  },
  {
    reviewerEmail: "demo-reviewer-05@shopblok.test",
    productHandle: "demo-heritage-hoodie",
    rating: 4,
    title: "True to size fit",
    body: "Comfortable everyday weight and sturdy ribbed cuffs that do not stretch out easily.",
    language: "en",
    status: "approved",
    featured: false,
  },
  {
    reviewerEmail: "demo-reviewer-06@shopblok.test",
    productHandle: "demo-heritage-hoodie",
    rating: 5,
    title: "Great weekend layer",
    body: "Brushed interior feels soft right out of the box and pairs well with jeans or joggers.",
    language: "en",
    status: "approved",
    featured: false,
  },
  {
    reviewerEmail: "demo-reviewer-07@shopblok.test",
    productHandle: "demo-heritage-hoodie",
    rating: 4,
    title: "Gute Verarbeitung",
    body: "Saubere Nähte und ein kräftiger Stoff, der auch bei kühlem Wind angenehm warm hält.",
    language: "de",
    status: "approved",
    featured: false,
  },
  {
    reviewerEmail: "demo-reviewer-08@shopblok.test",
    productHandle: "demo-heritage-hoodie",
    rating: 3,
    title: "Slightly boxy cut",
    body: "Quality cotton fleece overall, though the shoulders run slightly wide if you prefer slim fits.",
    language: "en",
    status: "approved",
    featured: false,
  },
  {
    reviewerEmail: "demo-reviewer-09@shopblok.test",
    productHandle: "demo-heritage-hoodie",
    rating: 5,
    title: "Awaiting moderation",
    body: "Ordered a medium in navy and the brushed lining feels soft and warm straight away.",
    language: "en",
    status: "pending",
    featured: false,
  },
  {
    reviewerEmail: "demo-reviewer-10@shopblok.test",
    productHandle: "demo-heritage-hoodie",
    rating: 2,
    title: "Μη εγκεκριμένο σχόλιο",
    body: "Παράδειγμα αξιολόγησης που απορρίφθηκε κατά τον έλεγχο από την ομάδα διαχείρισης.",
    language: "el",
    status: "rejected",
    featured: false,
  },

  // demo-classic-tee: 5 approved
  {
    reviewerEmail: "demo-reviewer-01@shopblok.test",
    productHandle: "demo-classic-tee",
    rating: 5,
    title: "Εξαιρετικό βαμβάκι",
    body: "Απαλό οργανικό βαμβάκι που αναπνέει καλά και δεν χάνει το σχήμα του στο πλύσιμο.",
    language: "el",
    status: "approved",
    featured: true,
  },
  {
    reviewerEmail: "demo-reviewer-03@shopblok.test",
    productHandle: "demo-classic-tee",
    rating: 5,
    title: "Essentiel parfait",
    body: "Coton biologique très agréable sur la peau, col rond qui reste bien en place toute la journée.",
    language: "fr",
    status: "approved",
    featured: true,
  },
  {
    reviewerEmail: "demo-reviewer-02@shopblok.test",
    productHandle: "demo-classic-tee",
    rating: 4,
    title: "Solides Basic-Shirt",
    body: "Angenehmer Griff und gute Länge, eignet sich hervorragend für den Alltag im Sommer.",
    language: "de",
    status: "approved",
    featured: false,
  },
  {
    reviewerEmail: "demo-reviewer-10@shopblok.test",
    productHandle: "demo-classic-tee",
    rating: 5,
    title: "Soft everyday staple",
    body: "The collar keeps its shape and the fabric weight feels substantial without being heavy.",
    language: "en",
    status: "approved",
    featured: false,
  },
  {
    reviewerEmail: "demo-reviewer-11@shopblok.test",
    productHandle: "demo-classic-tee",
    rating: 4,
    title: "Clean neckline",
    body: "Washes cleanly with minimal shrinkage and works nicely on its own or under a hoodie.",
    language: "en",
    status: "approved",
    featured: false,
  },

  // demo-everyday-joggers: 3 approved
  {
    reviewerEmail: "demo-reviewer-11@shopblok.test",
    productHandle: "demo-everyday-joggers",
    rating: 5,
    title: "Tapered and comfortable",
    body: "Deep pockets, soft elastic waistband, and a clean tapered leg for travel or home.",
    language: "en",
    status: "approved",
    featured: true,
  },
  {
    reviewerEmail: "demo-reviewer-04@shopblok.test",
    productHandle: "demo-everyday-joggers",
    rating: 4,
    title: "Άνετη εφαρμογή",
    body: "Μαλακό ύφασμα και πρακτικές τσέπες για καθημερινές μετακινήσεις και ξεκούραση.",
    language: "el",
    status: "approved",
    featured: false,
  },
  {
    reviewerEmail: "demo-reviewer-05@shopblok.test",
    productHandle: "demo-everyday-joggers",
    rating: 4,
    title: "Bequemer Schnitt",
    body: "Der elastische Bund drückt nicht und das Material fühlt sich wertig und weich an.",
    language: "de",
    status: "approved",
    featured: false,
  },

  // demo-linen-shorts: 2 approved
  {
    reviewerEmail: "demo-reviewer-06@shopblok.test",
    productHandle: "demo-linen-shorts",
    rating: 5,
    title: "Léger pour l'été",
    body: "Lin respirant très agréable par forte chaleur, coupe soignée pour les vacances.",
    language: "fr",
    status: "approved",
    featured: true,
  },
  {
    reviewerEmail: "demo-reviewer-12@shopblok.test",
    productHandle: "demo-linen-shorts",
    rating: 4,
    title: "Breezy linen",
    body: "Light fabric that dries fast in warm weather and holds a crisp drape all afternoon.",
    language: "en",
    status: "approved",
    featured: false,
  },

  // demo-canvas-cap: 2 approved
  {
    reviewerEmail: "demo-reviewer-08@shopblok.test",
    productHandle: "demo-canvas-cap",
    rating: 5,
    title: "Robuste Verarbeitung",
    body: "Schöner gewaschener Canvas-Stoff mit stabilem Riemen auf der Rückseite.",
    language: "de",
    status: "approved",
    featured: true,
  },
  {
    reviewerEmail: "demo-reviewer-12@shopblok.test",
    productHandle: "demo-canvas-cap",
    rating: 4,
    title: "Easy adjustable strap",
    body: "Washed canvas softens quickly and fits comfortably without pressing on the forehead.",
    language: "en",
    status: "approved",
    featured: false,
  },

  // demo-tote-bag: 1 approved, 1 pending
  {
    reviewerEmail: "demo-reviewer-07@shopblok.test",
    productHandle: "demo-tote-bag",
    rating: 5,
    title: "Ανθεκτική για ψώνια",
    body: "Χοντρό βαμβακερό ύφασμα που αντέχει βάρος και διπλώνει εύκολα μέσα στην τσάντα.",
    language: "el",
    status: "approved",
    featured: true,
  },
  {
    reviewerEmail: "demo-reviewer-02@shopblok.test",
    productHandle: "demo-tote-bag",
    rating: 4,
    title: "Wartet auf Freigabe",
    body: "Stabile Nähte an den Henkeln und ausreichend Platz für den täglichen Einkauf.",
    language: "de",
    status: "pending",
    featured: false,
  },

  // demo-ceramic-mug: 1 approved, 1 rejected
  {
    reviewerEmail: "demo-reviewer-09@shopblok.test",
    productHandle: "demo-ceramic-mug",
    rating: 5,
    title: "Nice glaze finish",
    body: "Balanced handle and thick ceramic walls that keep morning coffee warm for longer.",
    language: "en",
    status: "approved",
    featured: false,
  },
  {
    reviewerEmail: "demo-reviewer-03@shopblok.test",
    productHandle: "demo-ceramic-mug",
    rating: 1,
    title: "Avis refusé",
    body: "Exemple d'avis rejeté lors de la modération pour vérifier le filtrage côté boutique.",
    language: "fr",
    status: "rejected",
    featured: false,
  },
];
