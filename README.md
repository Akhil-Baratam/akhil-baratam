# Akhil Baratam · personal site

A two-page portfolio. `index.html` is the home page and `projects.html` holds five projects, each with an
architecture map (SVG) that draws itself in as you scroll, then plays traffic flows you can switch between.
Behind both pages, a Three.js network of instanced servers, laptops, databases, routers and containers, cabled
together with packets running along the links, re-forms into a new shape for each section, with GSAP
ScrollTrigger and SplitText for scroll choreography and Lenis for smooth scrolling.

## Run

```bash
npm install
npm run dev       # http://localhost:5173
npm run build     # static site in dist/
npm run preview   # serve dist/ on http://localhost:4173
```

## Deploy (Vercel)

Live at https://akhil-baratam.vercel.app. Pushing to `main` deploys production; other branches get preview
deployments. `vercel.json` sets the framework (Vite), the build (`npm run build`, output `dist`), long cache
headers for hashed assets and fonts, and basic security headers. No environment variables are needed.

If the site moves to another domain, update the canonical, `og:url` and image addresses in both HTML files,
and `public/robots.txt` and `public/sitemap.xml`.

## Performance notes

- All content is plain HTML, so it is readable and indexable without JavaScript.
- CSS is inlined into each HTML page at build time; fonts are self-hosted, subset to Latin and preloaded.
- The 3D scene is a separate chunk, loaded on the first interaction (on desktop also 2.5 s after load), with
  shaders compiled asynchronously. It is skipped on Data Saver, very low-memory devices and without WebGL.
- Phones get fewer devices, one cable per device, fewer packets and a capped pixel ratio. `prefers-reduced-motion` gets a still 3D
  frame per section and no animation.
- Rendering pauses when the tab is hidden; map animations pause when the map is off screen.

## Edit content

Text lives in `index.html` and `projects.html`. Each architecture map is data in `src/maps/defs.ts` (zones, nodes,
edges with a build step, flows and the build log); `src/maps/engine.ts` draws and animates it. The 3D formations are
in `src/scene.ts`, shared page setup in `src/common.ts`, and page scripts in `src/main.ts` and `src/projects.ts`.
