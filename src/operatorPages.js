// Where each operator's name leads in the back office (see OperatorLink.jsx)
/** code → page for every operator whose page is known; '' (no operator: Descubre) opens the marketplace. Empty for anyone but an admin. */
export const pagesOf = (operators) => {
  const known = (operators || []).filter((o) => o.page && o.active !== false);
  return known.length ? { '': '', ...Object.fromEntries(known.map((o) => [o.code, o.page])) } : {};
};
