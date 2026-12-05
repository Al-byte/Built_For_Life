// Invitations and older dashboard bookmarks may still point to the site root.
(() => {
  const url = new URL(location.href);
  const fragment = new URLSearchParams(url.hash.slice(1));
  const isAuthReturn = ['access_token', 'error', 'error_code', 'code', 'token_hash']
    .some(key => fragment.has(key) || url.searchParams.has(key));
  if (isAuthReturn) {
    url.pathname = '/pages/account.html';
    location.replace(url);
  } else if (url.searchParams.has('student') || url.hash === '#portal') {
    url.pathname = '/dashboard.html';
    if (url.hash === '#portal') url.hash = '';
    location.replace(url);
  }
})();
