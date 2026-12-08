# site-public

Source de schmitech.fr (Astro, FR/EN).

- `npm ci && npm run dev`
- Contenu : `src/data/site.ts` ; captures : `src/assets/captures/<id>.png` (données fictives uniquement).
- `@astrojs/compiler-binding` épinglé en 0.5.1 (`overrides`) : 0.5.3 exige AVX2 et plante sur le serveur de build local.

## Démo krow (`public/krow/`)

Instantané statique du mode démo de krow (données fictives, lecture seule), régénéré depuis le serveur à chaque release de krow :

```sh
python3 -I scripts/krow-demo/build.py <binaire-krow> <dépôt-krow>/catalog /tmp/krow-static
rm -rf public/krow && cp -r /tmp/krow-static public/krow
```

`build.py` refuse d'écrire un instantané contenant une IP privée ou un nom interne (les IP privées sont remplacées par `203.0.113.x`) ; la CI refait le contrôle (`scripts/krow-demo/check.py`).
