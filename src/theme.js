// Theme preference: 'light' | 'dark' | 'system'
// Saved in localStorage, applied by toggling the `dark` class on <html>.
// Tailwind v4 picks it up via the custom variant in index.css:
//   @custom-variant dark (&:where(.dark, .dark *));

export function getSavedTheme() {
  try {
    return localStorage.getItem('replab-theme') || 'system';
  } catch {
    return 'system';
  }
}

export function applyTheme(choice) {
  const prefersDark =
    typeof window !== 'undefined' &&
    window.matchMedia('(prefers-color-scheme: dark)').matches;
  const dark = choice === 'dark' || (choice === 'system' && prefersDark);
  document.documentElement.classList.toggle('dark', dark);
}

export function initTheme() {
  applyTheme(getSavedTheme());
}
