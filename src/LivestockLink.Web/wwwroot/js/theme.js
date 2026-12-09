/**
 * Dayro Link (by Dayro) — Theme Manager
 * Loaded synchronously in <head> to prevent light/dark flash on page load.
 * Default theme: light. Persisted in localStorage under 'dayro_theme'.
 */
(function () {
  const STORAGE_KEY = 'dayro_theme';

  function getPreferredTheme() {
    try {
      const saved = localStorage.getItem(STORAGE_KEY);
      if (saved === 'light' || saved === 'dark') return saved;
    } catch {
      // Ignore storage access restrictions
    }
    return 'light';
  }

  function applyTheme(theme) {
    const resolved = theme === 'dark' ? 'dark' : 'light';
    document.documentElement.setAttribute('data-theme', resolved);
    try {
      localStorage.setItem(STORAGE_KEY, resolved);
    } catch {
      // Ignore storage errors
    }
    syncToggleButtons(resolved);
    window.dispatchEvent(new CustomEvent('dayro:themechange', { detail: { theme: resolved } }));
    return resolved;
  }

  function syncToggleButtons(theme) {
    const isDark = theme === 'dark';
    document.querySelectorAll('[data-theme-toggle]').forEach((btn) => {
      btn.setAttribute('aria-pressed', String(isDark));
      btn.setAttribute('aria-label', isDark ? 'Switch to light theme' : 'Switch to dark theme');
      btn.setAttribute('title', isDark ? 'Switch to light theme' : 'Switch to dark theme');
      const label = btn.querySelector('[data-theme-label]');
      if (label) label.textContent = isDark ? 'Light' : 'Dark';
    });
  }

  // Apply immediately before first paint
  const initialTheme = getPreferredTheme();
  document.documentElement.setAttribute('data-theme', initialTheme);

  window.DayroTheme = {
    get() {
      return document.documentElement.getAttribute('data-theme') || 'light';
    },
    set(theme) {
      return applyTheme(theme);
    },
    toggle() {
      return applyTheme(this.get() === 'dark' ? 'light' : 'dark');
    },
    sync() {
      syncToggleButtons(this.get());
    }
  };

  document.addEventListener('DOMContentLoaded', () => {
    syncToggleButtons(window.DayroTheme.get());
    document.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-theme-toggle]');
      if (btn) {
        e.preventDefault();
        window.DayroTheme.toggle();
      }
    });
  });
})();
