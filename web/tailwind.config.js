/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        // ResQGrid design system (master palette). Brand: teal #078F7A, emerald #13A58B, mint #E8F7F3, navy #102A43.
        // Text and filled buttons use the darker teal (700+) so white text keeps 4.5:1 contrast.
        teal: {
          50: '#E8F7F3', 100: '#CDEFE6', 200: '#A3E0D1', 300: '#6ECBB6', 400: '#38B59C',
          500: '#13A58B', 600: '#078F7A', 700: '#067A68', 800: '#065E50', 900: '#0A4A40', 950: '#062E28',
        },
        slate: { 900: '#102A43' },
        brand: { navy: '#102A43', teal: '#078F7A', emerald: '#13A58B', mint: '#E8F7F3' },
        // App tokens used across the 15 screens (names kept, values from the palette above).
        navy: { DEFAULT: '#067A68', 2: '#065E50' }, // primary actions (teal-700 / teal-800)
        deep: '#102A43', // dark surfaces: control-room sidebar
        yellow: { DEFAULT: '#FFC72C' }, // SIMULATED DRILL notice only
        red: { DEFAULT: '#DC2626' }, // critical (#EF4444 for icons and borders, darker for text and buttons)
        green: { DEFAULT: '#047857' },
        amber: { DEFAULT: '#B45309' }, // warning text (#F59E0B for fills)
        blue: { DEFAULT: '#067A68' }, // links and focus = teal
        bg: '#F8FAFC',
        line: '#E2E8F0',
        muted: '#475569',
        ink: '#102A43',
      },
      fontFamily: {
        display: ['Inter', 'system-ui', 'sans-serif'],
        sans: ['Inter', 'system-ui', '-apple-system', '"Segoe UI"', 'Roboto', '"Noto Sans Oriya"', 'sans-serif'],
        odia: ['"Noto Sans Oriya"', '"Noto Sans Odia"', 'system-ui', 'sans-serif'],
      },
      minHeight: { touch: '48px' },
      minWidth: { touch: '48px' },
    },
  },
  plugins: [],
};
