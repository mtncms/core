/**
 * What a query loads of the pages its links point at (Payload's `populate`),
 * rather than every block of each: a page's blocks are a table each, so a
 * whole page is one of the slowest reads a render makes.
 */

/** For links: a page's address is all they need of it. */
export const PAGE_LINKS = { pages: { slug: true } };

/**
 * For content that can show a card for a page (rich text's,
 * `RelationshipCard()`) as well as link to it: its title, sharing
 * description and image, and the photo in its header or hero.
 */
export const PAGE_CARDS = {
    pages: {
        slug: true,
        title: true,
        meta: true,
        layout: { pageHeader: { image: true }, hero: { image: true } },
    },
};
