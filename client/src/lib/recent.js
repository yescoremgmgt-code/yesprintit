// "Recently viewed" products, kept on this device only.
const KEY = 'yp_recent';

export function getRecent() {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) || '[]');
    return Array.isArray(v) ? v : [];
  } catch {
    return [];
  }
}

export function addRecent(slug) {
  if (!slug) return;
  try {
    localStorage.setItem(KEY, JSON.stringify([slug, ...getRecent().filter((s) => s !== slug)].slice(0, 12)));
  } catch {
    /* storage not available */
  }
}
