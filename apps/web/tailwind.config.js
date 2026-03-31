/** @type {import('tailwindcss').Config} */
export default {
  content: ["./index.html", "./src/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        base: "#101113",
        panel: "#181b20",
        ink: "#f5f2eb",
        ember: "#ef7f3b",
        aqua: "#7dd8d2",
        lime: "#c7ff64",
        steel: "#8a93a5"
      },
      fontFamily: {
        display: ["'Bebas Neue'", "sans-serif"],
        body: ["'Manrope'", "sans-serif"]
      },
      boxShadow: {
        panel: "0 24px 80px rgba(0,0,0,0.34)"
      }
    }
  },
  plugins: []
};
