import type { Config } from 'tailwindcss';

const config: Config = {
  content: [
    './pages/**/*.{js,ts,jsx,tsx,mdx}',
    './components/**/*.{js,ts,jsx,tsx,mdx}',
    './app/**/*.{js,ts,jsx,tsx,mdx}',
  ],
  darkMode: 'class',
  theme: {
    extend: {
      colors: {
        // Paleta Ritualística de Notivotombe (Referência Fiel)
        void: '#0a0505',
        charcoal: '#140909',
        necro: '#1a0f0f',
        abyss: '#0e0e14',
        intention: {
          deep: '#881337',
          blood: '#b91c1c',
          crimson: '#dc2626',
          arterial: '#e11d48',
          flesh: '#f43f5e',
        },
        bone: {
          aged: '#fef3c7',
          muted: '#e2d9cc',
        },
        surface: {
          DEFAULT: '#140909',
          elevated: '#1a0f0f',
          border: 'rgba(153, 27, 27, 0.55)',
        },
        ritual: {
          crimson: '#dc2626',
          blood: '#b91c1c',
          flame: '#e11d48',
          amber: '#f59e0b',
          gold: '#fbbf24',
          shadow: '#4c0519',
        },
      },
      fontFamily: {
        ritual: ['"Cinzel Decorative"', '"Syne"', 'serif'],
        display: ['"Syne"', 'sans-serif'],
        sans: ['"Inter"', 'system-ui', '-apple-system', 'sans-serif'],
      },
      keyframes: {
        heartbeat: {
          '0%, 100%': {
            transform: 'scale(1)',
            boxShadow: '0 0 0 0 rgba(220, 38, 38, 0.35)',
          },
          '14%': {
            transform: 'scale(1.018)',
            boxShadow: '0 0 24px 3px rgba(225, 29, 72, 0.55)',
          },
          '28%': {
            transform: 'scale(0.996)',
            boxShadow: '0 0 8px 0 rgba(136, 19, 55, 0.35)',
          },
          '42%': {
            transform: 'scale(1.024)',
            boxShadow: '0 0 32px 6px rgba(220, 38, 38, 0.65)',
          },
          '70%': {
            transform: 'scale(1)',
            boxShadow: '0 0 0 0 rgba(220, 38, 38, 0)',
          },
        },
        pulseSlow: {
          '0%, 100%': { opacity: '0.22' },
          '50%': { opacity: '0.48' },
        },
      },
      animation: {
        heartbeat: 'heartbeat 2.1s infinite ease-in-out',
        'pulse-slow': 'pulseSlow 5s infinite ease-in-out',
      },
    },
  },
  plugins: [],
};

export default config;
