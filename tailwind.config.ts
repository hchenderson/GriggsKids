import type { Config } from "tailwindcss";

const config: Config = {
  content: ["./src/**/*.{js,ts,jsx,tsx,mdx}"],
  theme: {
    extend: {
      colors: {
        ink: "#15263B",
        canvas: "#F4F7F9",
        ocean: {
          50: "#ECF8F8",
          100: "#D4EFEF",
          500: "#167F83",
          600: "#11696D",
          700: "#0E565A"
        },
        coral: {
          50: "#FFF2EE",
          500: "#E36548",
          600: "#C94E32"
        },
        sun: "#F4C95D"
      },
      boxShadow: {
        soft: "0 12px 40px rgba(21, 38, 59, 0.08)"
      },
      borderRadius: {
        "4xl": "2rem"
      }
    }
  },
  plugins: []
};

export default config;
