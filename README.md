# celestiq.github.io

My portfolio: [celestiq.github.io](https://celestiq.github.io). A workbench with the things I built on it.

The site is static. Every demo runs in your browser, with no server behind it. It uses Astro, Preact, SVG and canvas. The PeerLink demo runs my Go server as WebAssembly.

## Run it

```bash
npm install
npm run dev
```

## Test it

```bash
npx playwright install chromium webkit
npm run build
npx astro preview --port 4400
node tests/demos.mjs
```

The last command runs in a second terminal. It presses through every demo at phone and desktop sizes.
