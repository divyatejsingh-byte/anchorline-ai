import type { Config } from "tailwindcss";

/**
 * Anchorline design tokens: Alabaster/ivory canvas, white elevated cards, hairline #E6E2D8 borders, obsidian ink,
 * forest-emerald gains, crimson losses and burnished-brass accents. The default `slate` scale is replaced by a warm
 * neutral so every existing slate-* utility picks the theme up.
 */
const config: Config = {
  content: ["./src/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        ivory: "#FAF9F6",
        paper: "#FFFFFF",
        ink: { 950: "#0B0E14", 900: "#141619", 800: "#1A1F29", 700: "#272D3A" },
        gold: { DEFAULT: "#F59E0B", soft: "#FCD58A" },
        brass: { DEFAULT: "#B45309", soft: "#FBF1DC", deep: "#8A3F06", light: "#D97706" },
        brand: { DEFAULT: "#0F5132", soft: "#E3F1E9" },
        gain: { DEFAULT: "#0F5132", bright: "#15803D" },
        loss: "#B91C1C",
        terminal: { up: "#10B981", down: "#EF4444" },
        slate: {
          50: "#F4F2EC",
          100: "#EFECE4",
          200: "#E6E2D8",
          300: "#D5D0C3",
          400: "#9A9EA6",
          500: "#5C626D",
          600: "#474C56",
          700: "#343841",
          800: "#23262C",
          900: "#141619",
        },
      },
      fontFamily: {
        sans: ["var(--font-inter)", "ui-sans-serif", "system-ui", "Segoe UI", "Roboto", "Helvetica Neue", "Arial", "sans-serif"],
        display: ["var(--font-newsreader)", "Iowan Old Style", "Palatino Linotype", "Georgia", "serif"],
        mono: ["var(--font-mono)", "ui-monospace", "SFMono-Regular", "Menlo", "Consolas", "monospace"],
      },
      boxShadow: {
        card: "0 1px 0 rgba(20,22,25,0.03), 0 1px 3px rgba(20,22,25,0.06)",
        lift: "0 1px 0 rgba(20,22,25,0.04), 0 8px 24px -12px rgba(20,22,25,0.18)",
      },
      keyframes: {
        livepulse: {
          "0%": { boxShadow: "0 0 0 0 rgba(16,185,129,0.55)" },
          "70%": { boxShadow: "0 0 0 7px rgba(16,185,129,0)" },
          "100%": { boxShadow: "0 0 0 0 rgba(16,185,129,0)" },
        },
        ticker: { "0%": { transform: "translateX(0)" }, "100%": { transform: "translateX(-50%)" } },
      },
      animation: {
        livepulse: "livepulse 2s ease-out infinite",
        ticker: "ticker 45s linear infinite",
      },
    },
  },
  plugins: [],
};

export default config;
