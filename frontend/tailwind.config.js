/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,jsx}'],
  darkMode: ['class', '[data-theme="dark"]'],
  theme: {
    extend: {
      colors: {
        brand: {
          forest: '#173F35',
          pine: '#285B49',
          sage: '#DDE8D9',
          ivory: '#F5F2E9',
          sand: '#E7DFD0',
          terracotta: '#D88956',
          charcoal: '#242A27',
          muted: '#78827B',
        },
        surface: {
          bg: 'var(--ww-bg)',
          sidebar: 'var(--ww-sidebar)',
          card: 'var(--ww-card)',
          elevated: 'var(--ww-elevated)',
          soft: 'var(--ww-soft)',
          border: 'var(--ww-border)',
        },
        ink: {
          primary: 'var(--ww-text-primary)',
          secondary: 'var(--ww-text-secondary)',
          inverse: 'var(--ww-text-inverse)',
        },
        action: {
          primary: 'var(--ww-primary)',
          'primary-hover': 'var(--ww-primary-hover)',
          secondary: 'var(--ww-secondary)',
          accent: 'var(--ww-accent)',
        },
        semantic: {
          success: 'var(--ww-success)',
          'success-bg': 'var(--ww-success-bg)',
          warning: 'var(--ww-warning)',
          'warning-bg': 'var(--ww-warning-bg)',
          error: 'var(--ww-error)',
          'error-bg': 'var(--ww-error-bg)',
          info: 'var(--ww-info)',
          'info-bg': 'var(--ww-info-bg)',
        },
      },
      fontFamily: {
        sans: ['"Manrope"', 'system-ui', '-apple-system', 'sans-serif'],
        serif: ['"DM Serif Display"', 'Georgia', 'serif'],
      },
      borderRadius: {
        control: '12px',
        'card-sm': '14px',
        'card-md': '18px',
        'card-lg': '22px',
      },
      boxShadow: {
        soft: 'var(--ww-shadow-soft)',
        card: 'var(--ww-shadow-card)',
        modal: 'var(--ww-shadow-modal)',
      },
      maxWidth: {
        narrow: '640px',
        content: '1120px',
        wide: '1360px',
        shell: '1440px',
      },
      zIndex: {
        dropdown: '20',
        sticky: '30',
        sidebar: '40',
        overlay: '50',
        modal: '60',
        toast: '70',
      },
      transitionDuration: {
        fast: '150ms',
        normal: '220ms',
        slow: '320ms',
      },
    },
  },
  plugins: [],
};
