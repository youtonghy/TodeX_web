// Public site entry: /demo renders the scripted, backend-free workbench preview;
// every other route (/, /docs/*, and the retired /app notice) loads the public site.
const path = window.location.pathname;
const entry = /^\/demo\/?$/.test(path)
  ? import('./demo/entry')
  : import('./site/entry');

void entry.catch((error: unknown) => {
  console.error('Unable to load TodeX', error);
  const root = document.getElementById('root');
  if (root) root.textContent = '页面加载失败，请刷新重试。 / Failed to load TodeX, please refresh.';
});
