export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        surface: '#f7f1ff',
        panel: '#ffffff',
        border: '#e4dcff',
        accent: '#7b83ff',
        wire: '#47b49d',
        highlight: '#f6ad55',
      },
      fontFamily: {
        mono: ['"JetBrains Mono"', 'monospace'],
        ui: ['"Manrope"', 'sans-serif'],
      }
    }
  },
  plugins: []
};
