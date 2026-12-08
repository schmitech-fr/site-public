export type Lang = 'fr' | 'en';
type T = Record<Lang, string>;

export const ALPHA_GROUP = 'https://groups.google.com/g/schmitech-alpha';
export const playTesting = (pkg: string) => `https://play.google.com/apps/testing/${pkg}`;
export const GITHUB = 'https://github.com/schmitech-fr';

export const ui = {
  role: { fr: 'Développement et infrastructure', en: 'Software and infrastructure' },
  product: { fr: 'Produit', en: 'Product' },
  android: { fr: 'Android', en: 'Android' },
  tools: { fr: 'Outils', en: 'Tools' },
  stack: { fr: 'Stack', en: 'Stack' },
  alpha: { fr: 'Accès alpha', en: 'Alpha access' },
  alphaTitle: { fr: "Demander l'accès à l'alpha", en: 'Request alpha access' },
  play: { fr: 'Google Play', en: 'Google Play' },
  playTitle: { fr: "Installer l'alpha (après avoir rejoint le groupe)", en: 'Install the alpha (once in the group)' },
  privacy: { fr: 'Confidentialité des applis', en: 'App privacy' },
  shot: { fr: 'Capture', en: 'Screenshot' },
} satisfies Record<string, T>;

export interface Link { label: T | string; href: string; title?: T }
// repo: only for a PUBLIC repository (owner/name). It renders the GitHub link;
// CI (scripts/check-public-repos.mjs) fails if it is not public.
export interface Project { id: string; name: string; meta: T; desc: T; links?: Link[]; pkg?: string; repo?: string }
export const githubLink = (p: Project): Link[] => (p.repo ? [{ label: 'GitHub', href: `https://github.com/${p.repo}` }] : []);

export const kubetower: Project = {
  id: 'kubetower',
  name: 'KubeTower',
  meta: { fr: 'Open source · Go · Windows, macOS, Linux, dans le cluster', en: 'Open source · Go · Windows, macOS, Linux, in-cluster' },
  desc: {
    fr: 'Console Kubernetes pour le poste et le cluster, SSO dans le cluster. Extras : supervision des CronJobs, ajustement des requests et limits.',
    en: 'Kubernetes console for the desktop and the cluster, with in-cluster SSO. Extras: CronJob monitoring, requests and limits right-sizing.',
  },
  links: [
    { label: { fr: 'Démo', en: 'Demo' }, href: '/kubetower/' },
    { label: { fr: 'Site', en: 'Website' }, href: 'https://thonicdev.github.io/kubetower-site/' },
  ],
  repo: 'thonicdev/kubetower',
};

export const android: Project[] = [
  { id: 'mon-garage', name: 'Mon Garage', pkg: 'fr.schmitech.garage', meta: { fr: 'Flutter · alpha', en: 'Flutter · alpha' },
    desc: { fr: 'Carnet auto et moto : carburant, entretien, coût total.', en: 'Car and motorcycle logbook: fuel, maintenance, total cost.' } },
  { id: 'coach', name: 'Coach', pkg: 'fr.schmitech.coach', meta: { fr: 'Flutter · alpha', en: 'Flutter · alpha' },
    desc: { fr: 'Suivi de course à pied, 100 % local.', en: 'Running log, fully on-device.' } },
  { id: 'hopssh', name: 'hopssh', pkg: 'fr.schmitech.hopssh', meta: { fr: 'Go, Flutter · Android et Windows · alpha', en: 'Go, Flutter · Android and Windows · alpha' },
    desc: { fr: 'Machines SSH, SSM, Kubernetes et Proxmox, snippets et terminal.', en: 'SSH, SSM, Kubernetes and Proxmox machines, snippets and terminal.' } },
  { id: 'my-devops', name: 'My-DevOps', pkg: 'fr.schmitech.mydevops',
    links: [{ label: { fr: 'Démo', en: 'Demo' }, href: '/my-devops/' }], meta: { fr: 'Flutter · alpha', en: 'Flutter · alpha' },
    desc: { fr: 'État d’une stack DevOps auto-hébergée : Argo CD, Grafana, Vault, Proxmox…', en: 'Status of a self-hosted DevOps stack: Argo CD, Grafana, Vault, Proxmox…' } },
  { id: 'budget', name: 'Budget', pkg: 'fr.schmitech.budget', meta: { fr: 'Flutter · alpha', en: 'Flutter · alpha' },
    desc: { fr: 'Enveloppes, patrimoine, prévisions, sur le téléphone.', en: 'Envelopes, net worth, forecasts, on the phone.' } },
];

export const tools: Project[] = [
  { id: 'krow', name: 'krow',
    links: [{ label: { fr: 'Démo', en: 'Demo' }, href: '/krow/' }], meta: { fr: 'Go · Kubernetes', en: 'Go · Kubernetes' },
    desc: { fr: 'Code, paramètres et planning deviennent un Job Kubernetes ; chaque exécution est archivée.', en: 'Code, parameters and a schedule become a Kubernetes Job; every run is archived.' } },
  { id: 'notes', name: 'Notes', meta: { fr: 'Go, React · auto-hébergé', en: 'Go, React · self-hosted' },
    desc: { fr: 'Notes hors ligne, synchronisées, carnets chiffrés de bout en bout.', en: 'Offline notes, synced, end-to-end encrypted notebooks.' } },
];

export const stack: string[] = ['Kubernetes', 'Helm', 'Argo CD', 'Proxmox', 'Terraform', 'Keycloak', 'PostgreSQL', 'Prometheus', 'Go', 'Flutter', 'TypeScript'];

// V0: hidden. Text badges only (no Linux Foundation logos).
export const certs: string[] = [];
