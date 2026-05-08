export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        surface: '#0d0f14',
        panel: '#12151c',
        border: '#1e2330',
        accent: '#3b82f6',
        wire: '#22c55e',
        highlight: '#f59e0b',
      },
      fontFamily: {
        mono: ['"JetBrains Mono"', 'monospace'],
        ui: ['"IBM Plex Sans"', 'sans-serif'],
      }
    }
  },
  plugins: []
};
