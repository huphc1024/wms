/**
 * The pages whose strings are still written into their markup.
 *
 * Two things read this list, which is the point of it existing:
 *
 *  - ContentTranslator only sweeps a route that appears here. A page
 *    that has been converted therefore stands on its own the moment it
 *    is removed, and any string missed during conversion shows up
 *    immediately instead of being quietly rescued until the sweep is
 *    finally deleted and forty-nine pages break at once.
 *  - The i18n guard test allows literals only in these files.
 *
 * So an entry is removed in the same commit that converts its page, and
 * the list only ever shrinks. When it is empty, ContentTranslator is
 * provably a no-op and can be deleted.
 */

export const UNCONVERTED = [
];

/** Routes still covered by the DOM sweep. */
export const UNCONVERTED_ROUTES = new Set(
  UNCONVERTED.flatMap((p) => p.routes),
);
