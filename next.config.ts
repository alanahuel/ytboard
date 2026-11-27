import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  cacheComponents: true,
  partialPrefetching: true,
  // App de escritorio (Electron, como Naipes): `next build` deja en .next/standalone un
  // server.js autocontenido que electron/main.cjs arranca en 127.0.0.1.
  output: "standalone",
  // Nunca empaquetar datos locales ni secretos dentro de la app.
  outputFileTracingExcludes: {
    "*": [
      "./data/**/*",
      "./.env*",
      "./dist/**/*",
      "./.desktop/**/*",
      // db.ts y obsidian.ts usan process.cwd(): el trazado arrastraría todo el
      // repositorio. El servidor solo necesita .next y node_modules.
      "./app/**/*",
      "./components/**/*",
      "./hooks/**/*",
      "./lib/**/*",
      "./scripts/**/*",
      "./electron/**/*",
      "./build/**/*",
      "./*.{md,mjs,yaml,yml,lock,tsbuildinfo}",
      "./{tsconfig,components}.json",
      "./{next.config,next-env.d}.ts",
      // Sin next/image: sharp (~60 MB nativos) no hace falta en la app.
      "./node_modules/.pnpm/sharp@*/**",
      "./node_modules/.pnpm/@img+sharp*/**",
    ],
  },
  images: { unoptimized: true },
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
