/** Navigate to a hash route (#/survey, #/plan, ...) and start at the top of the page. */
export function go(path) {
  window.location.hash = path;
  window.scrollTo(0, 0);
}
