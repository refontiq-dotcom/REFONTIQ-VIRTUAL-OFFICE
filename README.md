# REFONTIQ Virtual Office 3D

Une application 3D temps réel qui visualise et pilote vos sessions **Claude Code** réelles dans un bureau virtuel immersif.

## 🎯 Objectif

Connecter votre environnement Claude Code existant (VS Code, sessions actives, plugins ECC, MCP) à une interface 3D interactive où :
- Chaque session Claude Code = un personnage 3D avec état visuel
- Les outils utilisés = badges animés temps réel
- Les missions = lancées depuis l'interface, suivies en direct
- La collaboration = rapprochement physique des personnages

## 🏗️ Architecture

```
┌─────────────────┐     REST + WS      ┌─────────────────┐
│   Frontend      │ ◄─────────────────► │    Backend      │
│  React + Three.js│   127.0.0.1:8787   │   Rust/Axum     │
│  Zustand + R3F  │                    │   Tokio + SQLite│
└─────────────────┘                    └────────┬────────┘
                                                │
                    ┌───────────────────────────┼───────────────────────────┐
                    ▼                           ▼                           ▼
            ┌───────────────┐           ┌───────────────┐           ┌───────────────┐
            │  Sessions     │           │   Missions    │           │  Discovery    │
            │  VS Code      │           │  claude -p    │           │  agents/skills│
            │  JSONL + reg  │           │  stream-json  │           │  MCP servers  │
            └───────────────┘           └───────────────┘           └───────────────┘
```

## 🚀 Démarrage rapide (Windows)

### Prérequis

| Outil | Version minimum | Installation |
|-------|-----------------|--------------|
| Windows | 10/11 | — |
| Rust | 1.75+ | `winget install Rustlang.Rust` |
| Node.js | 20+ | `winget install OpenJS.NodeJS` |
| Git | 2.40+ | `winget install Git.Git` |
| Claude Code | 2.1+ | `winget install Anthropic.ClaudeCode` |

### Installation

```powershell
# 1. Cloner le projet
cd G:\Projets
git clone <votre-repo> REFONTIQ-VIRTUAL-OFFICE
cd REFONTIQ-VIRTUAL-OFFICE

# 2. Backend Rust
cd backend
cargo build --release
# L'exécutable est dans target/release/refontiq-office.exe

# 3. Frontend React
cd ..\frontend
npm install
npm run build
# Les fichiers sont dans dist/

# 4. Lancer les deux (dans deux terminaux séparés)
# Terminal 1 - Backend:
cd G:\Projets\REFONTIQ-VIRTUAL-OFFICE\backend
cargo run --release

# Terminal 2 - Frontend (dev) ou servir dist/:
cd G:\Projets\REFONTIQ-VIRTUAL-OFFICE\frontend
npm run dev
# Ou pour production:
npx serve dist -p 5173
```

### Accès

| Interface | URL |
|-----------|-----|
| Frontend (dev) | http://localhost:5173 |
| Backend API | http://127.0.0.1:8787/api/health |
| WebSocket | ws://127.0.0.1:8787/api/ws |

## 🎮 Utilisation

### Observer vos sessions existantes

1. Ouvrez VS Code avec Claude Code actif
2. Lancez le backend : il détecte automatiquement les sessions dans `~/.claude/sessions/*.json`
3. Les sessions apparaissent comme personnages 3D avec :
   - **Anneau vert** = disponible (idle)
   - **Anneau bleu** = actif (busy)
   - **Anneau orange** = utilise un outil
   - **Particules** = en collaboration

### Lancer une mission

