export type Lang = 'fr' | 'en';
type T = Record<Lang, string>;

export const ALPHA_GROUP = 'https://groups.google.com/g/schmitech-alpha';
export const playTesting = (pkg: string) => `https://play.google.com/apps/testing/${pkg}`;
export const GITHUB = 'https://github.com/schmitech-fr';
// Donation link: Thomas creates the account and gives the URL. Empty: no support link at all.
export const SUPPORT_URL = '';

export const ui = {
  role: { fr: 'Développement et infrastructure', en: 'Software and infrastructure' },
  product: { fr: 'Produit', en: 'Product' },
  android: { fr: 'Android', en: 'Android' },
  game: { fr: 'Jeu', en: 'Game' },
  tools: { fr: 'Outils', en: 'Tools' },
  alpha: { fr: 'Accès alpha', en: 'Alpha access' },
  alphaTitle: { fr: "Demander l'accès à l'alpha", en: 'Request alpha access' },
  play: { fr: 'Google Play', en: 'Google Play' },
  playTitle: { fr: "Installer l'alpha (après avoir rejoint le groupe)", en: 'Install the alpha (once in the group)' },
  privacy: { fr: 'Confidentialité des applis', en: 'App privacy' },
  shot: { fr: 'Capture', en: 'Screenshot' },
  apple: { fr: 'iOS · bientôt', en: 'iOS · soon' },
  soonTitle: { fr: 'En préparation', en: 'In the works' },
  support: { fr: 'Soutenir', en: 'Support' },
  close: { fr: 'Fermer', en: 'Close' },
  prev: { fr: 'Capture précédente', en: 'Previous screenshot' },
  next: { fr: 'Capture suivante', en: 'Next screenshot' },
  supportWhy: { fr: 'Les dons paient la signature des applis : compte Apple Developer (99 $/an) pour iOS et macOS, certificat Windows.', en: 'Donations pay for code signing: an Apple Developer account ($99/year) for iOS and macOS, a Windows certificate.' },
} satisfies Record<string, T>;

export interface Link { label: T | string; href: string; title?: T }
// repo: only for a PUBLIC repository (owner/name). It renders the GitHub link;
// CI (scripts/check-public-repos.mjs) fails if it is not public.
export interface Project { id: string; name: string; meta: T; desc: T; tags?: { fr: string[]; en: string[] }; links?: Link[]; pkg?: string; repo?: string }
export const githubLink = (p: Project): Link[] => (p.repo ? [{ label: 'GitHub', href: `https://github.com/${p.repo}` }] : []);

export const kubetower: Project = {
  id: 'kubetower',
  name: 'KubeTower',
  meta: { fr: 'Go, React · Windows, macOS, Linux, dans le cluster', en: 'Go, React · Windows, macOS, Linux, in-cluster' },
  desc: { fr: 'Une console Kubernetes complète, sur le poste ou dans le cluster : vue d’ensemble, ressources, logs et shell, connexion SSO pour toute l’équipe. Les extras ajoutent le suivi des CronJobs et l’ajustement des requests et limits.', en: 'A full Kubernetes console, on the desktop or in the cluster: overview, resources, logs and shell, SSO sign-in for the whole team. Extras add CronJob monitoring and requests and limits right-sizing.' },
    tags: { fr: ['Kubernetes', 'multi-cluster', 'SSO', 'open source'], en: ['Kubernetes', 'multi-cluster', 'SSO', 'open source'] },
  links: [
    { label: { fr: 'Démo', en: 'Demo' }, href: 'https://thonicdev.github.io/kubetower-site/demo/' },
    { label: { fr: 'Site', en: 'Website' }, href: 'https://thonicdev.github.io/kubetower-site/' },
  ],
  repo: 'thonicdev/kubetower',
};

export const android: Project[] = [
  { id: 'mon-garage', name: 'Mon Garage', pkg: 'fr.schmitech.garage', meta: { fr: 'Flutter · alpha', en: 'Flutter · alpha' },
    desc: { fr: 'Le carnet de bord de vos véhicules : pleins, consommation, entretien, assurance et rappels avant échéance. Le coût réel au kilomètre, sans compte ni cloud.', en: 'Your vehicles’ logbook: fuel, consumption, maintenance, insurance and reminders before deadlines. The real cost per kilometre, no account, no cloud.' },
    tags: { fr: ['auto et moto', 'rappels', 'sans compte'], en: ['car and motorcycle', 'reminders', 'no account'] } },
  { id: 'coach', name: 'Coach', pkg: 'fr.schmitech.coach', meta: { fr: 'Flutter · alpha', en: 'Flutter · alpha' },
    desc: { fr: 'Un coach de course à pied dans la poche : objectif de course, séance du jour, charge d’entraînement, temps prédits et usure des chaussures. Tout reste sur le téléphone.', en: 'A running coach in your pocket: race goal, today’s session, training load, predicted times and shoe wear. Everything stays on the phone.' },
    tags: { fr: ['course à pied', 'plan d’entraînement', '100 % local'], en: ['running', 'training plan', 'on-device'] } },
  { id: 'hopssh', name: 'hopssh', pkg: 'fr.schmitech.hopssh', meta: { fr: 'Go, Flutter · aussi sur Windows · alpha', en: 'Go, Flutter · also on Windows · alpha' },
    desc: { fr: 'Toutes vos machines à portée de doigt : SSH, AWS SSM, Kubernetes et Proxmox, avec des snippets prêts à lancer sur plusieurs cibles et une confirmation avant la prod.', en: 'All your machines at your fingertips: SSH, AWS SSM, Kubernetes and Proxmox, with ready-to-run snippets across several targets and a confirmation before production.' },
    tags: { fr: ['SSH', 'snippets', 'multi-cibles'], en: ['SSH', 'snippets', 'multi-target'] } },
  { id: 'my-devops', name: 'My-DevOps', pkg: 'fr.schmitech.mydevops',
    links: [{ label: { fr: 'Démo', en: 'Demo' }, href: '/my-devops/' }], meta: { fr: 'Flutter · alpha', en: 'Flutter · alpha' },
    desc: { fr: 'Votre stack DevOps d’un coup d’œil : Argo CD, Grafana, Vault, Proxmox, Kubernetes et une dizaine d’autres outils, avec les alertes et le fil d’activité.', en: 'Your DevOps stack at a glance: Argo CD, Grafana, Vault, Proxmox, Kubernetes and a dozen more tools, with alerts and an activity feed.' },
    tags: { fr: ['supervision', 'alertes', 'auto-hébergé'], en: ['monitoring', 'alerts', 'self-hosted'] } },
  { id: 'money', name: 'Money', pkg: 'fr.schmitech.money', meta: { fr: 'Flutter · alpha', en: 'Flutter · alpha' },
    desc: { fr: 'Votre budget par enveloppes : dépenses, opérations programmées et rappels, reste à vivre, des réserves pour chaque projet, un objectif d’épargne et le bilan de l’année. Aucun compte à créer, aucune pub.', en: 'Envelope budgeting: spending, scheduled payments and reminders, what’s left to live on, reserves for each plan, a savings goal and the year in review. No account to create, no ads.' },
    tags: { fr: ['enveloppes', 'réserves', 'rappels'], en: ['envelopes', 'reserves', 'reminders'] } },
];

