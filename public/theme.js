(function() {
  try {
    // Favicon always follows SYSTEM preference — it appears in the browser tab bar,
    // not inside the app, so the app's stored theme is irrelevant here.
    var systemDark = window.matchMedia('(prefers-color-scheme: dark)')

    function applyFavicon(isDark) {
      var href = (isDark ? '/favicon/favicon-96x96.png' : '/favicon/favicon-light-96x96.png')
        + '?v=' + Date.now()
      document.querySelectorAll('link[rel~="icon"]').forEach(function(el) { el.remove(); })
      var link = document.createElement('link')
      link.rel = 'icon'
      link.type = 'image/png'
      link.sizes = '96x96'
      link.href = href
      document.head.appendChild(link)
    }

    applyFavicon(systemDark.matches)
    systemDark.addEventListener('change', function(e) { applyFavicon(e.matches) })

    // App theme: use localStorage if set, fall back to system preference
    const themeKey = 'finzen.theme.v1'
    const stored = localStorage.getItem(themeKey)
    if (stored) {
      try {
        const themeData = JSON.parse(stored)
        if (themeData.theme === 'dark' || themeData.theme === 'light') {
          if (themeData.theme === 'dark') {
            document.documentElement.classList.add('dark')
          } else {
            document.documentElement.classList.remove('dark')
          }
          return // App theme applied, exit early
        }
      } catch (e) {
        // Invalid JSON, continue to system detection
      }
    }

    // No stored theme - detect system preference
    if (systemDark.matches) {
      document.documentElement.classList.add('dark')
    } else {
      document.documentElement.classList.remove('dark')
    }
  } catch (e) {
    // Silent failure - fall back to system default
    // System default will be light (no dark class)
  }
})();
