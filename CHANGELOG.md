# CHANGELOG — REFONTIQ Virtual Office 3D

Toutes les versions suivent [Semantic Versioning](https://semver.org/) et [Keep a Changelog](https://keepachangelog.com/).

---

## [Unreleased] — Correctifs

- Sécurité : injection d'option bloquée (`--`), liste fermée des modes, contrôle `Host`/`Origin`.
- Missions : arrêt réel du processus, lecture de `stderr`, détection des outils.
- Sessions : lecture de la fin des journaux, événements temps réel.
- Interface : lancement et arrêt des missions, liste des projets, reconnexion, scène 3D chargée à part.
- Configuration : plus de chemins personnels codés en dur ; `PROJETS_ROOT` ou `projects_root`.

### Stabilisation du lint frontend (commit `5c3adb4`)

- `AgentCharacters.tsx` : dépendance `agent` ajoutée au `useEffect` de déplacement vers le poste.
- `CameraController.tsx` : directives oxlint ciblées sur la mutation de `camera` dans `useFrame` (pattern canonique React Three Fiber).
- Lint frontend à 0 avertissement, build Vite et tests Rust inchangés.

### Lancement de mission depuis la scène 3D (commit `a2d2e28`)

- Store : `missionDraftOpen` / `missionDraftDepartment` + actions `openMissionDraft` / `closeMissionDraft`.
- Panneau de détail (agent sélectionné en 3D) : bouton « Lancer une mission pour <agent> » qui ouvre le formulaire de mission avec le département de l'agent pré-sélectionné.
- Parcours validé : clic sur un agent → panneau de détail → bouton → formulaire pré-rempli (projet et permissions restant à renseigner par l'utilisateur).

### Code-splitting frontend (chunk `vendor-three`)

- `vite.config.ts` : `build.rolldownOptions.output.manualChunks` en fonction (Rolldown, Vite 8) qui regroupe `three` et ses sous-chemins dans un chunk partagé `vendor-three` ; `chunkSizeWarningLimit` fixé à 800 (three.js seul fait ~750 kB, inhérent à la bibliothèque).
- Résultat du build de production : `index` 239 kB, `Scene` ramené de 966 à 214 kB (three.js extrait), `vendor-three` 752 kB (189 kB gzippé) chargé à la demande avec la scène et cacheable par le navigateur.
- `tsc -b`, `vite build` et `oxlint` à 0 erreur / 0 avertissement.

### Tests E2E Playwright (5 scénarios)

- Cadre E2E dédié dans `frontend/e2e/` : config `playwright.config.ts`, 4 specs, scripts npm `test:e2e` / `test:e2e:report`.
- Serveur mock du contrat backend (`e2e/mock-server.mjs`, port `E2E_API_PORT` défaut 8899) : routes REST `/api/*` + WebSocket `/api/ws` fidèles au backend réel, données fixes et état de mission déterministe ; points de contrôle `POST /__test/reset` (isolation entre specs) et `POST /__test/drop-ws` (scénario de reconnexion).
- Scénarios testés (5 tests, exécution ≈ 28 s, séquentiels `workers: 1`) :
  - `observation` : chargement, connexion WebSocket, tableau de bord (agents, activité, missions actives), sélection d'un département depuis la barre latérale → panneau de détail de l'agent.
  - `mission` : parcours « lancer une mission depuis la scène 3D » (bouton du panneau de détail → formulaire pré-rempli → choix projet + instruction → lancement → ligne de mission active + notification).
  - `interruption` : arrêt d'une mission en cours depuis le panneau → suppression de la ligne + notification de statut interrompue.
  - `reconnexion` : rupture du flux WebSocket (mock `/__test/drop-ws`) → statut « Déconnecté » puis rétablissement automatique « Connecté au backend ».
- `tsc -b`, `vite build`, `oxlint` et `cargo test --locked` inchangés / toujours verts.

---

## [0.5.0] — 2026-12-31 — PHASE 4 : Synchronisation temps réel

### Ajouté
- **Store Zustand étendu** : `linkSessionToAgent`, `syncSessionsToAgents`, `updateAgentFromSession`
- **Mapping automatique** sessions VS Code → agents 3D
- **Fonction `mapSessionStatusToAgentState`** : `busy→active`, `idle→available`, `waiting→waiting`, `error→error`, `completed→completed`, `disconnected→disconnected`
- **WebSocket event `session`** → synchronisation immédiate des agents
- **Détection nouvelle session** : mission lancée crée session distincte observée automatiquement

### Modifié
- `App.tsx` : appelle `syncSessionsToAgents()` au chargement initial et sur chaque event `session`
- `AgentCharacters.tsx` : animations réagissent aux états synchronisés (bob, particules, pulse)

### Validé
- 3 sessions observées simultanément (2 VS Code + 1 mission)
- Mission `b0a2e7f0...` → session `307b5533-ef37...` détectée avec `lastTool: "Bash"`, `status: "busy"`

---

## [0.4.0] — 2026-12-31 — PHASE 3 : Entreprise 3D complète

### Ajouté
- **`CameraController.tsx`** : dual-mode caméra (isométrique/immersive) avec transitions fluides (lerp)
- **`ImmersiveControls`** : navigation libre WASD + souris (PointerLock) à hauteur humaine (1.7m)
- **Suivi d'agent** : caméra suit agent sélectionné en mode immersive (position + rotation)
- **Animations agents** (`AgentCharacters.tsx`) :
  - Flottement vertical (bob) pour états actifs
  - Particules orbitantes pour collaboration
  - Pulse d'échelle selon activité
  - Rotation aléatoire initiale

### Modifié
- `App.tsx` : `<OrbitControls>` conditionnel (isométrique only), `<ImmersiveControls>` (immersive only), `<CameraController>` toujours
- `OfficeBuilding.tsx` : inchangé (bâtiment 4 étages, 8 départements, bureaux, écrans, chaises, couloirs, toit)

### Build
- Frontend : 1.18 MB (gz: 322 KB) — code-split recommandé ultérieurement

---

## [0.3.0] — 2026-12-31 — PHASE 2 : Connexion Claude Code réelle

### Ajouté
- **Backend observation** : lecture `~/.claude/sessions/*.json` (registre live) + JSONL `tail -F` (enrichissement `lastTool`, `assistantMsgs`)
- **Backend lancement mission** : `claude -p --output-format stream-json --verbose --include-partial-messages --session-id <uuid> --permission-mode <mode>`
- **Validation chemins** : `canonical()` normalise (minuscules, slash) pour matcher `cfg.projects`
- **Base SQLite** : tables `missions`, `agents`, `authorizations` (audit trail)
- **Bus événements** : `OfficeEvent` broadcast (WebSocket + REST `/api/events`)
- **Découverte** : agents (globaux + plugins ECC/Anthropic), skills, MCP (globaux + projet) — lecture seule, pas de secrets

### Corrigé
- `canonical()` : gère doubles backslashes JSON + lowercase
- `claude -p` : ajout `--verbose` requis pour `stream-json`, passage instruction en argument positionnel
- `validate_project` : comparaison chemins normalisés

### Validé
- 2 sessions VS Code actives détectées (PIDs 16388, 17304)
- 4 missions lancées, 3 terminées avec `exit_code: 0`
- Événements WebSocket reçus : `mission`, `toolUsed`, `session`
- 72 agents ECC + 21 Anthropic découverts, 9 skills globaux, 11 MCP servers

---

## [0.2.0] — 2026-12-31 — PHASE 1 : Fondation backend + frontend

### Backend (Rust/Axum/Tokio)
- `Cargo.toml` : axum, tokio, serde, rusqlite, uuid, sysinfo, chrono, tracing, tower-http(fs)
- Modules : `config`, `db`, `events`, `claude`, `discovery`, `api`, `main`
- Serveur sur `127.0.0.1:8787` (REST + WebSocket)
- Configuration : env + `office.json` optionnel, projets auto-découverts depuis `G:\Projets`

### Frontend (React/TypeScript/Vite)
- `package.json` : react, @react-three/fiber, @react-three/drei, three, zustand, @types/three
- `store/index.ts` : Zustand avec types `Agent`, `Mission`, `ObservedSession`, `Department`
- `lib/api.ts` : client REST + factory WebSocket auto-reconnect (3s)
- `App.tsx` : Canvas R3F + `OfficeBuilding` + `AgentCharacters` + panneaux UI (Header, SidePanel, DetailPanel)
- `components/OfficeBuilding.tsx` : 4 étages, 8 départements, grille bureaux/écrans/chaises
- `components/AgentCharacters.tsx` : personnages avec anneau d'état, badge outil, nom
- Thème sombre CSS variables

### Build
- Backend : `cargo check` ✅ (warnings: tower-http inutilisé, mut inutiles)
- Frontend : `npm run build` ✅

---

## [0.1.0] — 2026-12-31 — PHASE 0 : Audit environnement

### Audit réalisé (lecture seule)
- **Windows 11 Pro** 10.0.26200, PowerShell 5.1, Git 2.56, Node 26.13, Rust 1.101, VS Code, Claude Code 2.1.358
- **Claude Code config** : `~/.claude/` — plugin ECC actif (72 agents, 329 skills, profil hooks `standard`), 13 projets suivis, 2 sessions actives
- **MCP** : 9 globaux (ArtCraft suite + lightcraft bloqué) + 2 projet (playwright, chrome-devtools)
- **Projets** : 29 dossiers dans `G:\Projets` (saas, clients, experiments, archives, etc.)
- **Architecture définie** : observation JSONL + registre sessions, lancement `claude -p` isolé, SQLite, WebSocket broadcast, sécurité 127.0.0.1 only

### Livrable
- `docs/AUDIT-ENVIRONMENT.md` — rapport complet avec contraintes, architecture, plan d'intégration

---

## [Unreleased] — Prochaines étapes

### Planifié
- [x] Code-split frontend (lazy loading Three.js, composants lourds) — fait : chunk `vendor-three` (cf. section « Code-splitting frontend » ci-dessus)
- [x] Tests E2E Playwright (scénarios : observation, lancement mission, interruption, WebSocket reconnect) — fait : 5 tests dans `frontend/e2e/` (cf. section « Tests E2E Playwright » ci-dessus)
- [ ] Nettoyage warnings Rust (`cargo fix --lib`) — constaté : 0 warning sur `cargo build`, rien à corriger
- [ ] Dashboard métriques (missions/jour, temps moyen, outils les plus utilisés)
- [ ] Notifications sonores/visuelles pour événements critiques
- [ ] Export/Import configuration `office.json` depuis l'UI
- [ ] Support multi-fenêtres (détacher panneaux)

### Idées
- [ ] Mode "replay" mission (rejouer la sortie stream-json)
- [ ] Intégration hooks ECC personnalisés pour événements plus riches
- [ ] Gestion des permissions granulaire par mission (UI pour `--permission-mode`)
- [ ] Thèmes visuels (jour/nuit, accessibilité)
- [ ] API pour plugins tiers (ajouter départements, types d'agents custom)

## [Unreleased] — Refonte de la scène 3D

- Remplacement des silhouettes primitives par des avatars humanoïdes procéduraux articulés et animés.
- Ajout des animations de marche, de repos, de travail et de collaboration, pilotées par les états d'agent.
- Repositionnement des agents par département et étage, avec sélection au clic.
- Enrichissement des postes de travail et des détails intérieurs du bâtiment.
- Documentation des limites et des vérifications locales dans `docs/3D-REFONTE.md`.

- Ajout d'une interface responsive pour téléphone et tablette, avec commandes tactiles et panneau agent compact.
- Enrichissement des avatars procéduraux : coiffure, oreilles, yeux, sourcils, nez, bouche, col, cravate et chaussures.
- Documentation de l'accès mobile et du relais sécurisé requis avant toute exposition réseau.

- Correction de la synchronisation sessions/agents pour appliquer les nouvelles sessions dans la même mise à jour du store.
- Correction du traitement des événements d'outils : rattachement à la mission par son identifiant, sans le confondre avec un identifiant d'agent.
- Navigation par département avec sélection d'un agent et affichage du nombre d'agents affectés.
- Ajout d'une CI GitHub Actions pour vérifier le build, le lint, le formatage Rust et les tests Rust.

- Ajout d'un tableau de bord opérationnel avec les compteurs d'agents, d'activité, de missions et d'alertes, ainsi qu'un aperçu des missions récentes.
- Normalisation des réponses API des missions actives et de l'historique SQLite pour garantir une structure unique côté interface.
