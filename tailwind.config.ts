import type { Config } from "tailwindcss";

const config: Config = {
  content: [
    "./app/**/*.{js,ts,jsx,tsx,mdx}",
    "./components/**/*.{js,ts,jsx,tsx,mdx}",
    "./lib/**/*.{js,ts,jsx,tsx,mdx}"
  ],
  theme: {
    extend: {
      colors: {
        ink: "#171717",
        paper: "#f6f4ef",
        coral: "#f46036",
        mint: "#1b998b",
        amber: "#f0a202"
      },
      boxShadow: {
        card: "0 10px 30px rgba(0,0,0,0.12)"
      }
    }
  },
  plugins: []
};

export default config;
