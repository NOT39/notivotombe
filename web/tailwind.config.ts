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
        void: '#07070a',
        abyss: '#0e0e14',
        surface: {
          DEFAULT: '#14141e',
          elevated: '#1c1c2b',
          border: '#2a2a3e',
        },
        ritual: {
          crimson: '#e11d48',
          blood: '#be123c',
          flame: '#f43f5e',
          amber: '#f59e0b',
          gold: '#fbbf24',
          shadow: '#4c0519',
        },
      },
      fontFamily: {
        sans: [
          'system-ui',
          '-apple-system',
          'BlinkMacSystemFont',
          'Segoe UI',
          'Roboto',
          'sans-serif',
        ],
      },
    },
  },
  plugins: [],
};

export default config;
