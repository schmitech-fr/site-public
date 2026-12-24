// The three extras the demo carries. Imported one by one, so the others stay out of the bundle.
import { argocd } from '../app/extras/argocd';
import { cnpg } from '../app/extras/cnpg';
import { redis } from '../app/extras/redis';

export const extras = [argocd, cnpg, redis];
