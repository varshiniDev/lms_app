// Foundix Academy brand. The logo file is public/logo.png; colours live in tailwind.config.js (brand / accent / tech).
export const BRAND = {
  name: import.meta.env.VITE_COMPANY_NAME || "Foundix Academy",
  short: "Foundix",
  product: "LMS",
  institute: "Tech Learning Institute",
  tagline: "Learn the skills. Build the projects. Launch your tech career.",
  sub: "Live classes, recordings, notes, assignments and progress, all in one place.",
  website: "https://foundixacademy.com",
  logo: "/logo.png",
  year: new Date().getFullYear(),
};
