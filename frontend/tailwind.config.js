/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        // Refined Warm Kraft + Terracotta + Sage Palette (WCAG AA >= 4.5:1)
        primary: '#9A431E',
        'primary-container': '#7E3415',
        'on-primary': '#FFFFFF',
        'on-primary-container': '#FFFBF8',
        'primary-fixed': '#FDE2D4',
        'primary-fixed-dim': '#F7BC9F',
        'on-primary-fixed': '#3A1303',
        'on-primary-fixed-variant': '#7A3012',
        'inverse-primary': '#F7BC9F',
        'surface-tint': '#9A431E',

        secondary: '#4E5E35',
        'secondary-container': '#DFE9C9',
        'on-secondary': '#FFFFFF',
        'on-secondary-container': '#394624',
        'secondary-fixed': '#DCE7C4',
        'secondary-fixed-dim': '#C0CF9F',
        'on-secondary-fixed': '#162006',
        'on-secondary-fixed-variant': '#3B4825',

        tertiary: '#7C544B',
        'tertiary-container': '#956B62',
        'on-tertiary': '#FFFFFF',
        'on-tertiary-container': '#FFFBF9',
        'tertiary-fixed': '#FBE0DA',
        'tertiary-fixed-dim': '#E9BEB5',
        'on-tertiary-fixed': '#31150F',
        'on-tertiary-fixed-variant': '#613E37',

        background: '#F7F1E6',
        surface: '#F7F1E6',
        'surface-bright': '#FAF5EC',
        'surface-dim': '#E4D6C0',
        'surface-container-lowest': '#FFFDF9',
        'surface-container-low': '#F2E9D9',
        'surface-container': '#EAE0CE',
        'surface-container-high': '#E1D2BC',
        'surface-container-highest': '#F8DAC6',
        'surface-variant': '#E7D8C1',

        'on-background': '#2A170B',
        'on-surface': '#2A170B',
        'on-surface-variant': '#5B4638',
        'inverse-surface': '#3F2515',
        'inverse-on-surface': '#FFF0E6',

        outline: '#856F61',
        'outline-variant': '#D5C1A6',

        error: '#B91C1C',
        'on-error': '#FFFFFF',
        'error-container': '#FEE2E2',
        'on-error-container': '#881313',
      },
      fontFamily: {
        display: ['Fraunces', 'Georgia', 'serif'],
        sans: ['Nunito', 'system-ui', 'sans-serif'],
      },
      boxShadow: {
        'craft-sm': '0 4px 14px -6px rgba(58, 29, 10, 0.10), 0 1px 3px rgba(58, 29, 10, 0.05)',
        'craft-md': '0 12px 30px -12px rgba(58, 29, 10, 0.16), 0 4px 10px -4px rgba(58, 29, 10, 0.06)',
        'craft-lg': '0 22px 46px -16px rgba(58, 29, 10, 0.22), 0 8px 18px -8px rgba(58, 29, 10, 0.08)',
      },
    },
  },
  plugins: [],
};
