export type ProductInput = {
  product: string;
  material?: string;
  details?: string;
  audience?: string;
  keywords?: string;
};

/** Whatever the AI returned, before cleaning. Fields are untrusted. */
export type RawListing = {
  title?: unknown;
  tags?: unknown;
  description?: unknown;
};

/** A listing that obeys Etsy limits. */
export type Listing = {
  title: string;
  tags: string[];
  description: string;
};
