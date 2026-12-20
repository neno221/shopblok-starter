// The English catalog (D43): it defines every key, and `Messages` is its shape, so the other three
// catalogs are type-checked against it. Messages are ICU MessageFormat (`{count, plural, one {# item}
// other {# items}}`), the syntax next-intl (M3) and Payload's `ui-strings` (T62) read; format one
// with `formatMessage`. A component takes its strings as props (D30), from `molecules.cartLineItem`
// and the like; `messages.test.ts` checks that every locale has every key with English's arguments.

export const en = {
  atoms: {
    spinner: { loading: "Loading" },
    chip: { remove: "Remove" },
    link: { newTab: "Opens in a new tab" },
    price: { sale: "Sale price", original: "Original price" },
    rating: { label: "{value} out of {max}" },
    ratingInput: {
      legend: "Rating",
      star: "{stars, plural, one {# star} other {# stars}}",
    },
    quantityStepper: {
      label: "Quantity",
      decrease: "Decrease quantity",
      increase: "Increase quantity",
    },
    stock: {
      inStock: "In stock",
      low: "{count, plural, other {Only # left}}",
      outOfStock: "Out of stock",
    },
    variant: { unavailable: "Unavailable" },
    payment: {
      visa: "Visa",
      mastercard: "Mastercard",
      americanexpress: "American Express",
      applepay: "Apple Pay",
      googlepay: "Google Pay",
      revolut: "Revolut",
      paypal: "PayPal",
      klarna: "Klarna",
      // A saved card of a brand with no mark (Discover, JCB…): "Card ending in 1117".
      card: "Card",
    },
  },
  // What the root layouts' Providers draw (D47): the toasts' region and their close button.
  primitives: { toast: { region: "Notifications", close: "Close notification" } },
  // Filled by M2's component tasks (T32 to T39), each with its components' strings.
  molecules: {
    variantSelector: {
      chosen: "{option}: {value}",
      unavailable: "Unavailable",
    },
    ratingSummary: {
      rating: "{value} out of {max}",
      count:
        "{count, plural, =0 {No reviews yet} one {Based on # review} other {Based on # reviews}}",
      distribution: "Ratings by number of stars",
      row: "{stars, plural, one {# star} other {# stars}}, {count, plural, one {# review} other {# reviews}}",
    },
    reviewItem: {
      rating: "Rated {value} out of {max}",
      verified: "Verified purchase",
      writtenIn: "Written in {language}",
    },
    mediaFigure: {
      credit: "Photo: {credit}",
    },
    priceBlock: {
      sale: "Sale price",
      original: "Original price",
      from: "From {price}",
      taxIncluded: "Tax included",
      taxExcluded: "Tax excluded",
    },
    productCard: {
      soldOut: "Sold out",
      badges: { sale: "Sale", new: "New", bestseller: "Bestseller" },
      rating: "{average} out of 5, {count, plural, one {# review} other {# reviews}}",
      ratingCount: "({count, number})",
      swatches: "Colors",
      swatchUnavailable: "Unavailable",
      swatchesMore: "{count, plural, one {# more color} other {# more colors}}",
      moreCount: "+{count, number}",
      quickAdd: {
        add: "Add to cart",
        chooseOptions: "Choose options",
        adding: "Adding to cart…",
        added: "Added to cart",
        error: "Could not add to cart. Please try again.",
        forProduct: ", {title}",
      },
    },
    // T33: discovery and the site-wide molecules (each filled by the task's component).
    searchField: {
      // The field's name and its landmark's, and the same words as its placeholder.
      label: "Search products",
      placeholder: "Search products",
      submit: "Search",
      clear: "Clear search",
    },
    breadcrumbs: {
      label: "Breadcrumb",
      // Read out where the middle of a long trail is left out on a narrow screen.
      more: "Levels in between",
    },
    pagination: {
      label: "Pagination",
      previous: "Previous",
      next: "Next",
      more: "More pages",
      // A page link's name, and the current page's (which also says how many there are).
      page: "Page {page, number}",
      current: "Page {page, number} of {pageCount, number}",
    },
    sortSelect: {
      label: "Sort by",
      apply: "Apply",
      // The words of the sort options. The component does not read them: a listing's resolver
      // builds `SortState.options` from them (the contract holds each option's label).
      options: {
        relevance: "Relevance",
        newest: "Newest",
        priceAsc: "Price: low to high",
        priceDesc: "Price: high to low",
      },
    },
    filterGroup: {
      // An option's count, read out after its name ("Black, 8 products"); the digits are drawn apart.
      products: "{count, plural, one {# product} other {# products}}",
      showMore: "Show {count} more",
      showFewer: "Show fewer",
      // The price range's two fields and its two slider thumbs.
      minimum: "Minimum price",
      maximum: "Maximum price",
      bounds: "Prices from {min} to {max}",
    },
    activeFilterChips: {
      // The list's name: how many filters are applied.
      label: "{count, plural, one {# active filter} other {# active filters}}",
      // A chip's text ("Color: Black"); `{filter}` in `remove` is that text.
      chip: "{group}: {label}",
      remove: "Remove {filter}",
      clearAll: "Clear all",
      clearAllLabel: "Clear all filters",
    },
    emptyState: {},
    marketSwitcher: {
      // The trigger's name: the current market in the words of its three parts.
      trigger: "Country and language: {country}, {language}, {currency}",
      title: "Country and language",
      description:
        "Your country sets the currency, prices and delivery. Your language sets the words on the page.",
      close: "Close",
      list: "Countries and languages",
      // A language link's name: the language in its own words (the visible text), then its country.
      option: "{language}, {country}",
    },
    newsletterForm: {
      title: "Join our newsletter",
      description: "New arrivals, offers and stories, once a month. No spam.",
      emailLabel: "Email address",
      submit: "Subscribe",
      sending: "Subscribing…",
      // `{privacy}` is where the link goes; its text is `privacyLink`.
      consent: "By subscribing you agree to our {privacy}. You can unsubscribe at any time.",
      privacyLink: "privacy policy",
      done: "Thank you. Check your inbox: we sent you a link to confirm your subscription.",
      error: "We could not subscribe this address. Check it and try again.",
      // M7 D142, D143 (T108): a rate limit's refusal, Turnstile's, and the no-script note.
      tooMany:
        "Too many attempts. Try again in {minutes, plural, one {# minute} other {# minutes}}.",
      challenge: "We could not confirm that you are not a robot. Please try again.",
      noScript: "Without JavaScript, this form can be sent once an hour.",
    },
    accordionItem: {},
    toast: {
      // The kind of a toast, in words, beside its icon: colour and a drawing are not the only sign.
      kinds: { success: "Success", error: "Error", info: "Information" },
      close: "Close notification",
    },
    copyCodeChip: {
      copy: "Copy",
      label: "Copy code {code}",
      copied: "Copied",
      fallback: "Select the code and copy it",
    },
    countdownTimer: {
      label: "Offer ends {date}",
      ended: "This offer has ended",
    },
    // T34: cart, checkout and account.
    cartLineItem: {
      // A chosen option beside its value; `named` is the line as its controls are named after it
      // (the product, and which of it when it has options: a cart can hold one product twice).
      option: "{option}: {value}",
      named: "{title} ({options})",
      quantity: "Quantity, {line}",
      decrease: "Decrease quantity, {line}",
      increase: "Increase quantity, {line}",
      // The button of the quantity form that shows when there is no script to send it by itself.
      update: "Update",
      updateLabel: "Update quantity, {line}",
      remove: "Remove {line}",
      // `{price}` is where the amount goes: some languages put the word before it.
      unitPrice: "{price} each",
      unitPriceLabel: "Unit price",
      lineTotalLabel: "Line total",
      sale: "Sale price",
      original: "Original price",
      updating: "Updating…",
      stock: {
        low: "{count, plural, other {Only # left}}",
        lowNoCount: "Low stock",
        out: "Out of stock",
      },
    },
    promoCodeField: {
      toggle: "Add a promotion code",
      label: "Promotion code",
      apply: "Apply",
      applying: "Applying…",
      removing: "Removing…",
      // The list of codes applied, and what one takes off ("Saves $5.00").
      appliedList: "Applied promotion codes",
      saves: "Saves {amount}",
      remove: "Remove promotion code {code}",
      applied: "Promotion code {code} applied.",
      removed: "Promotion code {code} removed.",
      errors: {
        invalid: "This code is not valid. Check it and try again.",
        expired: "This code has expired.",
        notApplicable: "This code does not apply to your cart.",
        alreadyApplied: "This code is already applied.",
        failed: "We could not apply this code. Please try again.",
      },
    },
    freeShippingProgress: {
      // `{amount}` is what is left to spend, formatted as money.
      remaining: "Add {amount} more for free shipping",
      reached: "You get free shipping",
    },
    addressCard: {
      defaultShipping: "Default shipping",
      defaultBilling: "Default billing",
      phone: "Phone {phone}",
      edit: "Edit",
      // The visible word comes first in each name (WCAG 2.5.3), then which address.
      editLabel: "Edit the address of {name}, {city}",
      remove: "Remove",
      removeLabel: "Remove the address of {name}, {city}",
      removing: "Removing…",
      removingLabel: "Removing the address of {name}, {city}",
    },
    addressForm: {
      // The form's name (a landmark): which address it is for.
      label: { shipping: "Shipping address", billing: "Billing address", address: "Address" },
      requiredNote: "All fields are required unless marked optional.",
      // After the label of a field that may stay empty (WCAG 3.3.2).
      optional: "(optional)",
      countryLabel: "Country or region",
      // Said once when the country changes and the fields change with it (WCAG 4.1.3).
      fieldsUpdated: "The address fields now follow the format for {country}.",
      // Under the postal code, so the shopper knows the shape before typing.
      example: "For example: {example}",
      // A field's name, by what the country calls it: Google's name types (D48).
      labels: {
        firstName: "First name",
        lastName: "Last name",
        company: "Company",
        address1: "Address",
        address2: "Apartment, suite, etc.",
        phone: "Phone",
        city: { city: "City", district: "District", post_town: "Town or city", suburb: "Suburb" },
        province: {
          area: "Area",
          county: "County",
          department: "Department",
          district: "District",
          do_si: "Province or city",
          emirate: "Emirate",
          island: "Island",
          oblast: "Oblast",
          parish: "Parish",
          prefecture: "Prefecture",
          province: "Province",
          region: "Region",
          state: "State",
        },
        postalCode: { postal: "Postal code", zip: "ZIP code", pin: "PIN code", eircode: "Eircode" },
      },
      errors: {
        required: "{field} is required.",
        invalid: "{field} is not valid. Check it and try again.",
        pattern: "{field} is not in the right format.",
        // A postal code that does not match its country's pattern, with an example that does.
        postalCode: {
          postal: "Enter a postal code like {example}.",
          zip: "Enter a ZIP code like {example}.",
          pin: "Enter a PIN code like {example}.",
          eircode: "Enter an Eircode like {example}.",
        },
      },
      // The form's own status line, said politely.
      summary:
        "{count, plural, one {# field needs your attention.} other {# fields need your attention.}}",
      error: "We could not save this address. Check the details and try again.",
      submit: "Save address",
      saving: "Saving…",
    },
    shippingOptionCard: {
      free: "Free",
      // Business days to delivery: a range (the plural follows the upper number), one number when the
      // two are the same, and "same day" for 0 to 0.
      estimate:
        "{maxDays, plural, one {{minDays, number}–# business day} other {{minDays, number}–# business days}}",
      estimateExact: "{days, plural, one {# business day} other {# business days}}",
      sameDay: "Same day",
      pickup: "Collect from {location}",
      unavailable: "Not available for this order",
    },
    paymentMethodCard: {
      // Read out (not drawn: the marks are) when the name does not say which brands the method takes.
      accepts: "Accepts {brands}",
      // Under a method that sends the customer to the provider's page.
      redirect: "You will be redirected to {name} to complete your payment.",
    },
    savedPaymentMethodCard: {
      // The card in words: the brand's name (`atoms.payment`) and the last four digits.
      card: "{brand} ending in {last4}",
      default: "Default",
      // `date` is month and year (08/2028).
      expires: "Expires {date}",
      expired: "Expired {date}",
      holder: "Cardholder: {name}",
      // The button's text, and its name (which says which card).
      remove: "Remove",
      removeNamed: "Remove {card}",
      // The confirmation: an alert dialog.
      confirmTitle: "Remove this payment method?",
      confirmText: "{card} will be removed from your saved payment methods.",
      cancel: "Cancel",
      confirm: "Remove",
      removing: "Removing…",
      error: "We could not remove this payment method. Please try again.",
    },
    orderSummaryRow: {
      // The label of each kind of row.
      subtotal: "Subtotal",
      discount: "Discount",
      shipping: "Shipping",
      tax: "Taxes",
      total: "Total",
      // A row's label with what it is for beside it: the promotion code of a discount.
      withDetail: "{label} ({detail})",
      // Shipping that costs nothing, and an amount that is not known yet (the next step works it out).
      free: "Free",
      pending: "Calculated at the next step",
    },
    stepper: {
      // The default name of the list of steps; a flow that is not checkout passes its own.
      label: "Checkout steps",
      // Read out before the current step's name, with its place in the flow (not drawn).
      position: "Step {step} of {count}:",
      // Read out after the name of a step that is done (not drawn: the check mark is).
      completed: ", completed",
    },
    shippingEstimator: {
      title: "Estimate shipping",
      description: "Enter your country and postal code to see delivery options and prices.",
      country: "Country",
      countryPlaceholder: "Select a country",
      postalCode: "Postal code",
      submit: "Show delivery options",
      // The list's name, and what is said when nothing ships to the place.
      results: "Delivery options for {postalCode}, {country}",
      none: "We cannot deliver to {postalCode}, {country} right now. Try another postal code or country.",
      free: "Free",
      // The time a delivery takes, in business days: a range, or one number (0 is the same day).
      estimateRange:
        "{minDays, number}–{maxDays, plural, one {# business day} other {# business days}}",
      estimateExact: "{days, plural, =0 {Same day} one {# business day} other {# business days}}",
      pickupAt: "Collect from {location}",
      errors: {
        postalCode: "Enter a valid postal code for this country.",
        failed: "We could not get delivery options. Please try again.",
      },
    },
    verificationNotice: {
      title: "Check your email",
      // `{email}` is drawn in bold.
      sent: "We sent a link to {email}. Open it to verify your address.",
      spam: "Nothing in your inbox? Check your spam folder.",
      resend: "Send a new link",
      sending: "Sending…",
      // `{time}` is the seconds left, written by Intl ("42 sec"); it ticks down in the browser.
      cooldown: "You can ask for a new link in {time}.",
      // Said once, politely, when the wait is over.
      ready: "You can ask for a new link now.",
      resent: "We sent a new link.",
      error: "We could not send the email. Please try again.",
    },
    compareToggle: {
      add: "Compare",
      comparing: "In comparison",
      addLabel: "Compare {title}",
      removeLabel: "Remove {title} from compare",
      added: "Added to compare ({count, number} of {max, number})",
      removed: "Removed from compare",
      full: "Compare list is full ({max, number} max)",
    },
    wishlistToggle: {
      save: "Save to wishlist",
      saved: "Saved",
      saveLabel: "Save {title} to wishlist",
      removeLabel: "Remove {title} from wishlist",
      added: "Saved to wishlist",
      removed: "Removed from wishlist",
      busy: "Updating wishlist…",
      full: "Wishlist is full ({max, number} max)",
      error: "Could not update wishlist",
    },
    formErrorSummary: {
      heading: "Please fix the following:",
    },
    turnstile: {
      verifying: "Verifying your request…",
      interactive: "Please complete the security check below.",
    },
  },
  // T35: navigation and the headers. A component takes its part (`organisms.megaMenu`) as `copy`.
  organisms: {
    announcementBar: {
      // The bar's landmark and, when it shows several messages in turn, its controls.
      region: "Announcements",
      pause: "Pause announcements",
      play: "Play announcements",
      previous: "Previous announcement",
      next: "Next announcement",
      // Which message is shown, for a reader who does not see it change.
      position: "{current} of {total}",
      dismiss: "Close announcements",
    },
    megaMenu: {
      // The first link of a panel whose label goes somewhere too.
      shopAll: "Shop all {label}",
      featured: "Featured",
    },
    mobileNavDrawer: {
      open: "Menu",
      title: "Menu",
      close: "Close menu",
      // The button that goes up a level, named by the level it goes back to.
      back: "Back to {label}",
      shopAll: "Shop all {label}",
      account: "Your account",
    },
    marketSuggestionBanner: {
      region: "Store suggestion",
      // {country} and {currency} are the suggested store's; {current} is the country the page is in.
      message:
        "It looks like you're in {country}. Its store has prices in {currency} and delivers locally.",
      go: "Go to the {country} store",
      stay: "Stay in the {current} store",
    },
    header: {
      skipToContent: "Skip to content",
      // The logo's link.
      home: "{store}, home",
      // The navigation landmark's name: a screen reader adds "navigation".
      navigation: "Main",
      search: "Search",
      account: "Account",
      wishlist: "Wishlist",
      wishlistItems: "{count, plural, =0 {empty} one {# item} other {# items}}",
      wishlistOverflow: "{max}+",
      cart: "Cart",
      // What the cart holds, after its name ("Cart 3 items"): only once the browser knows it (D44).
      cartItems: "{count, plural, =0 {empty} one {# item} other {# items}}",
      // The badge of a cart with more items than it has room for.
      cartOverflow: "{max}+",
    },
    // T36: the footers, cookie consent and the loading skeletons.
    footer: {
      // The logo's or the wordmark's link.
      home: "{store}, home",
      // The landmark of the columns of links: a screen reader adds "navigation".
      navigation: "Footer",
      // The legal links' landmark, when they are a list of their own.
      legal: "Legal",
      // The heading over the social links, and each link's name: the network's own name.
      social: "Follow us",
      socialLink: "{store} on {network}",
      // The list of the payment marks.
      payment: "Ways to pay",
      // Read after a link that opens another site in a new tab.
      newTab: "Opens in a new tab",
      // M6 D123: the last of the legal links; it opens the cookie dialog with the choice as made.
      cookieSettings: "Cookie settings",
    },
    cookieConsent: {
      // The banner's landmark.
      region: "Cookie consent",
      title: "Cookies on this store",
      // `{policy}` is where the link goes; its text is `policyLink`.
      message:
        "We use necessary cookies to make the store work. With your permission we also use analytics cookies to see how the store is used, and marketing cookies to show you offers that match your interests. Read our {policy}.",
      policyLink: "cookie policy",
      acceptAll: "Accept all",
      rejectAll: "Reject all",
      choose: "Choose cookies",
      // The dialog "choose" opens.
      dialogTitle: "Cookie preferences",
      dialogDescription:
        "Choose which cookies we may use. Nothing is switched on until you save, and you can change your choice at any time under “Cookie settings” at the foot of every page.",
      necessary: "Necessary",
      necessaryDescription:
        "Keep the store working: they remember your cart, your sign-in, your country and language, and this choice.",
      // The necessary category's switch, which is on and cannot change.
      alwaysOn: "Always on",
      analytics: "Analytics",
      analyticsDescription: "Count visits and show us how the store is used, so we can improve it.",
      marketing: "Marketing",
      marketingDescription: "Show you offers that match your interests, here and on other sites.",
      save: "Save my choices",
      // M7 D145 (T109): the policy page's "Cookie settings" form without scripts, once saved.
      saved: "Your cookie choices are saved.",
      close: "Close",
    },
    loadingSkeleton: {
      // The busy region's name, for each layout.
      productGrid: "Loading products",
      productPage: "Loading the product",
      cart: "Loading your cart",
      accountList: "Loading your account",
    },
    // T37: the listing organisms.
    searchOverlay: {
      // The button that opens the overlay, and the dialog's name.
      open: "Search",
      title: "Search the store",
      // The field's name, and the same words as its placeholder.
      label: "Search products",
      placeholder: "Search products",
      close: "Close search",
      recent: "Recent searches",
      clearRecent: "Clear recent searches",
      products: "Products",
      categories: "Categories",
      suggestions: "Suggestions",
      // The form's submit: the search page with every result.
      seeAll: "{count, plural, one {See # result} other {See all # results}}",
      // Announced politely as the results change (WCAG 4.1.3).
      loading: "Searching…",
      status: "{count, plural, =0 {No results} one {# result} other {# results}}",
      noResults: "No results for “{query}”",
      noResultsHint: "Check the spelling, or try a more general word.",
    },
    filterSidebar: {
      // The form's heading and name.
      title: "Filters",
      apply: "Apply filters",
    },
    filterDrawer: {
      // The button that opens the drawer, and how many filters are chosen, read after it.
      open: "Filters",
      chosen: "{count, plural, one {# filter chosen} other {# filters chosen}}",
      title: "Filters",
      close: "Close filters",
      show: "{count, plural, =0 {Apply filters} one {Show # result} other {Show # results}}",
      clear: "Clear all",
    },
    productToolbar: {
      count: "{count, plural, =0 {No products} one {# product} other {# products}}",
      // The grid or list toggle's name, and its two buttons.
      view: "View",
      grid: "Grid",
      list: "List",
    },
    productGrid: {
      // The list of products' name.
      label: "Products",
    },
    productCarousel: {
      // What a screen reader calls the carousel and each slide (`aria-roledescription`).
      carousel: "carousel",
      slide: "slide",
      previous: "Previous products",
      next: "Next products",
      // A slide's name, and what is announced when the carousel moves.
      position: "{index, number} of {count, number}",
      showing: "Showing {from, number} to {to, number} of {count, number}",
    },
    compareTray: {
      region: "Compare products",
      count: "{count, plural, other {# of {max, number} chosen}}",
      remove: "Remove {title}",
      clear: "Remove all",
      compare: "Compare",
      // Shown while too few products are chosen; the compare link waits for them.
      needMore:
        "{count, plural, one {Choose # more product to compare} other {Choose # more products to compare}}",
    },
    // T38: the product page.
    productGallery: {
      // The gallery's name, and each picture's place in it (a thumbnail's name, a slide's name).
      label: "Images of {title}",
      position: "Image {index, number} of {count, number}",
      // What a screen reader calls the phone's carousel and each slide (`aria-roledescription`).
      carousel: "carousel",
      slide: "slide",
      previous: "Previous image",
      next: "Next image",
      // The button over the main picture, and the dialog it opens with the large picture.
      zoom: "Enlarge image",
      zoomTitle: "{title}, enlarged",
      close: "Close",
    },
    buyBox: {
      // The link to the reviews, beside the stars.
      reviews: "{count, plural, one {# review} other {# reviews}}",
      add: "Add to cart",
      adding: "Adding to cart…",
      added: "Added to cart",
      error: "Could not add to cart. Please try again.",
      soldOut: "Sold out",
      // Beside the button while an option is not chosen; `options` is a list ("Colour and Size").
      choose: "Choose {options} to add it to the cart",
      // The name of the short notes under the button.
      notes: "Delivery and returns",
    },
    mobileStickyAtc: {
      region: "Buy this product",
      add: "Add to cart",
      soldOut: "Sold out",
      // While an option is not chosen: a link up to the buy box's options.
      choose: "Choose options",
    },
    productInfoAccordions: {
      label: "Product information",
    },
    reviewsSection: {
      title: "Reviews",
      write: "Write a review",
      empty: "No reviews yet",
      emptyHint: "Be the first to review this product.",
      // The list's name, and which reviews this page shows.
      list: "Reviews",
      showing:
        "{count, plural, one {Showing # review} other {Showing {from, number} to {to, number} of # reviews}}",
      policyNotice:
        "Only customers who bought this product here can review it, and our team checks every review before it is published.",
      policyLink: "How we check reviews",
    },
    reviewForm: {
      ratingLabel: "Overall rating",
      titleLabel: "Review title",
      optional: "(optional)",
      titleHint: "Up to {max, number} characters.",
      bodyLabel: "Your review",
      bodyHint: "{min, number} to {max, number} characters.",
      submit: "Submit review",
      submitting: "Submitting…",
      noScript: "Without JavaScript, this form can be sent once an hour.",
      errors: {
        ratingRequired: "Choose a rating from 1 to 5 stars.",
        titleTooLong: "Use at most {max, number} characters.",
        bodyRequired: "Write your review.",
        bodyTooShort: "Use at least {min, number} characters.",
        bodyTooLong: "Use at most {max, number} characters.",
        invalid: "{field} is not valid.",
      },
      formErrors: {
        "not-bought": "Only customers who bought this product can review it.",
        duplicate: "You have already reviewed this product.",
        rejected: "Your review could not be saved. Check what you entered and try again.",
        unavailable: "The store could not be reached. Please try again in a moment.",
        unauthorized: "Your session has ended. Sign in again.",
        "too-many":
          "Too many attempts. Try again in {minutes, plural, one {# minute} other {# minutes}}.",
        challenge: "We could not confirm that you are not a robot. Please try again.",
      },
    },
    quickViewDialog: {
      // The button on a card, and its name, which says which product (it contains the button's words).
      open: "Quick view",
      openLabel: "Quick view: {title}",
      close: "Close",
      details: "View full details",
    },
    sizeGuideDialog: {
      open: "Size guide",
      title: "Size guide",
      close: "Close",
      // The units toggle: its name and its two buttons.
      units: "Units",
      centimetres: "Centimeters",
      inches: "Inches",
      // The table's caption in each unit, and its first column's heading.
      captionCm: "Measurements in centimeters",
      captionIn: "Measurements in inches",
      size: "Size",
    },
    // T39: the cart, checkout and account organisms.
    cartDrawer: {
      // The button that opens the drawer, and what the cart holds after its name ("Cart 3 items").
      open: "Cart",
      items: "{count, plural, =0 {empty} one {# item} other {# items}}",
      overflow: "{max}+",
      title: "Your cart",
      // Beside the title.
      count: "{count, plural, one {# item} other {# items}}",
      close: "Close cart",
      // The list of lines, and the summary's name.
      lines: "Items in your cart",
      summary: "Cart summary",
      note: "Shipping and taxes are calculated at checkout.",
      checkout: "Checkout",
      viewCart: "View cart",
      emptyTitle: "Your cart is empty",
      emptyText: "Add something you like and it will wait for you here.",
      continue: "Continue shopping",
      // T85: the `drawer-picks` mini cart's products to add under the lines, each its own form.
      picksTitle: "You may also like",
      pickAdd: "Add",
      pickAddLabel: "Add {product} to your cart",
      pickChoice: "Options for {product}",
      removed: "Removed {title} from your cart.",
      error: "We could not update your cart. Please try again.",
    },
    quickCartDropdown: {
      open: "Cart",
      items: "{count, plural, =0 {empty} one {# item} other {# items}}",
      overflow: "{max}+",
      title: "Added to your cart",
      close: "Close",
      // A chosen option beside its value, and the quantity of the line now.
      option: "{option}: {value}",
      quantity: "Quantity: {count, number}",
      subtotal: "{count, plural, one {Subtotal (# item)} other {Subtotal (# items)}}",
      viewCart: "View cart",
      checkout: "Checkout",
      // Said once, politely, when the dropdown opens on a new line.
      announce: "Added to your cart: {title}",
    },
    checkoutSteps: {
      title: "Checkout",
    },
    orderSummary: {
      title: "Order summary",
      // The list of lines, and the toggle that shows it below the wide layout.
      items: "Items in your order",
      show: "Show order summary",
      hide: "Hide order summary",
      count: "{count, plural, one {# item} other {# items}}",
      option: "{option}: {value}",
      quantity: "Quantity: {count, number}",
      lineTotal: "Line total",
      writeReview: "Write a review",
    },
    paymentStep: {
      legend: "Payment",
      // The groups' names when the customer has saved cards.
      saved: "Your saved cards",
      methods: "Other ways to pay",
      card: "{brand} ending in {last4}",
      expires: "Expires {date}",
      expired: "Expired {date}",
      default: "Default",
      // The box Stripe's Payment Element goes in (M6), shown while a card is chosen.
      details: "Card details",
      save: "Save this card for next time",
      // The provider's way to pay (M6 T100: Stripe's Payment Element, which shows the methods the
      // shop switched on: cards, wallets, Revolut Pay).
      stripeName: "Pay online",
      // Where the Payment Element goes, without scripts: Stripe cannot take a payment there.
      noScript: "Paying online needs JavaScript. Turn it on in your browser to pay here.",
      // The system payment (Medusa's pp_system_default), when the region has no provider.
      systemName: "Pay later",
      systemText: "Place your order now; the store will tell you how to pay.",
      submit: "Continue to review",
      submitting: "Saving…",
      loadingWait: "Payment form is still loading. Please wait a moment.",
      errors: {
        // A payment Stripe refused, with Stripe's own reason (already in the market's language).
        declined: "Your payment did not go through: {reason}",
        unpaid: "Your payment did not go through. Please try again or choose another way to pay.",
        required: "Choose how you would like to pay.",
        failed: "We could not save your payment choice. Please try again.",
      },
    },
    expressCheckout: {
      title: "Express checkout",
      errors: {
        address: "The wallet's address cannot be used here. Choose another one.",
        changed: "The total has changed. Check it in the wallet and pay again.",
        failed: "The express payment did not go through. Please try again.",
        declined: "Your express payment was declined. Please try again.",
        unpaid: "Your express payment did not go through. Please try again.",
        rejected: "The order could not be placed. Please check the product and try again.",
        tooMany:
          "Too many express checkout attempts. Try again in {minutes, plural, one {# minute} other {# minutes}}.",
      },
    },
    accountNav: {
      label: "Account",
      signOut: "Sign out",
    },
    orderTimeline: {
      label: "Order history",
      // The words of each event, by its kind.
      events: {
        placed: "Order placed",
        paid: "Payment received",
        fulfilled: "Packed",
        shipped: "Shipped",
        delivered: "Delivered",
        canceled: "Canceled",
        returnRequested: "Return requested",
        returned: "Returned",
      },
      latest: "Latest",
      carrier: "With {carrier}",
      tracking: "Tracking number {number}",
      // The link to the carrier's page; the tracking number follows its words for a screen reader.
      track: "Track parcel",
      newTab: "Opens in a new tab",
    },
    orderTable: {
      caption: "Your orders",
      order: "Order",
      date: "Date",
      status: "Status",
      items: "Items",
      total: "Total",
      details: "Details",
      number: "#{number}",
      title: "Order #{number}",
      itemCount: "{count, plural, one {# item} other {# items}}",
      // The link to an order's page, and its name, which says which order.
      view: "View",
      viewLabel: "View order #{number}",
      statuses: {
        placed: "Placed",
        paid: "Paid",
        fulfilled: "Packed",
        shipped: "Shipped",
        delivered: "Delivered",
        canceled: "Canceled",
        returnRequested: "Return requested",
        returned: "Returned",
      },
      emptyTitle: "No orders yet",
      emptyText: "When you place an order, it will be listed here.",
      emptyAction: "Start shopping",
    },
    addressBook: {
      list: "Saved addresses",
      add: "Add a new address",
      // The button on an address that is not the default, and its name (the visible words first).
      makeDefault: "Set as default",
      makeDefaultLabel: "Set as default: {name}, {city}",
      saving: "Saving…",
      emptyTitle: "No saved addresses",
      emptyText: "Save an address to check out faster.",
    },
    paymentMethodsManager: {
      list: "Saved payment methods",
      add: "Add a payment method",
      makeDefault: "Set as default",
      makeDefaultLabel: "Set as default: {card}",
      saving: "Saving…",
      emptyTitle: "No saved payment methods",
      emptyText: "Cards you save at checkout appear here.",
    },
    returnRequestForm: {
      // The form's name.
      label: "Return items from order #{number}",
      items: "Items to return",
      option: "{option}: {value}",
      named: "{title} ({options})",
      quantity: "Quantity to return",
      available:
        "{returnable, plural, =0 {Already returned} one {You can return # of {quantity, number}} other {You can return # of {quantity, number}}}",
      reason: "Reason for the return",
      reasonPlaceholder: "Choose a reason",
      note: "Anything else we should know?",
      optional: "(optional)",
      noteHint: "Up to {max, number} characters.",
      submit: "Request return",
      submitting: "Sending…",
      errors: {
        items: "Choose at least one item to return.",
        reason: "Choose a reason for the return.",
        failed: "We could not send your request. Please try again.",
      },
      summary:
        "{count, plural, one {# field needs your attention.} other {# fields need your attention.}}",
    },
  },
  // The sections (T63, D79): the blocks' fixed words; everything else on a block is the editor's.
  sections: {
    video: {
      playLabel: "Play video",
      play: "Play video: {title}",
      provider: "Plays from {provider}, which may set cookies.",
      transcript: "Transcript",
    },
    productCollection: {
      emptyTitle: "Nothing here yet",
      emptyText: "These products are not available right now.",
      emptyAction: "Shop all products",
      // T81: the ranked collection's number, read before each product's name.
      rank: "Number {rank, number}",
      loaded: "Showing {tab}.",
    },
    // T81: the category showcase's name, when it has no heading (the circles' row that scrolls,
    // the carousel), and the carousel's buttons; the bundle list's sum of its prices.
    categoryShowcase: {
      label: "Shop by category",
      previous: "Previous categories",
      next: "Next categories",
      showing: "Showing {from, number} to {to, number} of {count, number}",
    },
    bundle: { total: "Together" },
    featuredProduct: { view: "View product" },
    promoBanner: { ends: "Offer ends {date}", close: "Close" },
    comparison: { price: "Price", missing: "Not specified", pick: "Our pick" },
    // T82: the testimonials carousel's buttons and the USP strip's name, as it scrolls on a phone.
    testimonials: {
      label: "What our customers say",
      previous: "Previous quotes",
      next: "Next quotes",
      showing: "Showing {from, number} to {to, number} of {count, number}",
      verifiedRole: "Verified purchase · {product}",
      verifiedFallback: "Verified purchase",
      policyNotice:
        "Only customers who bought this product here can review it, and our team checks every review before it is published.",
      policyLink: "How we check reviews",
    },
    uspBar: { label: "What we promise" },
    collectionSpotlight: { shop: "Shop the collection" },
    editorialList: { all: "See all posts" },
    form: {
      submit: "Send",
      sending: "Sending…",
      optional: "(optional)",
      choose: "Choose…",
      done: "Thank you. We have your message.",
      invalid: "Some answers need another look: they are marked below.",
      unavailable: "The form could not be sent just now. Try again in a moment.",
      // The spam trap's label: hidden from everyone, so a person never fills it in.
      honeypot: "Leave this field empty",
      errors: {
        required: "Fill in this field.",
        checkbox: "Tick this box to go on.",
        email: "Enter an email address, like name@example.com.",
        invalid: "Check this answer.",
      },
      // M7 D142, D143 (T108): a rate limit's refusal, Turnstile's, and the no-script note.
      tooMany:
        "Too many attempts. Try again in {minutes, plural, one {# minute} other {# minutes}}.",
      challenge: "We could not confirm that you are not a robot. Please try again.",
      noScript: "Without JavaScript, this form can be sent once an hour.",
    },
  },
  templates: {
    notFound: {
      title: "Page not found",
      body: "The page you are looking for does not exist, or it has moved.",
      home: "Back to the home page",
      search: "Search the store",
    },
    error: {
      title: "Something went wrong",
      body: "This page could not be shown just now. Try again in a moment.",
      retry: "Try again",
      home: "Back to the home page",
    },
    productDetail: {
      // The product page's headings (T49): the related products' carousel, the visitor's recently
      // viewed row, and the two information sections the page always has.
      // The breadcrumbs' first step.
      home: "Home",
      related: "You may also like",
      recentlyViewed: "Recently viewed",
      description: "Description",
      delivery: "Delivery and returns",
      reviewsPageTitle: "{title} · Reviews (page {page, number})",
      backToProduct: "Back to product",
    },
    productListing: {
      // The listing pages (T50): the breadcrumbs' first step, the store's name, the filters' group
      // names that are not content, the two empty states, and what the island announces.
      home: "Home",
      store: "All products",
      facets: {
        category: "Category",
        collection: "Collection",
        price: "Price",
        onSale: "On sale",
      },
      empty: {
        title: "No products here yet",
        text: "New products are on their way. Have a look at the rest of the store.",
        browse: "See all products",
      },
      noMatch: {
        title: "No products match these filters",
        text: "Remove a filter, or clear them all to see every product here.",
        clear: "Clear all filters",
      },
      found:
        "{count, plural, =0 {No products found} one {# product found} other {# products found}}",
      loading: "Updating the products",
      failed: {
        title: "The products could not be loaded",
        text: "Check your connection and try again.",
        retry: "Try again",
      },
    },
    home: {
      // The home page (T51): its sections' headings and links; the hero's words are the shop's
      // (`site.ts`, the seeded Home's hero block).
      categories: "Shop by category",
      newArrivals: "New arrivals",
      seeAllNew: "See all new arrivals",
      shopAll: "See all products",
    },
    searchResults: {
      // The search page (T50): its heading with a query and without one, and what it says when
      // nothing is found.
      title: "Search",
      resultsFor: "Results for “{query}”",
      empty: {
        title: "No results for “{query}”",
        text: "Check the spelling, or try a more general word.",
      },
    },
    cart: {
      // The cart page (T52): its heading with the count, its two parts' names, the way on, and what
      // it says when an action fails (the lines' and the codes' own errors are their molecules').
      title: "Your cart",
      count: "{count, plural, one {# item} other {# items}}",
      lines: "Items in your cart",
      summary: "Order summary",
      note: "Shipping and taxes are calculated at checkout.",
      checkout: "Go to checkout",
      continue: "Continue shopping",
      // T85: the `table` layout's column headers.
      table: { product: "Product", price: "Price", quantity: "Quantity", total: "Total" },
      empty: {
        title: "Your cart is empty",
        text: "Add something you like and it will wait for you here.",
      },
      errors: {
        "not-found": "That item is no longer in your cart. Here is your cart as it is now.",
        rejected: "Your cart could not be changed. The item may be sold out.",
        unavailable: "The store could not be reached. Please try again in a moment.",
        invalid: "That quantity cannot be used. Enter a number from 1 to {max}.",
      },
    },
    checkout: {
      // The checkout (T52): its three steps' names (the stepper's and each step's heading), the
      // contact step's email field, the delivery step's group, the review's parts and the order's
      // button, and what a step says when its action fails.
      steps: {
        contact: "Contact and address",
        delivery: "Delivery and payment",
        review: "Review",
      },
      contact: {
        email: "Email",
        emailHint: "We send your receipt and the order's updates here.",
        submit: "Continue to delivery",
        errors: {
          required: "Enter your email address.",
          pattern: "Enter an email address like name@example.com.",
          invalid: "Enter an email address like name@example.com.",
        },
      },
      delivery: {
        legend: "Delivery",
        required: "Choose how you would like your order delivered.",
        none: {
          title: "We cannot deliver to this address yet",
          text: "Change the address, or contact us and we will find a way.",
          back: "Change the address",
        },
      },
      review: {
        contact: "Contact",
        shipping: "Shipping address",
        delivery: "Delivery",
        payment: "Payment",
        edit: "Edit",
        // The visible word first (WCAG 2.5.3), then which part.
        editLabel: "Edit: {part}",
        place: "Place order",
        placing: "Placing your order…",
        note: "By placing your order you agree to the store's terms of sale.",
      },
      errors: {
        "not-found": "Your cart has changed. Check it, then continue.",
        rejected: "The store could not accept this step. Check what you entered and try again.",
        unavailable: "The store could not be reached. Please try again in a moment.",
        incomplete: "Complete the steps before this one first.",
      },
      empty: {
        title: "Your cart is empty",
        text: "Add something to your cart, then come back to check out.",
        continue: "Continue shopping",
      },
      // M7 D144 (T109): the cart the cookie names is a customer's, and this visitor is not signed in
      // as them (a session that expired, or another shopper on this computer).
      held: {
        title: "Sign in to continue with this cart",
        text: "This cart belongs to a customer account. Sign in to that account to see it and pay, or start a new cart.",
        signIn: "Sign in",
      },
      // T86: the `express-rail` layout's rail above the first step (Stripe's buttons since M6 T102).
      express: {
        title: "Express checkout",
        or: "Or continue below",
        address:
          "The wallet's address cannot be used here. Choose another one, or fill in the form below.",
        changed: "The total has changed. Check it in the wallet and pay again.",
        failed: "The express payment did not go through. Try again, or fill in the form below.",
      },
    },
    orderConfirmation: {
      // The receipt (T52): the thanks, the order's number and date, where updates go, its parts'
      // headings and the way back to the shop.
      title: "Thank you for your order",
      number: "Order #{number}",
      placed: "Placed on {date}",
      email: "We will send updates about your order to {email}.",
      shipping: "Shipping address",
      delivery: "Delivery",
      payment: "Payment",
      continue: "Continue shopping",
      // T86: the `statement` layout's table of lines, the `compact` card's total and its details,
      // and the `next-steps` layout's three cards (the third for a guest or for the account's owner).
      statement: {
        caption: "Items ordered",
        product: "Product",
        quantity: "Quantity",
        price: "Price",
        total: "Total",
      },
      compact: {
        total: "Total",
        details: "Order details",
      },
      nextSteps: {
        title: "What happens next",
        email: {
          title: "Check your e-mail",
          text: "The confirmation is on its way to {email}.",
        },
        delivery: {
          title: "We prepare your order",
          text: "Delivery to {city}: {method}",
          textNoCity: "Delivery: {method}",
        },
        register: {
          title: "Create an account",
          text: "Follow this order and check out faster next time.",
          action: "Create an account",
        },
        "account-order": {
          title: "Follow your order",
          text: "Your account shows where it is and what comes next.",
          action: "View the order",
        },
      },
    },
    auth: {
      // Signing in and up (T53, D64): each screen's heading and lead, the fields, the buttons, the
      // ways between the screens, and what a failed form says.
      fields: {
        email: "Email",
        password: "Password",
        newPassword: "New password",
        // Under a new password, so the shopper knows the rule before typing.
        passwordHint: "At least {min, number} characters.",
        firstName: "First name",
        lastName: "Last name",
        phone: "Phone",
        optional: "(optional)",
      },
      login: {
        title: "Sign in",
        lead: "Sign in to see your orders and check out faster.",
        submit: "Sign in",
        forgot: "Forgot your password?",
        noAccount: "New here?",
        register: "Create an account",
        notices: {
          verified: "Your email address is verified. Sign in to finish creating your account.",
          "password-reset": "Your password has been changed. Sign in with the new one.",
          "signed-out": "You have signed out.",
          "sign-in-required": "Sign in to see your account.",
        },
      },
      register: {
        title: "Create an account",
        lead: "We will send you a link to verify your email address before the account is ready.",
        submit: "Create account",
        haveAccount: "Already have an account?",
        login: "Sign in",
        // M7 D143 (T108): with Turnstile on, under the form without scripts.
        noScript: "Without JavaScript, this form can be sent once an hour.",
      },
      checkEmail: {
        title: "Verify your email address",
        back: "Back to sign in",
      },
      forgot: {
        title: "Reset your password",
        lead: "Enter the email address of your account and we will send you a link to choose a new password.",
        submit: "Send the link",
        sent: "If an account uses {email}, a link to reset its password is on its way.",
        back: "Back to sign in",
      },
      reset: {
        title: "Choose a new password",
        lead: "For the account {email}.",
        submit: "Save the new password",
      },
      linkExpired: {
        title: "This link no longer works",
        verify:
          "The link may have been used already, or it has expired. Sign in and we will send a new one.",
        reset: "The link may have been used already, or it has expired. Ask for a new one.",
        restart: { verify: "Sign in", reset: "Ask for a new link" },
      },
      // A field's own error, by its kind (T34's).
      errors: {
        required: "{field} is required.",
        pattern: "Enter an email address like name@example.com.",
        invalid: "{field} is not valid.",
        short: "Use at least {min, number} characters.",
      },
      // The form's error when no field is to blame.
      formErrors: {
        credentials: "The email address or the password is not right.",
        "not-verified": "Verify your email address first: open the link we sent you.",
        exists: "An account with this email address exists already. Sign in instead.",
        rejected: "That did not work. Check what you entered and try again.",
        unavailable: "The store could not be reached. Please try again in a moment.",
        // M7 D142, D143 (T108).
        "too-many":
          "Too many attempts. Try again in {minutes, plural, one {# minute} other {# minutes}}.",
        challenge: "We could not confirm that you are not a robot. Please try again.",
      },
    },
    account: {
      // The account (T53): AccountNav's pages, each screen's heading and words, and what a failed
      // form says.
      nav: {
        overview: "Overview",
        orders: "Orders",
        wishlist: "Wishlist",
        addresses: "Addresses",
        paymentMethods: "Payment methods",
        returns: "Returns",
        profile: "Profile",
      },
      overview: {
        title: "Your account",
        // With the customer's first name.
        greeting: "Welcome back, {name}",
        signedInAs: "Signed in as {email}",
        recent: "Recent orders",
        allOrders: "View all orders",
        manage: "Manage your account",
        addresses: "Saved addresses",
        addressesText: "Add and change where your orders go.",
        profile: "Profile",
        profileText: "Your name and phone number.",
        lookup: "Find a guest order",
        lookupText: "Add an order you placed without signing in.",
      },
      orders: {
        title: "Orders",
        lookup: "Missing an order? Add an order you placed as a guest.",
      },
      wishlist: {
        title: "Your wishlist",
      },
      order: {
        title: "Order #{number}",
        placed: "Placed on {date}",
        shipping: "Shipping address",
        delivery: "Delivery",
        payment: "Payment",
        back: "Back to orders",
        return: "Return items",
      },
      addresses: {
        title: "Addresses",
      },
      address: {
        titleNew: "Add an address",
        titleEdit: "Change the address",
        defaultShipping: "Use as my default shipping address",
        back: "Back to addresses",
      },
      paymentMethods: {
        title: "Payment methods",
        note: "Cards can be saved at checkout once card payments are available.",
        // M6 D119 (T101): after "Add a payment method" (the return from Stripe) and a removal.
        added: "Your payment method has been saved.",
        removed: "The payment method has been removed.",
        back: "Back to payment methods",
        // The "Add a payment method" page: Stripe's Payment Element in setup mode.
        newLead:
          "Your details go straight to Stripe, our payment provider. We keep only what you see here: a card's brand, its last four digits and its expiry.",
        submit: "Save",
        saving: "Saving…",
        noScript:
          "Adding a payment method needs JavaScript. Turn it on in your browser to add one here.",
        failed: "We could not save this payment method. Please try again.",
      },
      returns: {
        title: "Returns",
        lead: "Choose the order with the items you would like to send back.",
        emptyTitle: "Nothing to return",
        emptyText: "Orders you can return items from appear here.",
        emptyAction: "View your orders",
      },
      return: {
        title: "Return items",
        sent: "Your return request has been sent. We will email you what to do next.",
        back: "Back to returns",
      },
      profile: {
        title: "Profile",
        email: "Email",
        emailNote: "This is the address you sign in with.",
        submit: "Save changes",
        saved: "Your changes have been saved.",
      },
      formErrors: {
        "not-found": "That is not part of your account.",
        rejected: "The change could not be saved. Check what you entered and try again.",
        unavailable: "The store could not be reached. Please try again in a moment.",
        unauthorized: "Your session has ended. Sign in again.",
        "too-many":
          "Too many attempts. Try again in {minutes, plural, one {# minute} other {# minutes}}.",
      },
    },
    orderLookup: {
      // The claim of a guest order (T53, D64): the form, the page for a visitor who is not signed
      // in, and the e-mail link's page.
      title: "Find a guest order",
      lead: "Placed an order without signing in? Enter its number and the email address you used, and we will send that address a link to add the order to your account.",
      number: "Order number",
      numberHint: "The number on your receipt, such as 1042.",
      email: "Email used for the order",
      submit: "Send the link",
      sent: "If the details match an order, its email address now has a link to add it to your account.",
      account: "Back to your account",
      signIn: {
        text: "Sign in with a verified email address to add an order you placed as a guest.",
        login: "Sign in",
        register: "Create an account",
      },
      transfer: {
        title: "Add order #{number} to an account",
        lead: "Someone with an account asked to add this order to it. If that was you, accept. If not, decline and nothing changes.",
        accept: "Accept",
        decline: "Decline",
      },
      done: {
        accepted: "The order is now part of the account.",
        declined: "The request has been declined. Nothing changed.",
        failed: "This link no longer works. It may have been used already.",
        home: "Continue shopping",
      },
      errors: {
        required: "{field} is required.",
        pattern: "Enter an email address like name@example.com.",
        number: "Enter the order number, digits only.",
      },
      formErrors: {
        mine: "This order is already in your account.",
        rejected: "The request could not be sent. Check the details and try again.",
        unavailable: "The store could not be reached. Please try again in a moment.",
      },
    },
    journal: {
      // The journal and its posts (T66, D80): the journal's name (its heading and the breadcrumbs'
      // step), a post's author line, and what an empty journal says.
      title: "Journal",
      byline: "By {author}",
      empty: {
        title: "No posts yet",
        text: "Stories from the shop will appear here soon.",
        action: "Shop all products",
      },
    },
    newsletterConfirm: {
      // The newsletter's confirmation page (T99, D122): the e-mail's link opens it, and only its
      // button confirms. `{email}` is the address the link was sent to.
      title: "Confirm your subscription",
      lead: "Confirm that {email} should receive our newsletter.",
      submit: "Confirm",
      doneTitle: "You are subscribed",
      done: "Thank you for confirming. Our newsletter will reach you about once a month. You can unsubscribe at any time.",
      usedTitle: "Already confirmed",
      used: "This link has already been used, and the address is on our list.",
      expiredTitle: "This link no longer works",
      expired:
        "Confirmation links work for 48 hours. Sign up again with the form at the bottom of any page and we will send you a new one.",
      failed: "We could not confirm your subscription just now. Please try again in a moment.",
      home: "Continue shopping",
    },
    compare: {
      title: "Compare products",
      heading: "Product comparison",
      stock: "Availability",
      rating: "Rating",
      addToCart: "Add to cart",
      chooseOptions: "Choose options",
      soldOut: "Sold out",
      remove: "Remove",
      empty: {
        title: "Nothing to compare yet",
        text: "Choose two to four products on a listing or product page to compare them side by side.",
        action: "Shop all products",
      },
    },
    writeReview: {
      title: "Write a review",
      pageTitle: "Write a review · {title}",
      backToProduct: "Back to product",
      signedOut: {
        lead: "Sign in with the account you used to buy this product to write a review.",
        login: "Sign in",
      },
      notBought: {
        message: "Only customers who bought this product can review it.",
        orders: "View your orders",
        guestLead: "Bought as a guest?",
        lookup: "Add the order to your account",
      },
      ownReview: {
        title: "Your review",
        statuses: {
          pending: "Pending review",
          approved: "Published",
          rejected: "Not published",
        },
        delete: "Delete my review",
        deleting: "Deleting…",
      },
      thanks: {
        message: "Thanks. Your review will appear once our team has checked it.",
        backToProduct: "Back to product",
      },
      deleted: "Your review has been deleted.",
    },
    wishlist: {
      title: "Your wishlist",
      count: "{count, plural, one {# item} other {# items}}",
      emptyTitle: "Your wishlist is empty",
      emptyText: "Save products you like and they will wait for you here.",
      emptyAction: "Shop all products",
      addToCart: "Add to cart",
      chooseOptions: "Choose options",
      remove: "Remove",
      unavailable: "No longer available",
      guestNoScript:
        "Your wishlist is saved in this browser. Turn on JavaScript to view it here, or sign in to access your saved wishlist across devices.",
      guestSignIn: "Sign in",
      loading: "Loading your wishlist…",
      removed: "Removed {title} from your wishlist.",
      error: "We could not update your wishlist. Please try again.",
    },
  },
};

/** The shape every catalog has: English's. */
export type Messages = typeof en;
