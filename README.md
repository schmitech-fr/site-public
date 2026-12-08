# site-public

Source de schmitech.fr (Astro, FR/EN).

- `npm ci && npm run dev`
- Contenu : `src/data/site.ts` ; captures : `src/assets/captures/<id>.png` (données fictives uniquement).
- `@astrojs/compiler-binding` épinglé en 0.5.1 (`overrides`) : 0.5.3 exige AVX2 et plante sur le serveur de build local.
