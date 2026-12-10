(() => {
  let pageReady = false;
  addEventListener('bfl-portal-render-ready', () => { pageReady = true; }, { once: true });
  addEventListener('pagereveal', event => {
    const transition = event.viewTransition;
    if (pageReady || !transition || typeof transition.waitUntil !== 'function') return;

    transition.types.add('portal-pending');
    transition.waitUntil(new Promise(resolve => {
      const finish = () => {
        clearTimeout(timeout);
        removeEventListener('bfl-portal-render-ready', finish);
        resolve();
      };
      // Avoid keeping the previous screenshot indefinitely if page setup stalls.
      const timeout = setTimeout(finish, 3500);
      addEventListener('bfl-portal-render-ready', finish, { once: true });
    }));
  });
})();
