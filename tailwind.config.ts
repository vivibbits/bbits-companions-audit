import type { Config } from "tailwindcss";

export default {
  darkMode: "class",
  content: [
    "./pages/**/*.{js,ts,jsx,tsx,mdx}",
    "./components/**/*.{js,ts,jsx,tsx,mdx}",
    "./app/**/*.{js,ts,jsx,tsx,mdx}",
  ],
  theme: {
    extend: {
      /* Preflight paints `*, ::before, ::after { border-color: … }` with this,
         so every element that sets a border width without naming a colour was
         getting Tailwind's gray-200 — a cool grey hairline on kraft paper, in
         hundreds of places no component ever asked for. The fallback keeps the
         old value for any context where a deck skin is not active. */
      borderColor: {
        DEFAULT: "var(--at-line, #e5e7eb)",
      },
      colors: {
        void: "var(--void)",
        studio: "var(--studio)",
        panel: "var(--panel)",
        "panel-2": "var(--panel-2)",
        elevated: "var(--elevated)",
        ink: {
          DEFAULT: "var(--ink)",
          soft: "var(--ink-soft)",
          mute: "var(--ink-mute)",
          faint: "var(--ink-faint)",
        },
        lav: {
          50: "var(--lav-50)", 100: "var(--lav-100)", 200: "var(--lav-200)",
          300: "var(--lav-300)", 400: "var(--lav-400)", 500: "var(--lav-500)",
          600: "var(--lav-600)", 700: "var(--lav-700)",
        },
        "bb-pink": {
          200: "var(--pink-200)", 300: "var(--pink-300)", 400: "var(--pink-400)",
          500: "var(--pink-500)", 600: "var(--pink-600)",
        },
        "bb-cyan": {
          200: "var(--cyan-200)", 300: "var(--cyan-300)", 400: "var(--cyan-400)",
          500: "var(--cyan-500)", 600: "var(--cyan-600)",
        },
        good: "var(--good)",
        warn: "var(--warn)",
        bad: "var(--bad)",
        gold: "var(--gold)",
        bg: {
          app: "var(--bg-app)",
          surface: "var(--bg-surface)",
          "surface-hover": "var(--bg-surface-hover)",
          glass: "var(--bg-glass)",
        },
        text: {
          primary: "var(--text-primary)",
          secondary: "var(--text-secondary)",
          tertiary: "var(--text-tertiary)",
          inverse: "var(--text-inverse)",
        },
        border: {
          DEFAULT: "hsl(var(--border) / <alpha-value>)",
          subtle: "var(--border-subtle)",
          highlight: "var(--border-highlight)",
        },
        brand: {
          primary: "var(--accent-primary)",
          cyan: "var(--accent-cyan)",
          pink: "var(--accent-pink)",
        },
        input: "hsl(var(--input) / <alpha-value>)",
        ring: "hsl(var(--ring) / <alpha-value>)",
        background: "hsl(var(--background) / <alpha-value>)",
        foreground: "hsl(var(--foreground) / <alpha-value>)",
        primary: {
          DEFAULT: "hsl(var(--primary) / <alpha-value>)",
          foreground: "hsl(var(--primary-foreground) / <alpha-value>)",
        },
        secondary: {
          DEFAULT: "hsl(var(--secondary) / <alpha-value>)",
          foreground: "hsl(var(--secondary-foreground) / <alpha-value>)",
        },
        destructive: {
          DEFAULT: "hsl(var(--destructive) / <alpha-value>)",
          foreground: "hsl(var(--destructive-foreground) / <alpha-value>)",
        },
        muted: {
          DEFAULT: "hsl(var(--muted) / <alpha-value>)",
          foreground: "hsl(var(--muted-foreground) / <alpha-value>)",
        },
        accent: {
          DEFAULT: "hsl(var(--accent) / <alpha-value>)",
          foreground: "hsl(var(--accent-foreground) / <alpha-value>)",
        },
        popover: {
          DEFAULT: "hsl(var(--popover) / <alpha-value>)",
          foreground: "hsl(var(--popover-foreground) / <alpha-value>)",
        },
        card: {
          DEFAULT: "hsl(var(--card) / <alpha-value>)",
          foreground: "hsl(var(--card-foreground) / <alpha-value>)",
        },
      },
      fontFamily: {
        sans: ["Manrope", "system-ui", "sans-serif"],
        display: ["Quicksand", "system-ui", "sans-serif"],
        mono: ['"JetBrains Mono"', "monospace"],
        pixel: ["Silkscreen", "monospace"],
      },
      borderRadius: {
        xs: "var(--r-xs)",
        sm: "var(--r-sm)",
        md: "var(--r-md)",
        lg: "var(--r-lg)",
        xl: "var(--r-xl)",
        pill: "var(--r-pill)",
        apple: "10px",
      },
      boxShadow: {
        "glow-lav": "var(--glow-lav)",
        "glow-pink": "var(--glow-pink)",
        "glow-cyan": "var(--glow-cyan)",
        apple: "0 1px 3px rgba(0,0,0,.1), 0 1px 2px rgba(0,0,0,.06)",
        "apple-lg":
          "0 10px 15px -3px rgba(0,0,0,.1), 0 4px 6px -2px rgba(0,0,0,.05)",
      },
      screens: {
        xxs: "320px",
        xs: "350px",
        sm2: "425px",
        sm3: "480px",
        sm4: "500px",
      },
    },
  },
  plugins: [],
} satisfies Config;
