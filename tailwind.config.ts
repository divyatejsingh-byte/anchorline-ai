import type { Config } from "tailwindcss";

/**
 * Anchorline design tokens — warm-ivory "private bank" surfaces with an obsidian header and brass accents.
 * The default `slate` scale is replaced by a warm neutral so every existing slate-* utility picks the theme up.
 */
const config: Config = {
  content: ["./src/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        ivory: "#f4f0e6",
        paper: "#fffdf8",
        ink: { 950: "#0c0f14", 900: "#12161d", 800: "#1a1f29", 700: "#272d3a" },
        brass: { DEFAULT: "#a8843f", soft: "#efe3c7", deep: "#7a5c22" },
        brand: { DEFAULT: "#1f4e79", soft: "#dbe6f1" },
        gain: "#0b6b4c",
        loss: "#a3282b",
        slate: {
          50: "#f8f5ee",
          100: "#f0ebdf",
          200: "#e5dfd0",
          300: "#d3cab6",
          400: "#9a937f",
          500: "#6b665a",
          600: "#4f4b41",
          700: "#38352d",
          800: "#25231e",
          900: "#15161a",
        },
      },
      fontFamily: {
        sans: ["ui-sans-serif", "system-ui", "-apple-system", "Segoe UI", "Roboto", "Helvetica Neue", "Arial", "sans-serif"],
        display: ["Iowan Old Style", "Palatino Linotype", "Palatino", "Book Antiqua", "Georgia", "serif"],
        mono: ["ui-monospace", "SFMono-Regular", "Menlo", "Consolas", "monospace"],
      },
      boxShadow: {
        card: "0 1px 0 rgba(21,22,26,0.03), 0 1px 3px rgba(21,22,26,0.06)",
      },
    },
  },
  plugins: [],
};

export default config;
