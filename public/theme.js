// Applies the saved theme before the page is drawn, so it never flashes the default.
try {
  const theme = localStorage.getItem('theme');
  if (theme) document.documentElement.dataset.theme = theme;
} catch { /* storage unavailable: default theme */ }
// Hide cheaters (the switch beside the settings cog), also before the first paint. On unless
// the visitor has turned it off. (A new key: the first version saved its default as "off".)
try {
  if (localStorage.getItem('hideCheaters2') !== '0') document.documentElement.classList.add('hide-cheaters');
} catch { document.documentElement.classList.add('hide-cheaters'); }
