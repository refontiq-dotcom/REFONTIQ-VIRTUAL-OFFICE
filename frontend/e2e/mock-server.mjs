/**
 * Serveur mock du backend REFONTIQ Virtual Office, pour les tests E2E.
 *
 * Reproduit le contrat REST + WebSocket de `backend/` (routes `/api/*`)
 * sans dépendre d'un vrai backend, de SQLite ni du binaire `claude` :
 * les données sont des fixtures stables, et l'état des missions évolue
 * de façon déterministe (création → `en_cours`, arrêt → `interrompue`).
 *
 * Port : variable d'environnement `E2E_API_PORT` (défaut 8899).
 *
 * Points d'entrée pour les tests (préfixe `/__test/`, non exposés ailleurs) :
 *   POST /__test/drop-ws  → coupe toutes les connexions WebSocket ouvertes
 *                           (pour tester la reconnexion côté application).
 */
import http from 'node:http';
import { WebSocketServer } from 'ws';

const API_PORT = Number(process.env.E2E_API_PORT ?? 8899);

/** Fixtures — miroir du format réel du backend (snake_case côté REST). */
const DEPARTMENTS = [
  'Direction générale',
  'Architecture',
  'Développement logiciel',
  'Qualité',
  'Sécurité',
  'Recherche',
  'Design',
  'Infrastructure',
];

const PROJECTS = ['REFONTIQ Virtual Office 3D', 'REFONTIQ Enterprise', 'CivicSignal'];

const AGENTS = [
  {
    key: 'agent-claude-dev',
    source: 'discovered',
    display_name: 'REFONTIQ Virtual Office 3D',
    department: 'Développement logiciel',
    description: 'Session Claude Code observée (dev)',
  },
  {
    key: 'agent-claude-ops',
    source: 'discovered',
    display_name: 'REFONTIQ Ops',
    department: 'Infrastructure',
    description: 'Session Claude Code observée (ops)',
  },
];

/** Mission « live » : camelCase, comme les missions en mémoire du backend. */
const liveMissions = [
  {
    id: 'e2e-mission-live-01',
    project: 'REFONTIQ Virtual Office 3D',
    projectPath: '',
    department: 'Développement logiciel',
    instruction: 'Mettre à jour le CHANGELOG',
    permissionMode: 'plan',
    status: 'en_cours',
    createdAt: new Date(Date.now() - 60_000).toISOString(),
    toolsUsed: ['Read'],
    recentOutput: ['lecture du fichier CHANGELOG.md'],
  },
];

const historiqueMissions = [
  {
    id: 'e2e-mission-hist-01',
    project: 'CivicSignal',
    projectPath: '',
    department: 'Qualité',
    instruction: 'Corriger les warnings Rust',
    permissionMode: 'acceptEdits',
    status: 'terminee',
    createdAt: new Date(Date.now() - 3_600_000).toISOString(),
    endedAt: new Date(Date.now() - 3_540_000).toISOString(),
    exitCode: 0,
    toolsUsed: ['Edit'],
    recentOutput: ['correction appliquée'],
  },
];

const SESSIONS = [
  {
    sessionId: 'e2e-session-0001',
    pid: 4321,
    cwd: 'g:/projets/REFONTIQ-VIRTUAL-OFFICE',
    name: 'REFONTIQ Virtual Office 3D',
    status: 'busy',
    lastTool: 'Read',
    assistantMsgs: 12,
  },
];

let createdMissions = 0;

/** État initial, restauré par POST /__test/reset (isolation entre specs). */
const pristine = {
  liveMissions: liveMissions.map((m) => ({ ...m })),
  historiqueMissions: historiqueMissions.map((m) => ({ ...m })),
};

/** Remet le mock à son état initial (missions, compteur de création). */
function resetState() {
  liveMissions.splice(0, liveMissions.length, ...pristine.liveMissions.map((m) => ({ ...m })));
  historiqueMissions.splice(0, historiqueMissions.length, ...pristine.historiqueMissions.map((m) => ({ ...m })));
  createdMissions = 0;
}

/** Envoie un événement à tous les clients WebSocket connectés. */
function broadcast(event) {
  const payload = JSON.stringify(event);
  for (const client of wss.clients) client.send(payload);
}

/** WebSocket — miroir de `/api/ws` du backend (welcome, session, mission, toolUsed). */
const wss = new WebSocketServer({ noServer: true });

wss.on('connection', (ws) => {
  ws.send(JSON.stringify({ type: 'welcome', message: 'REFONTIQ Virtual Office — flux d\'événements (mock)' }));
  // Comme le backend réel (watch_sessions), l'état d'une session observée
  // est signalé peu après la connexion : l'app recharge alors les sessions.
  const timer = setTimeout(() => {
    ws.send(
      JSON.stringify({
        type: 'session',
        sessionId: SESSIONS[0].sessionId,
        name: SESSIONS[0].name,
        cwd: SESSIONS[0].cwd,
        status: SESSIONS[0].status,
      }),
    );
  }, 1500);
  timer.unref?.();
});

