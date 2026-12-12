/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        navy: { DEFAULT: '#0B1530', 2: '#16244A' },
        yellow: { DEFAULT: '#FFC72C' },
        red: { DEFAULT: '#C62828' },
        green: { DEFAULT: '#1B7F3B' },
        amber: { DEFAULT: '#B45309' },
        blue: { DEFAULT: '#1D4ED8' },
        bg: '#F2F4F8',
        line: '#D9DEE8',
        muted: '#4A5675',
        ink: '#0B1530',
      },
      fontFamily: {
        display: ['Anton', '"Arial Narrow"', 'Impact', 'sans-serif'],
        sans: ['Inter', 'system-ui', '-apple-system', '"Segoe UI"', 'Roboto', '"Noto Sans Oriya"', 'sans-serif'],
        odia: ['"Noto Sans Oriya"', '"Noto Sans Odia"', 'system-ui', 'sans-serif'],
      },
      minHeight: { touch: '48px' },
      minWidth: { touch: '48px' },
    },
  },
  plugins: [],
};
