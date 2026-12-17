/** @type {import('tailwindcss').Config} */
export default {
  darkMode: ["class"],
  // Without this, iPad Safari spends the first tap on the hover style and needs a second tap to click.
  future: { hoverOnlyWhenSupported: true },
  content: [
    "./pages/**/*.{ts,tsx}",
    "./components/**/*.{ts,tsx}",
    "./app/**/*.{ts,tsx}",
    "./src/**/*.{ts,tsx}",
  ],
  theme: {
    extend: {
      colors: {
        // shadcn-compatible aliases (drive existing primitives)
        border: "var(--border)",
        input: "var(--input)",
        ring: "var(--ring)",
        background: "var(--background)",
        foreground: "var(--foreground)",
        primary: {
          DEFAULT: "var(--primary)",
          foreground: "var(--primary-foreground)",
        },
        secondary: {
          DEFAULT: "var(--secondary)",
          foreground: "var(--secondary-foreground)",
        },
        destructive: {
          DEFAULT: "var(--destructive)",
          foreground: "var(--destructive-foreground)",
        },
        muted: {
          DEFAULT: "var(--muted)",
          foreground: "var(--muted-foreground)",
        },
        accent: {
          DEFAULT: "var(--accent)",
          foreground: "var(--accent-foreground)",
        },
        popover: {
          DEFAULT: "var(--popover)",
          foreground: "var(--popover-foreground)",
        },
        card: {
          DEFAULT: "var(--card)",
          foreground: "var(--card-foreground)",
        },
        sidebar: {
          DEFAULT: "var(--sidebar)",
          foreground: "var(--sidebar-foreground)",
          primary: "var(--sidebar-primary)",
          "primary-foreground": "var(--sidebar-primary-foreground)",
          accent: "var(--sidebar-accent)",
          "accent-foreground": "var(--sidebar-accent-foreground)",
          border: "var(--sidebar-border)",
          ring: "var(--sidebar-ring)",
        },
        chart: {
          1: "var(--chart-1)",
          2: "var(--chart-2)",
          3: "var(--chart-3)",
          4: "var(--chart-4)",
          5: "var(--chart-5)",
        },

        // Setlify semantic tokens (DESIGN.md canonical names)
        surface: {
          sunken: "var(--bg-sunken)",
          base: "var(--bg-base)",
          elevated: "var(--bg-elevated)",
          overlay: "var(--bg-overlay)",
        },
        fg: {
          DEFAULT: "var(--fg-default)",
          muted: "var(--fg-muted)",
          dim: "var(--fg-dim)",
          "on-accent": "var(--fg-on-accent)",
        },
        hairline: {
          DEFAULT: "var(--border-hairline)",
          strong: "var(--border-strong)",
        },
        honey: {
          DEFAULT: "var(--accent-honey)",
          muted: "var(--accent-honey-muted)",
          soft: "var(--accent-honey-soft)",
        },
        coral: {
          DEFAULT: "var(--semantic-destructive)",
          soft: "var(--semantic-destructive-soft)",
        },
      },
      borderRadius: {
        none: "0px",
        sm: "var(--radius-sm)",
        DEFAULT: "var(--radius-md)",
        md: "var(--radius-md)",
        lg: "var(--radius-lg)",
        xl: "var(--radius-lg)",
        "2xl": "var(--radius-lg)",
        full: "9999px",
      },
      fontFamily: {
        sans: ["var(--font-sans)"],
        mono: ["var(--font-mono)"],
        serif: ["var(--font-sans)"],
      },
      fontSize: {
        // Setlify fixed scale (1.18 ratio). Heights in line-height.
        "display": ["1.625rem", { lineHeight: "1.15", letterSpacing: "-0.015em", fontWeight: "600" }],
        "headline": ["1.25rem", { lineHeight: "1.25", letterSpacing: "-0.01em", fontWeight: "600" }],
        "title": ["0.9375rem", { lineHeight: "1.35", letterSpacing: "-0.005em", fontWeight: "600" }],
        "body": ["0.875rem", { lineHeight: "1.55", letterSpacing: "0" }],
        "label": ["0.75rem", { lineHeight: "1.3", letterSpacing: "0.005em", fontWeight: "500" }],
        // Generic shadcn scale kept for legacy components; routed to the system
        xs: ["0.75rem", { lineHeight: "1.3" }],
        sm: ["0.8125rem", { lineHeight: "1.4" }],
        base: ["0.875rem", { lineHeight: "1.55" }],
        lg: ["0.9375rem", { lineHeight: "1.4" }],
        xl: ["1rem", { lineHeight: "1.35" }],
        "2xl": ["1.25rem", { lineHeight: "1.25" }],
        "3xl": ["1.625rem", { lineHeight: "1.15" }],
        "4xl": ["2rem", { lineHeight: "1.1" }],
      },
      boxShadow: {
        none: "none",
        "ambient-low": "var(--shadow-ambient-low)",
        "ambient-modal": "var(--shadow-ambient-modal)",
        // shadcn aliases — funneled to the two real shadows
        xs: "var(--shadow-ambient-low)",
        sm: "var(--shadow-ambient-low)",
        DEFAULT: "var(--shadow-ambient-low)",
        md: "var(--shadow-ambient-low)",
        lg: "var(--shadow-ambient-modal)",
        xl: "var(--shadow-ambient-modal)",
        "2xl": "var(--shadow-ambient-modal)",
      },
      transitionTimingFunction: {
        "out-quart": "cubic-bezier(0.25, 1, 0.5, 1)",
      },
      transitionDuration: {
        fast: "150ms",
        medium: "200ms",
      },
      keyframes: {
        "fade-in": {
          from: { opacity: "0" },
          to: { opacity: "1" },
        },
        "slide-up": {
          from: { opacity: "0", transform: "translateY(4px)" },
          to: { opacity: "1", transform: "translateY(0)" },
        },
      },
      animation: {
        "fade-in": "fade-in 200ms cubic-bezier(0.25, 1, 0.5, 1)",
        "slide-up": "slide-up 200ms cubic-bezier(0.25, 1, 0.5, 1)",
      },
    },
  },
  plugins: [
    require("tailwindcss-animate"),
    // Screen width says nothing about the input: an iPad is wider than `md` and has no mouse.
    require("tailwindcss/plugin")(({ addVariant }) => {
      addVariant("touch", "@media (pointer: coarse)");
      addVariant("mouse", "@media (hover: hover) and (pointer: fine)");
    }),
  ],
};