// pkg (alpha and Google Play links) comes with the first alpha release.
export const game: Project = {
  id: 'rempart',
  name: 'Dernier Rempart',
  meta: { fr: 'Godot · Android · bientôt', en: 'Godot · Android · soon' },
  desc: { fr: 'Une défense de tours en 3D : douze cartes de campagne, dix tours, trois héros et un village à bâtir, dont vous dessinez vous-même le chemin. Hors ligne, sans pub ni achat.', en: 'A 3D tower defence game: twelve campaign maps, ten towers, three heroes and a village to build, whose path you draw yourself. Offline, no ads, no purchases. In French.' },
  tags: { fr: ['défense de tours', 'village', 'hors ligne'], en: ['tower defence', 'village', 'offline'] },
};

export const tools: Project[] = [
  { id: 'krow', name: 'krow',
    repo: 'schmitech-fr/krow',
    links: [{ label: { fr: 'Démo', en: 'Demo' }, href: '/krow/' }], meta: { fr: 'Go', en: 'Go' },
    desc: { fr: 'Kubernetes exécute, krow n’exécute rien : du code depuis Git, un runtime, des paramètres et un planning deviennent un Job ou un CronJob. Chaque exécution, playbooks Ansible compris, reste archivée.', en: 'Kubernetes executes, krow executes nothing: code from Git, a runtime, parameters and a schedule become a Job or a CronJob. Every run, Ansible playbooks included, stays archived.' },
    tags: { fr: ['Kubernetes', 'Jobs', 'historique', 'open source'], en: ['Kubernetes', 'Jobs', 'history', 'open source'] } },
  { id: 'kubecron', name: 'KubeCron',
    repo: 'schmitech-fr/kubecron',
    meta: { fr: 'Go, htmx', en: 'Go, htmx' },
    desc: { fr: 'Tous les CronJobs de vos clusters sur un écran : logs en direct, historique, alertes Slack ou Teams quand un run échoue ou se bloque. Seul, ou comme extra de KubeTower.', en: 'Every CronJob of your clusters on one screen: live logs, history, Slack or Teams alerts when a run fails or gets stuck. On its own, or as a KubeTower extra.' },
    tags: { fr: ['Kubernetes', 'CronJobs', 'alertes', 'open source'], en: ['Kubernetes', 'CronJobs', 'alerts', 'open source'] } },
  { id: 'claude-plugins', name: 'Plugins Claude Code', meta: { fr: 'Claude Code · Python, Bash', en: 'Claude Code · Python, Bash' },
    desc: { fr: 'Ma boîte à outils pour Claude Code, en marketplace de plugins : charts Helm d’un dépôt GitOps mis à jour sans perdre les personnalisations, tous les clones git synchronisés d’un coup, audit de code, et une status line avec coût et quotas.', en: 'My Claude Code toolbox, as a plugin marketplace: a GitOps repo’s Helm charts updated without losing customizations, every git clone synced at once, code audits, and a status line with cost and quotas.' },
    tags: { fr: ['Claude Code', 'GitOps', 'Helm', 'automatisation'], en: ['Claude Code', 'GitOps', 'Helm', 'automation'] } },
  { id: 'notes', name: 'Notes', meta: { fr: 'Go, React', en: 'Go, React' },
    desc: { fr: 'Vos notes partout, même hors ligne : synchronisation entre appareils, édition à plusieurs en temps réel et carnets chiffrés de bout en bout, sur votre serveur.', en: 'Your notes everywhere, even offline: sync across devices, real-time collaborative editing and end-to-end encrypted notebooks, on your own server.' },
    tags: { fr: ['hors ligne', 'temps réel', 'chiffré', 'auto-hébergé'], en: ['offline', 'real-time', 'encrypted', 'self-hosted'] } },
];


// V0: hidden. Text badges only (no Linux Foundation logos).
export const certs: string[] = [];
