import type { Config } from 'tailwindcss';

const config: Config = {
  darkMode: 'class',
  content: [
    './src/app/**/*.{js,ts,jsx,tsx,mdx}',
    './src/components/**/*.{js,ts,jsx,tsx,mdx}',
    './src/lib/**/*.{js,ts,jsx,tsx,mdx}',
  ],
  theme: {
    extend: {
      fontFamily: {
        sans: ['var(--font-inter)', 'system-ui', '-apple-system', 'sans-serif'],
        display: ['var(--font-inter)', 'system-ui', '-apple-system', 'sans-serif'],
      },
      colors: {
        background: 'hsl(var(--background) / <alpha-value>)',
        foreground: 'hsl(var(--foreground) / <alpha-value>)',
        card: {
          DEFAULT: 'hsl(var(--card) / <alpha-value>)',
          foreground: 'hsl(var(--card-foreground) / <alpha-value>)',
        },
        popover: {
          DEFAULT: 'hsl(var(--popover) / <alpha-value>)',
          foreground: 'hsl(var(--popover-foreground) / <alpha-value>)',
        },
        primary: {
          DEFAULT: 'hsl(var(--primary) / <alpha-value>)',
          hover: 'hsl(var(--primary-hover) / <alpha-value>)',
          foreground: 'hsl(var(--primary-foreground) / <alpha-value>)',
        },
        secondary: {
          DEFAULT: 'hsl(var(--secondary) / <alpha-value>)',
          foreground: 'hsl(var(--secondary-foreground) / <alpha-value>)',
        },
        muted: {
          DEFAULT: 'hsl(var(--muted) / <alpha-value>)',
          foreground: 'hsl(var(--muted-foreground) / <alpha-value>)',
        },
        accent: {
          DEFAULT: 'hsl(var(--accent) / <alpha-value>)',
          foreground: 'hsl(var(--accent-foreground) / <alpha-value>)',
        },
        destructive: {
          DEFAULT: 'hsl(var(--destructive) / <alpha-value>)',
          foreground: 'hsl(var(--destructive-foreground) / <alpha-value>)',
        },
        border: 'hsl(var(--border) / <alpha-value>)',
        input: 'hsl(var(--input) / <alpha-value>)',
        ring: 'hsl(var(--ring) / <alpha-value>)',
        sidebar: {
          DEFAULT: 'hsl(var(--sidebar) / <alpha-value>)',
          foreground: 'hsl(var(--sidebar-foreground) / <alpha-value>)',
          border: 'hsl(var(--sidebar-border) / <alpha-value>)',
          hover: 'hsl(var(--sidebar-hover) / <alpha-value>)',
        },
        surface: {
          subtle: 'hsl(var(--surface-subtle) / <alpha-value>)',
          elevated: 'hsl(var(--surface-elevated) / <alpha-value>)',
          table: 'hsl(var(--table-header) / <alpha-value>)',
          hover: 'hsl(var(--hover-bg) / <alpha-value>)',
        },
        arctic: {
          deep: '#12343B',
          primary: '#176B72',
          hover: '#12575D',
          aqua: '#43BFC7',
          aquaLight: '#A8E5E8',
          ice: '#EAF5F5',
          darkBg: '#0B1D22',
          darkSidebar: '#10282E',
          darkCard: '#142F36',
          darkElevated: '#193C42',
          darkBorder: '#294A50',
          darkHover: '#20464D',
        },
        // Map brand scale to Arctic Teal for full component compatibility
        brand: {
          50: '#EAF5F5',
          100: '#D4ECEE',
          200: '#A8E5E8',
          300: '#65D4D9',
          400: '#43BFC7',
          500: '#2A9AA2',
          600: '#176B72',
          700: '#12575D',
          800: '#12343B',
          900: '#0E292E',
          950: '#0B1D22',
        },
      },
      boxShadow: {
        soft: '0 1px 2px rgba(18, 52, 59, 0.04), 0 6px 20px -10px rgba(18, 52, 59, 0.08)',
        card: '0 1px 2px rgba(18, 52, 59, 0.03)',
      },
      backgroundImage: {
        'grid-arctic':
          'linear-gradient(to right, rgba(23, 107, 114, 0.06) 1px, transparent 1px), linear-gradient(to bottom, rgba(23, 107, 114, 0.06) 1px, transparent 1px)',
        'grid-arctic-dark':
          'linear-gradient(to right, rgba(67, 191, 199, 0.06) 1px, transparent 1px), linear-gradient(to bottom, rgba(67, 191, 199, 0.06) 1px, transparent 1px)',
      },
    },
  },
  plugins: [],
};

export default config;
