// Applies the saved paper before first paint, so night readers get no white flash.
// It is a file, not an inline script, so that the Content Security Policy in index.html can stay strict.
try {
  var p = JSON.parse(localStorage.getItem('paper.prefs') || '{}'),
    t = p.theme || 'auto';
  if (t === 'auto') t = matchMedia('(prefers-color-scheme: dark)').matches ? 'night' : 'paper';
  document.documentElement.dataset.theme = t;
} catch (e) {}
