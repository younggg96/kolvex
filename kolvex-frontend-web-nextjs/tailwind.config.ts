import type { Config } from "tailwindcss";

const config: Config = {
  content: [
    "./pages/**/*.{js,ts,jsx,tsx,mdx}",
    "./components/**/*.{js,ts,jsx,tsx,mdx}",
    "./app/**/*.{js,ts,jsx,tsx,mdx}",
  ],
  darkMode: "class",
  // Touch screens keep `:hover` after a tap, which leaves a second "selected" pill behind on iOS.
  future: { hoverOnlyWhenSupported: true },
  // Focus feedback uses background/text styling rather than ring shadows.
  corePlugins: {
    ringColor: false,
    ringOpacity: false,
    ringWidth: false,
    ringOffsetColor: false,
    ringOffsetWidth: false,
  },
  theme: {
    extend: {
      colors: {
        background: "rgb(var(--background) / <alpha-value>)",
        foreground: "rgb(var(--foreground) / <alpha-value>)",
        primary: "rgb(var(--primary) / <alpha-value>)",
        "primary-foreground": "rgb(var(--primary-foreground) / <alpha-value>)",
        secondary: "rgb(var(--secondary) / <alpha-value>)",
        "secondary-foreground": "rgb(var(--secondary-foreground) / <alpha-value>)",
        destructive: "rgb(var(--destructive) / <alpha-value>)",
        "destructive-foreground": "rgb(var(--destructive-foreground) / <alpha-value>)",
        muted: "rgb(var(--muted) / <alpha-value>)",
        "muted-foreground": "rgb(var(--muted-foreground) / <alpha-value>)",
        card: "rgb(var(--card) / <alpha-value>)",
        "card-glass": "var(--card-glass)",
        "glass-thumb": "rgb(var(--glass-thumb-background) / <alpha-value>)",
        "glass-thumb-foreground": "rgb(var(--glass-thumb-foreground) / <alpha-value>)",
        "card-glass-strong": "var(--card-glass-strong)",
        "card-foreground": "rgb(var(--card-foreground) / <alpha-value>)",
        border: "rgb(var(--border) / <alpha-value>)",
        positive: "rgb(var(--positive) / <alpha-value>)",
        negative: "rgb(var(--negative) / <alpha-value>)",
        "risk-positive": "rgb(var(--risk-positive) / <alpha-value>)",
        "risk-warning": "rgb(var(--risk-warning) / <alpha-value>)",
        "risk-elevated": "rgb(var(--risk-elevated) / <alpha-value>)",
        "risk-negative": "rgb(var(--risk-negative) / <alpha-value>)",
        "risk-recovery": "rgb(var(--risk-recovery) / <alpha-value>)",
        warning: "rgb(var(--warning) / <alpha-value>)",
        "warning-fill": "rgb(var(--market-warning) / <alpha-value>)",
        "positive-fill": "rgb(var(--positive-fill) / <alpha-value>)",
        "negative-fill": "rgb(var(--negative-fill) / <alpha-value>)",
        sidebar: "rgb(var(--sidebar) / <alpha-value>)",
        "sidebar-foreground": "rgb(var(--foreground) / <alpha-value>)",
        "sidebar-border": "rgb(var(--border) / <alpha-value>)",
        "sidebar-accent": "rgb(var(--muted) / <alpha-value>)",
        "sidebar-accent-foreground": "rgb(var(--foreground) / <alpha-value>)",
        /* Legacy aliases — both map to the same CSS var so dark: prefix is redundant */
        "background-light": "rgb(var(--background) / <alpha-value>)",
        "background-dark": "rgb(var(--background) / <alpha-value>)",
        "card-light": "rgb(var(--card) / <alpha-value>)",
        "card-dark": "rgb(var(--card) / <alpha-value>)",
        "border-light": "rgb(var(--border) / <alpha-value>)",
        "border-dark": "rgb(var(--border) / <alpha-value>)",
      },
      // Solid green fills use the deeper fill token; text-primary keeps the brighter accent.
      backgroundColor: {
        primary: "rgb(var(--primary-fill) / <alpha-value>)",
      },
      fontFamily: {
        sans: [
          "var(--font-inter)",
          "Inter",
          "PingFang SC",
          "Hiragino Sans GB",
          "Microsoft YaHei",
          "Noto Sans SC",
          "sans-serif",
        ],
        display: [
          "var(--font-inter)",
          "Inter",
          "PingFang SC",
          "Hiragino Sans GB",
          "Microsoft YaHei",
          "Noto Sans SC",
          "sans-serif",
        ],
      },
      keyframes: {
        "accordion-down": {
          from: { height: "0" },
          to: { height: "var(--radix-accordion-content-height)" },
        },
        "accordion-up": {
          from: { height: "var(--radix-accordion-content-height)" },
          to: { height: "0" },
        },
        // Sheet slide animations
        "slide-in-from-right": {
          from: { transform: "translateX(100%)" },
          to: { transform: "translateX(0)" },
        },
        "slide-out-to-right": {
          from: { transform: "translateX(0)" },
          to: { transform: "translateX(100%)" },
        },
        "slide-in-from-left": {
          from: { transform: "translateX(-100%)" },
          to: { transform: "translateX(0)" },
        },
        "slide-out-to-left": {
          from: { transform: "translateX(0)" },
          to: { transform: "translateX(-100%)" },
        },
        "slide-in-from-top": {
          from: { transform: "translateY(-100%)" },
          to: { transform: "translateY(0)" },
        },
        "slide-out-to-top": {
          from: { transform: "translateY(0)" },
          to: { transform: "translateY(-100%)" },
        },
        "slide-in-from-bottom": {
          from: { transform: "translateY(100%)" },
          to: { transform: "translateY(0)" },
        },
        "slide-out-to-bottom": {
          from: { transform: "translateY(0)" },
          to: { transform: "translateY(100%)" },
        },
        "fade-in": {
          from: { opacity: "0" },
          to: { opacity: "1" },
        },
        "fade-out": {
          from: { opacity: "1" },
          to: { opacity: "0" },
        },
        // Search page: discovery fades up, trending rows arrive in a stagger, results settle in.
        "discovery-enter": {
          from: { opacity: "0.65" },
          to: { opacity: "1" },
        },
        "results-enter": {
          from: { opacity: "0.6", transform: "translateY(4px)" },
          to: { opacity: "1", transform: "translateY(0)" },
        },
        "typewriter-blink": {
          "0%, 100%": { opacity: "1" },
          "50%": { opacity: "0" },
        },
        // Agent step label: a soft brightness wave through the running step's letters.
        "ai-wave": {
          "50%": { opacity: "0.3" },
        },
      },
      // Every easing utility is the critically damped spring from lib/motion/spring.ts, so
      // `ease-out`, `ease-in-out` and the default `transition` timing all move the same way.
      transitionTimingFunction: {
        DEFAULT: "var(--spring)",
        spring: "var(--spring)",
        out: "var(--spring)",
        in: "var(--spring)",
        "in-out": "var(--spring)",
      },
      // Overlay enter/exit (tailwindcss-animate `animate-in` / `animate-out`): the brief's 150–200ms grammar.
      animationDuration: { DEFAULT: "200ms" },
      animation: {
        "accordion-down": "accordion-down 0.2s var(--spring)",
        "accordion-up": "accordion-up 0.2s var(--spring)",
        "slide-in-from-right": "slide-in-from-right 0.3s var(--spring)",
        "slide-out-to-right": "slide-out-to-right 0.22s var(--spring)",
        "slide-in-from-left": "slide-in-from-left 0.3s var(--spring)",
        "slide-out-to-left": "slide-out-to-left 0.22s var(--spring)",
        "slide-in-from-top": "slide-in-from-top 0.3s var(--spring)",
        "slide-out-to-top": "slide-out-to-top 0.22s var(--spring)",
        "slide-in-from-bottom": "slide-in-from-bottom 0.3s var(--spring)",
        "slide-out-to-bottom": "slide-out-to-bottom 0.22s var(--spring)",
        "fade-in": "fade-in 0.2s var(--spring)",
        "fade-out": "fade-out 0.15s var(--spring)",
        "discovery-enter": "discovery-enter 360ms var(--ease-out-quint) both",
        "results-enter": "results-enter 200ms var(--ease-out-quint) both",
        "typewriter-blink": "typewriter-blink 900ms step-end infinite",
        "ai-wave": "ai-wave 1.6s ease-in-out infinite both",
      },
    },
  },
  // `tailwindcss-animate` backs the `animate-in` / `fade-in-0` / `zoom-in-95` / `slide-in-from-*`
  // classes every overlay in components/ui already uses; without it those classes compile to nothing.
  plugins: [require("@tailwindcss/typography"), require("tailwindcss-animate")],
};
export default config;
