# Wish on a Geminid

A moonless lakeside view of the Geminid meteor shower for December 13–14, 2026. The supplied landscape, mist, and vegetation are layered with a Canvas 2D sky and lake surface. The wish form validates input in the browser and keeps the text in the field during Stage 1.

## Run locally

Use Node.js 22.12 or newer.

```sh
npm ci
npm run dev
```

## Build

```sh
npm run build
npm run preview
```

Vite writes the production files to `dist/`. The Vercel configuration uses that directory and the same build command. The site uses local assets and respects the visitor’s reduced-motion setting.
