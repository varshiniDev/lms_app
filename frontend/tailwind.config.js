// Foundix Academy theme, taken from the logo: deep navy ("FOUN"), orange ("DIX" and the growth arrow), circuit cyan.
export default {
  content: ["./index.html", "./src/**/*.{js,jsx}"],
  theme: {
    extend: {
      colors: {
        brand: {
          50: "#EEF4FB", 100: "#D6E3F4", 200: "#AEC7E9", 300: "#7FA4D8", 400: "#4D7DC2",
          500: "#2A5EA8", 600: "#1F4C8F", 700: "#1A3F78", 800: "#163463", 900: "#0F2445", 950: "#0A1830",
          DEFAULT: "#1F4C8F", dark: "#163463", soft: "#EEF4FB", orange: "#F26A21",
        },
        accent: { 50: "#FFF3EB", 100: "#FFE1CC", 200: "#FFC199", 300: "#FF9D61", 400: "#F9813A", 500: "#F26A21", 600: "#D95514", 700: "#B44312", DEFAULT: "#F26A21" },
        tech: { 300: "#7DD8F5", 400: "#3CC4F0", 500: "#14AEE0", DEFAULT: "#14AEE0" },
        ink: "#0F2445",
      },
      fontFamily: {
        sans: ["Inter", "system-ui", "sans-serif"],
        display: ["Poppins", "Inter", "system-ui", "sans-serif"],
      },
      keyframes: {
        "quote-in": { from: { opacity: 0, transform: "translateY(10px)" }, to: { opacity: 1, transform: "none" } },
        float: { "0%,100%": { transform: "translateY(0)" }, "50%": { transform: "translateY(-10px)" } },
        progress: { from: { transform: "scaleX(0)" }, to: { transform: "scaleX(1)" } },
      },
      animation: {
        "quote-in": "quote-in .6s cubic-bezier(.2,.7,.2,1) both",
        float: "float 7s ease-in-out infinite",
      },
    },
  },
  plugins: [],
};
