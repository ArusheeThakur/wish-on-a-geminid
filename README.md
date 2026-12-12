# Wish on a Geminid

A moonless lakeside view of the Geminid meteor shower for December 13–14, 2026. Canvas 2D animates the sky and lake surface over the supplied landscape. Release a wish to watch its letters gather into a golden meteor, followed by a brief silver shower.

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

Vite writes the production files to `dist/`. The Vercel configuration uses that directory and the same build command. Wishes stay in browser memory for the duration of the interaction. Visitors who prefer reduced motion see a gentle crossfade to the confirmation.
