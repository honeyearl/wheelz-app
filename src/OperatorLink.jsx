// An operator's name in the back office. With its page known (admins), the name opens that page on the storefront in a new tab.
import React from 'react';

const cls = 'underline decoration-[#D9D9DB] underline-offset-2 hover:decoration-[#636368]';

/** code → page for every operator whose page is known; '' (no operator: Descubre) opens the marketplace. Empty for anyone but an admin. */
export const pagesOf = (operators) => {
  const known = (operators || []).filter((o) => o.page && o.active !== false);
  return known.length ? { '': '', ...Object.fromEntries(known.map((o) => [o.code, o.page])) } : {};
};

/** `inside`: the name sits within a button (a row that opens), where a real link is not allowed. */
export default function OperatorLink({ page, inside = false, children }) {
  if (page == null) return <>{children}</>;
  if (!inside) return <a href={`/${page}`} target="_blank" rel="noreferrer" className={cls}>{children}</a>;
  const open = (e) => {
    e.stopPropagation();
    e.preventDefault();
    window.open(`/${page}`, '_blank', 'noopener,noreferrer');
  };
  return <span role="link" tabIndex={0} onClick={open} onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && open(e)} className={`${cls} cursor-pointer`}>{children}</span>;
}