1. Cliquez sur "Nouvelle mission" (ou via l'API)
2. Choisissez : Projet, Département, Instruction, Mode permission
3. Le backend lance : `claude -p --output-format stream-json --verbose`
4. Suivez en temps réel : outils, sortie, statut

### Modes caméra

| Mode | Contrôles | Usage |
|------|-----------|-------|
| **Isométrique** | Souris : orbite, zoom, pan | Vue d'ensemble stratégique |
| **Immersive** | WASD + souris (clic pour pointer lock) | Navigation à hauteur humaine, suivre un agent |

## 🔧 Configuration

### Variables d'environnement (optionnelles)

```powershell
# Backend
$env:OFFICE_DATA_DIR = "G:\Projets\REFONTIQ-VIRTUAL-OFFICE\data"  # Base SQLite
$env:CLAUDE_HOME = "C:\Users\<vous>\.claude"                         # Config Claude
$env:CLAUDE_BIN = "C:\Users\<vous>\.local\bin\claude.exe"           # Binaire Claude
$env:PROJETS_ROOT = "G:\Projets"   # Racine des projets (défaut : <profil>\Projets)

# Frontend (Vite)
$env:VITE_API_BASE = "http://127.0.0.1:8787/api"
```

### Fichier `office.json` (optionnel, à côté du backend)

```json
{
  "port": 8787,
  "host": "127.0.0.1",
  "projects": [
    { "name": "MonProjet", "path": "G:\\Projets\\MonProjet" }
  ]
}
```

## 🔐 Sécurité

- **Écoute locale uniquement** : `127.0.0.1:8787` (pas d'exposition réseau)
- **Validation chemins** : Projets autorisés uniquement (liste `cfg.projects`)
- **Pas de `--dangerously-skip-permissions`** : Mode permission choisi par l'utilisateur
- **Processus isolés** : `kill_on_drop(true)` sur chaque `claude -p`
- **Aucun secret lu** : Fichiers `.env`, `.mcp.json` (valeurs `env`) jamais accédés
- **Filtrage local** : en-têtes `Host` et `Origin` étrangers refusés
- **Modes de permission** : `manual`, `plan`, `acceptEdits` uniquement
- **Audit trail** : Table `authorizations` en SQLite pour chaque lancement

## 📡 API Principale

| Méthode | Endpoint | Description |
|---------|----------|-------------|
| GET | `/api/health` | Health check |
| GET | `/api/state` | État global (comptages, sessions, projets) |
| GET | `/api/sessions` | Sessions Claude Code observées |
| GET | `/api/agents` | Agents découverts (plugins + globaux) |
| GET | `/api/discovery` | Inventaire agents/skills/MCP |
| GET | `/api/missions` | Missions (live + historique) |
| POST | `/api/missions` | Lancer une mission |
| POST | `/api/missions/{id}/stop` | Arrêter une mission |
| GET | `/api/events` | Événements récents (SSE-like) |
| WS | `/api/ws` | WebSocket temps réel |

### WebSocket Events

```typescript
type OfficeEvent =
  | { type: 'agentState'; agentId: string; state: string; detail?: string }
  | { type: 'toolUsed'; missionId: string; tool: string }
  | { type: 'mission'; missionId: string; project: string; status: string; message?: string }
  | { type: 'session'; sessionId: string; name?: string; cwd?: string; status: string }
  | { type: 'welcome'; message: string };
```

## 🏗️ Structure du projet

```
REFONTIQ-VIRTUAL-OFFICE/
├── backend/                    # Rust/Axum/Tokio
│   ├── Cargo.toml
│   ├── src/
│   │   ├── main.rs             # Entrée (serveur 127.0.0.1:8787)
│   │   ├── lib.rs              # App state + router
│   │   ├── config.rs           # Config (env + office.json)
│   │   ├── db.rs               # SQLite (missions, agents, auth)
│   │   ├── events.rs           # Bus broadcast (OfficeEvent)
│   │   ├── claude.rs           # Bridge observation + lancement
│   │   ├── discovery.rs        # Inventaire agents/skills/MCP
│   │   └── api.rs              # REST + WebSocket handlers
│   └── data/                   # SQLite office.db (créé au runtime)
│
├── frontend/                   # React/TypeScript/Vite
│   ├── package.json
│   ├── vite.config.ts
│   ├── index.html
│   ├── src/
│   │   ├── main.tsx            # Entrée React
│   │   ├── App.tsx             # App principale (Canvas + UI)
│   │   ├── index.css           # Thème sombre
│   │   ├── store/index.ts      # Zustand (état global)
│   │   ├── lib/api.ts          # Client REST + WebSocket
│   │   └── components/
│   │       ├── OfficeBuilding.tsx    # Bâtiment 4 étages, 8 départements
│   │       ├── AgentCharacters.tsx   # Personnages + animations
│   │       └── CameraController.tsx  # Dual-mode caméra
│   └── dist/                   # Build production
│
├── docs/
│
├── README.md                   # Ce fichier
├── CHANGELOG.md                # Historique des versions
└── LICENSE
```

## 🧪 Tests

### Backend

```bash
cd backend
cargo test                    # Tests unitaires (DB, config, canonical)
cargo test -- --nocapture     # Avec sorties
```

### Frontend (E2E recommandé)

```bash
cd frontend
npm run dev                   # Serveur dev
# Puis dans un autre terminal:
npx playwright test           # Tests E2E (à créer)
```

### Validation manuelle complète

1. **Backend health** : `curl http://127.0.0.1:8787/api/health` → `ok`
2. **Sessions détectées** : `curl http://127.0.0.1:8787/api/sessions` → array sessions VS Code
3. **Discovery** : `curl http://127.0.0.1:8787/api/discovery` → agents, skills, MCP
4. **Lancer mission** : `POST /api/missions` → mission créée, statut `demarree`
5. **Suivre mission** : `GET /api/events` ou WebSocket → événements temps réel
6. **Mission terminée** : `exit_code: 0`, statut `terminee`
7. **Frontend** : http://localhost:5173 → scène 3D, panneaux latéraux, caméra dual-mode

## 🐛 Dépannage

| Problème | Solution |
|----------|----------|
| Port 8787 occupé | `Stop-Process -Name "refontiq-office" -Force` (PowerShell admin) |
| `claude` non trouvé | Vérifier `CLAUDE_BIN` ou installer Claude Code (`winget install Anthropic.ClaudeCode`) |
| Sessions non détectées | Redémarrer VS Code/Claude Code pour créer `~/.claude/sessions/*.json` |
| Frontend blanc | Vérifier console navigateur (F12), `npm run build` puis `npx serve dist` |
| WebSocket échoue | Backend doit tourner sur 127.0.0.1:8787, pare-feu local autorisé |

## 📄 Licence

MIT — Voir [LICENSE](LICENSE)

## 🤝 Contribution

1. Fork le projet
2. Créez une branche (`git checkout -b feature/amazing`)
3. Committez (`git commit -m 'Add amazing feature'`)
4. Push (`git push origin feature/amazing`)
5. Ouvrez une Pull Request

---

**Développé avec** ❤️ **pour l'écosystème Claude Code** — Observation non-invasive, lancement isolé, temps réel natif.