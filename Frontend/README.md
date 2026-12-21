<div align="center">
<img width="1200" height="475" alt="GHBanner" src="https://ai.google.dev/static/site-assets/images/share-ais-513315318.png" />
</div>

# Smart IAQ

The project is organized into `Frontend` (the React/Vite app) and `Backend` (the Express API and project tooling).

View your app in AI Studio: https://ai.studio/apps/029da8f9-b2bf-4f2a-ba17-fc18dd990797

## Run Locally

**Prerequisites:**  Node.js

1. Run `npm install` in both the `Backend` and `Frontend` directories.
2. Copy [`Backend/.env.example`](../Backend/.env.example) to `Backend/.env` and configure the values you need.
3. Run `npm run dev` from `Backend`.

To create a production frontend build, run `npm run build` from `Backend`. The generated files are written to `Frontend/dist`.
