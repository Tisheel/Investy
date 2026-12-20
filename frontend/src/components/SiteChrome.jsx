/** Brand, top navigation and footer shared by the landing, survey and roadmap pages. */

export function LogoMark({ size = 24 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true">
      <path d="M4 18V13M9 18V10M14 18V7M19 18V4" stroke="#c5e7b7" strokeWidth="2.6" strokeLinecap="round" />
    </svg>
  );
}

export function Brand() {
  return (
    <a className="brand" href="#/">
      <span className="mark"><LogoMark /></span>INVESTY
    </a>
  );
}

export function SiteFooter() {
  return (
    <footer className="foot">
      INVESTY is an educational planning tool, not investment advice. INVESTY is not a SEBI-registered investment adviser.
      Projections are illustrative, past returns do not guarantee future returns, and market-linked investments carry risk.
    </footer>
  );
}
