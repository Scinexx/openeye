// Applies the saved theme before the page is drawn, so it never flashes the default.
try {
  const theme = localStorage.getItem('theme');
  if (theme) document.documentElement.dataset.theme = theme;
} catch { /* storage unavailable: default theme */ }
// Hide cheaters (the switch beside the settings cog), also before the first paint.
try {
  if (localStorage.getItem('hideCheaters') === '1') document.documentElement.classList.add('hide-cheaters');
} catch { /* storage unavailable: show everyone */ }
