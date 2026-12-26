// Runs before first paint so the page never flashes the wrong theme.
(() => {
  const saved = localStorage.getItem('leadforge-theme');
  const system = matchMedia('(prefers-color-scheme: light)').matches ? 'light' : 'dark';
  document.documentElement.dataset.theme = saved === 'light' || saved === 'dark' ? saved : system;
})();
