/** the pages of the menu. the open one is in the address (#week), so "back" works. */
export const PAGES = ['tonight', 'week', 'objects', 'events'];

/** the page for an address, the first one if it is not a page. */
export function pageOf(hash) {
  const id = hash.replace(/^#/, '');
  return PAGES.includes(id) ? id : PAGES[0];
}
