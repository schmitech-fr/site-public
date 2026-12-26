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

`build.py` refuse d'écrire un instantané contenant une IP privée ou un nom interne (les IP privées sont remplacées par `203.0.113.x`) ; la CI refait le contrôle (`scripts/demo-guard.py check`).

## Démo My-DevOps (`public/my-devops/`)

Build Flutter web du mode démo (copie jetable du dépôt, démo activée d'office par `--dart-define`), à refaire à chaque release :

```sh
scripts/my-devops-demo/build.sh <dépôt-my-devops> <flutter> /tmp/md-static
rm -rf public/my-devops && cp -r /tmp/md-static public/my-devops
```

## Démo KubeTower (`public/kubetower/`)

Console réelle (tag de release) servie comme dans un cluster, en lecture seule. Tout vient d'un seul cluster inventé, `scripts/kubetower-demo/world.ts` (graine fixe, dates relatives à l'ouverture) : listes, fiches, journaux, Helm, Argo CD, Postgres, Redis et Kafka en découlent. Écritures, terminaux et valeurs de secrets refusés ; aucune requête ne sort de la page (CSP). AGPL-3.0 : le badge mène à la source de la démo, à celle de la console, à `LICENSE.txt` et à `THIRD_PARTY_NOTICES.txt`, écrit par `build.sh` d'après les bibliothèques du build.

`build.sh` lance `world.test.ts` (cohérence des pages entre elles) avant de construire. Sur la démo servie : `walk.mjs` (toutes les pages, échoue sur une lecture sans réponse) et `act.mjs` (gestes d'un visiteur).

```sh
scripts/kubetower-demo/build.sh <clone-kubetower> 0.10.1 /tmp/kt-static
rm -rf public/kubetower && cp -r /tmp/kt-static public/kubetower
```
