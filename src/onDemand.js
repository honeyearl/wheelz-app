// Parts of the app that only operators use are fetched when they are needed, not with the booking page.
// A tab opened before a new version went live asks for a file that no longer exists: the page is loaded again, once.
const KEY = 'wheelz_reloaded';

export const onDemand = (load) => () =>
  load().then(
    (loaded) => {
      try {
        window.sessionStorage.removeItem(KEY);
      } catch {
        // Ignore storage errors
      }
      return loaded;
    },
    (err) => {
      try {
        if (!window.sessionStorage.getItem(KEY)) {
          window.sessionStorage.setItem(KEY, '1');
          window.location.reload();
          return new Promise(() => {});
        }
      } catch {
        // Ignore storage errors
      }
      throw err;
    }
  );
