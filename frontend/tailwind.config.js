/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        canvas: '#F4F5F1',
        paper: '#FFFFFF',
        forest: {
          950: '#07130F',
          900: '#0D1F1A',
          800: '#132B24',
          700: '#1B3A31',
          600: '#245045',
          500: '#2F6658',
        },
        brand: {
          DEFAULT: '#0E7A5F',
          dark: '#0A5C48',
          light: '#E6F2EE',
          mid: '#3E9B82',
        },
        lime: {
          DEFAULT: '#B7F36B',
          soft: '#E8FBD0',
          dark: '#7FBF35',
        },
        ink: '#12211C',
        muted: '#5F6F68',
        faint: '#8B9992',
        line: '#E3E7E0',
        danger: '#C2453A',
        warn: '#C98A1B',
      },
      fontFamily: {
        sans: ['"DM Sans"', 'ui-sans-serif', 'system-ui', '-apple-system', 'Segoe UI', 'sans-serif'],
        display: ['"Instrument Serif"', 'Georgia', 'Cambria', 'serif'],
      },
      boxShadow: {
        card: '0 1px 2px rgba(13, 31, 26, 0.04), 0 8px 24px -12px rgba(13, 31, 26, 0.12)',
        lift: '0 2px 4px rgba(13, 31, 26, 0.05), 0 18px 40px -18px rgba(13, 31, 26, 0.25)',
      },
      borderRadius: {
        '4xl': '2rem',
      },
      keyframes: {
        rise: {
          '0%': { opacity: '0', transform: 'translateY(8px)' },
          '100%': { opacity: '1', transform: 'translateY(0)' },
        },
        pulseSoft: {
          '0%, 100%': { opacity: '1' },
          '50%': { opacity: '0.45' },
        },
      },
      animation: {
        rise: 'rise 0.35s ease-out both',
        pulseSoft: 'pulseSoft 1.6s ease-in-out infinite',
      },
    },
  },
  plugins: [],
}
