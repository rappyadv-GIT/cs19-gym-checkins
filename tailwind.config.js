/** Tailwind is compiled ahead of time into public/css/app.css (npm run build:css),
 *  so the server needs no build step and no CDN at runtime. */
module.exports = {
  content: ['./public/**/*.{html,js}'],
  theme: {
    extend: {
      fontFamily: { sans: ['Inter', 'ui-sans-serif', 'system-ui', 'sans-serif'] },
    },
  },
};
