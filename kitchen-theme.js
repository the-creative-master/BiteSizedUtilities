/**
 * Make-your-own kitchen themes: the six colours a visitor may choose, and
 * the rules for what happens to what they typed.
 *
 * The fourteen built themes live in the stylesheet, one
 * `[data-kitchen-theme="…"]` block each, overriding the same custom
 * properties on `:root`. A visitor's own theme cannot join that list —
 * there is no stylesheet to write to — so it is applied the other way
 * round: inline custom properties on the document element, which outrank
 * every stylesheet rule for the same variable. While a custom theme is
 * worn the attribute still says `custom`, which no stylesheet block
 * matches, so the built-in defaults show through wherever the visitor did
 * not choose, and their six choices sit on top.
 *
 * Only the six colours below are offered, and the reason is the same one
 * the built themes only ever set colours: a theme that could also set
 * font sizes or border widths would be a layout editor wearing a theme's
 * name, unreadable in the ways that matter and unfixable by switching
 * back. Six colours re-dress the kitchen; they cannot break its walls.
 */

/** Where the saved theme lives, in the app's own storage wrapper. */
export const CUSTOM_THEME_KEY = 'bite-custom-theme';

/** The theme id a visitor's own theme wears. No stylesheet block answers to it, on purpose. */
export const CUSTOM_THEME_ID = 'custom';

/**
 * The choices on offer: a CSS variable, the label the picker shows for it,
 * and the colour it falls back to — the `:root` default, so a field left
 * untouched wears the kitchen it shipped in rather than a surprise.
 */
export const CUSTOM_THEME_FIELDS = [
  { key: '--waffle-base', label: 'Background', fallback: '#eccd8f' },
  { key: '--cream', label: 'Cards', fallback: '#fff8e8' },
  { key: '--parchment', label: 'Panels', fallback: '#fbedcf' },
  { key: '--ink', label: 'Ink', fallback: '#4f2f23' },
  { key: '--butter', label: 'Accent', fallback: '#ffe58f' },
  { key: '--lavender', label: 'Soft accent', fallback: '#dfd0f5' }
];

const HEX = /^#[0-9a-f]{6}$/i;

/**
 * One colour, checked. Anything that is not exactly `#rrggbb` — a named
 * colour, a three-digit shorthand, a hopeful sentence — falls back rather
 * than being handed to the stylesheet, because a picker that accepted
 * `red; background: url(...)` would be a stylesheet editor in disguise.
 */
export function sanitizeHexColor(value, fallback = '#eccd8f') {
  const text = String(value ?? '').trim();
  return HEX.test(text) ? text.toLowerCase() : fallback;
}

/**
 * Whatever was handed in, as a theme — or null when there is nothing there
 * to wear. A stored theme from an older shape, a half-typed object, a
 * string somebody pasted into the wrong slot: all of them read as "no
 * custom theme" rather than as a theme with holes, because the picker
 * that falls back to a built theme is behaving better than the picker
 * that half-applies.
 */
export function sanitizeCustomTheme(input) {
  if (!input || typeof input !== 'object') return null;
  const colors = {};
  for (const field of CUSTOM_THEME_FIELDS) {
    colors[field.key] = sanitizeHexColor(input.colors?.[field.key], field.fallback);
  }
  const name = String(input.name ?? '')
    .replace(/[\u0000-\u001f\u007f<>"']/g, '')
    .trim()
    .slice(0, 32);
  return { name: name || 'My Theme', colors };
}

/** The label the theme grid wears for a saved theme. */
export function customThemeLabel(theme) {
  const clean = sanitizeCustomTheme(theme);
  return clean ? `🎨 ${clean.name}` : '🎨 My Theme';
}

/**
 * Wear a custom theme, or take it off.
 *
 * `null` removes every custom property this module may have set — including
 * the ones a later, shorter theme did not mention — because switching back
 * to a built theme should hand the stylesheet its variables back whole,
 * not leave the visitor's ink behind on Butter Waffle.
 */
export function applyCustomTheme(doc = globalThis.document, theme = null) {
  const root = doc?.documentElement;
  if (!root?.style) return false;
  const clean = sanitizeCustomTheme(theme);
  for (const field of CUSTOM_THEME_FIELDS) {
    if (clean) root.style.setProperty(field.key, clean.colors[field.key]);
    else root.style.removeProperty(field.key);
  }
  return Boolean(clean);
}
