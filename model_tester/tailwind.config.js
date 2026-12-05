/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  darkMode: 'class',
  theme: {
    extend: {
      // Semantic text colours. Components name the role, not the shade: the
      // August contrast fix (slate-600 → slate-500) was undone by a darker card
      // background three months later, because every shade was hard-coded in
      // 200 places. `muted` is the secondary text: 7.5 : 1 on the page
      // background (#070d1f) and on the cards — never below the 4.5 : 1 that
      // small text needs.
      colors: {
        muted: '#94a3b8',
      },
      fontFamily: {
        mono: ['ui-monospace', 'SFMono-Regular', 'Menlo', 'Consolas', 'monospace'],
      },
      keyframes: {
        'fade-in': {
          '0%': { opacity: '0', transform: 'translateY(6px)' },
          '100%': { opacity: '1', transform: 'translateY(0)' },
        },
      },
      animation: {
        'fade-in': 'fade-in 0.35s ease-out both',
      },
    },
  },
  plugins: [],
};