const server = http.createServer((req, res) => {
  const url = new URL(req.url ?? '/', `http://127.0.0.1:${API_PORT}`);

  // Le frontend (origine `http://localhost:<port>`) appelle ce mock
  // en cross-origin : réponses CORS ouvertes, suffisant pour les tests.
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'content-type');
  if (req.method === 'OPTIONS') {
    res.writeHead(204);
    res.end();
    return;
  }

  const json = (status, body) => {
    res.writeHead(status, { 'content-type': 'application/json; charset=utf-8' });
    res.end(JSON.stringify(body));
  };

  switch (true) {
    case url.pathname === '/api/health':
      return json(200, 'ok');

    case url.pathname === '/api/state':
      return json(200, {
        active_sessions: SESSIONS.length,
        missions: liveMissions.length,
        agents: AGENTS.length,
        departments: DEPARTMENTS,
        projects: PROJECTS,
        claude_bin: 'claude (mock)',
        claude_home: '~/.claude (mock)',
      });

    case url.pathname === '/api/agents':
      return json(200, AGENTS);

    case url.pathname === '/api/sessions':
      return json(200, SESSIONS);

    case url.pathname === '/api/departments':
      return json(200, DEPARTMENTS);

    case url.pathname === '/api/missions' && req.method === 'GET':
      return json(200, { live: liveMissions, historique: historiqueMissions });

    case url.pathname === '/api/missions' && req.method === 'POST': {
      let raw = '';
      req.on('data', (chunk) => (raw += chunk));
      req.on('end', () => {
        let body = {};
        try {
          body = JSON.parse(raw || '{}');
        } catch {
          /* corps invalide : le mock tolère et utilise les valeurs par défaut */
        }
        createdMissions += 1;
        const mission = {
          id: `e2e-mission-created-${String(createdMissions).padStart(2, '0')}`,
          project: String(body.project ?? ''),
          projectPath: '',
          department: String(body.department ?? DEPARTMENTS[0]),
          instruction: String(body.instruction ?? ''),
          permissionMode: String(body.permission_mode ?? 'manual'),
          agentId: body.agent_id ? String(body.agent_id) : undefined,
          status: 'en_cours',
          createdAt: new Date().toISOString(),
          toolsUsed: [],
          recentOutput: ['mission démarrée (mock)'],
        };
        liveMissions.unshift(mission);
        broadcast({
          type: 'mission',
          missionId: mission.id,
          agentId: mission.agentId,
          project: mission.project,
          status: mission.status,
          message: 'mission démarrée (mock)',
        });
        // Le mock persiste l'activité avant de la diffuser : le GET /missions
        // et le flux WebSocket décrivent ainsi le même état, sans course de 200 ms.
        mission.toolsUsed.push('Read');
        broadcast({ type: 'toolUsed', missionId: mission.id, agentId: mission.agentId, tool: 'Read' });
        json(200, { id: mission.id, status: mission.status, note: 'mission démarrée (mock)' });
      });
      return;
    }

    case url.pathname.startsWith('/api/missions/') && url.pathname.endsWith('/stop') && req.method === 'POST': {
      const id = decodeURIComponent(url.pathname.replace(/^\/api\/missions\//, '').replace(/\/stop$/, ''));
      const idx = liveMissions.findIndex((m) => m.id === id);
      let stopped = null;
      if (idx >= 0) {
        stopped = { ...liveMissions[idx], status: 'interrompue', endedAt: new Date().toISOString() };
        liveMissions.splice(idx, 1);
        historiqueMissions.unshift(stopped);
      }
      broadcast({
        type: 'mission',
        missionId: id,
        project: stopped?.project ?? '',
        status: 'interrompue',
        message: 'mission interrompue (mock)',
      });
      return json(200, { id, arrête: 'demande d\'arrêt envoyée (mock)' });
    }

    case url.pathname === '/api/discovery':
      return json(200, {
        agents: [],
        skills: [],
        mcp_servers: [],
        mcp_files: [],
        scanned_at: new Date().toISOString(),
      });

    case url.pathname === '/api/events':
      return json(200, { events: [] });

    // Point de contrôle dédié aux tests : coupe le flux WS (scénario de reconnexion).
    case url.pathname === '/__test/drop-ws' && req.method === 'POST':
      // Fermer proprement le socket pour exercer le vrai cycle close → retry
      // du navigateur, plutôt que de simuler une coupure TCP brutale non fiable.
      for (const client of wss.clients) {
        if (client.readyState === 1) client.close(1012, 'test reconnect');
      }
      return json(200, { dropped: true });

    // Point de contrôle dédié aux tests : réinitialise l'état des missions.
    case url.pathname === '/__test/reset' && req.method === 'POST':
      resetState();
      return json(200, { reset: true });

    default:
      return json(404, { error: `route inconnue (mock) : ${url.pathname}` });
  }
});

/** Upgrade WebSocket sur `/api/ws` uniquement (comportement du backend réel). */
server.on('upgrade', (req, socket, head) => {
  const url = new URL(req.url ?? '/', `http://127.0.0.1:${API_PORT}`);
  if (url.pathname !== '/api/ws') {
    socket.destroy();
    return;
  }
  wss.handleUpgrade(req, socket, head, (ws) => wss.emit('connection', ws));
});

server.listen(API_PORT, '127.0.0.1', () => {
  console.log(`[e2e] mock backend REFONTIQ sur http://127.0.0.1:${API_PORT}`);
});
