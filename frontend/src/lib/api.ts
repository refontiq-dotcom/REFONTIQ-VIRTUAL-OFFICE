/** Client API vers le backend REFONTIQ Virtual Office. */

const API_BASE = import.meta.env.VITE_API_BASE || 'http://127.0.0.1:8787/api';

async function fetchJson<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`${API_BASE}${path}`, {
    headers: { 'Content-Type': 'application/json', ...init?.headers },
    ...init,
  });
  if (!res.ok) {
    const txt = await res.text().catch(() => '');
    throw new Error(`${res.status} ${res.statusText}: ${txt}`);
  }
  return res.json();
}

export const api = {
  health: () => fetchJson<string>('/health'),
  state: () => fetchJson<{
    active_sessions: number;
    missions: number;
    agents: number;
    departments: string[];
    projects: string[];
    claude_bin: string;
    claude_home: string;
  }>('/state'),

  agents: () => fetchJson<Array<{ key: string; source: string; display_name: string; department: string; description: string }>>('/agents')
    .then(arr => arr.map(a => ({
      id: a.key,
      name: a.display_name,
      department: a.department,
      displayName: a.display_name,
      state: 'unknown' as AgentState,
      lastTool: undefined,
      sessionId: undefined,
      position: [0, 0, 0] as [number, number, number],
      office: 'Bureau principal',
      skills: [],
      mission: undefined,
    }))),
  agentById: (id: string) => fetchJson<{ key: string; source: string; display_name: string; department: string; description: string }>(`/agents/${id}`)
    .then(a => ({
      id: a.key,
      name: a.display_name,
      department: a.department,
      displayName: a.display_name,
      state: 'unknown' as AgentState,
      lastTool: undefined,
      sessionId: undefined,
      position: [0, 0, 0] as [number, number, number],
      office: 'Bureau principal',
      skills: [],
      mission: undefined,
    })),

  sessions: () => fetchJson<ObservedSession[]>('/sessions'),

  missions: () => fetchJson<{
    live: Array<Record<string, unknown>>;
    historique: Array<Record<string, unknown>>;
  }>('/missions').then((result) => ({
    live: result.live.map(normalizeMission),
    historique: result.historique.map(normalizeMission),
  })),
  createMission: (body: CreateMissionBody) =>
    fetchJson<{ id: string; status: string; note: string }>('/missions', {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  stopMission: (id: string) =>
    fetchJson<{ id: string; arrête: string }>(`/missions/${id}/stop`, { method: 'POST' }),

  departments: () => fetchJson<string[]>('/departments'),
  discovery: () => fetchJson<DiscoveryReport>('/discovery'),
  events: (limit = 50) => fetchJson<{ events: any[] }>(`/events?limit=${limit}`),
};

/** Types partagés avec le store (importés depuis store/index.ts pour éviter la duplication) */
import type { Mission, ObservedSession, AgentState } from '../store';

export interface CreateMissionBody {
  project: string;
  project_path?: string;
  department: string;
  instruction: string;
  permission_mode?: string;
  agent_id?: string;
}

export interface DiscoveryReport {
  agents: DiscoveryItem[];
  skills: DiscoveryItem[];
  mcp_servers: DiscoveryItem[];
  mcp_files: DiscoveryItem[];
  scanned_at: string;
}

export interface DiscoveryItem {
  kind: string;
  name: string;
  source: string;
  reliable: boolean;
  note?: string;
}

/** WebSocket pour les événements temps réel */
export function createEventSocket(
  onMessage: (ev: OfficeEvent) => void,
  onOpen?: () => void,
  onClose?: () => void
): WebSocket {
  const ws = new WebSocket(
    API_BASE.replace('http', 'ws') + '/ws'
  );
  let closeNotified = false;
  const notifyClose = () => {
    if (closeNotified) return;
    closeNotified = true;
    onClose?.();
  };

  ws.onopen = () => {
    closeNotified = false;
    onOpen?.();
  };
  ws.onmessage = (e) => {
    try {
      const ev = JSON.parse(e.data) as OfficeEvent;
      onMessage(ev);
    } catch {
      // Ignore malformed server events without breaking the event stream.
    }
  };
  // Certains navigateurs/proxies émettent error sans enchaîner rapidement
  // sur close. Notifier immédiatement l'application, puis fermer le socket.
  ws.onerror = () => {
    notifyClose();
    if (ws.readyState < WebSocket.CLOSING) ws.close();
  };
  ws.onclose = notifyClose;
  return ws;
}

export type OfficeEvent =
  | { type: 'agentState'; agentId: string; state: string; detail?: string }
  | { type: 'mission'; missionId: string; agentId?: string; project: string; status: string; message?: string }
  | { type: 'session'; sessionId: string; name?: string; cwd?: string; status: string }
  | { type: 'toolUsed'; missionId: string; agentId?: string; tool: string }
  | { type: 'welcome'; message: string };

/** Normalise les missions live (camelCase) et SQLite (snake_case) en un seul modèle UI. */
function normalizeMission(raw: Record<string, unknown>): Mission {
  const value = (camel: string, snake: string) => raw[camel] ?? raw[snake];
  const status = String(raw.status ?? 'erreur') as Mission['status'];
  const exitCode = value('exitCode', 'exit_code');
  return {
    id: String(raw.id ?? ''),
    agentId: value('agentId', 'agent_id') == null ? undefined : String(value('agentId', 'agent_id')),
    sessionId: value('sessionId', 'session_id') == null ? undefined : String(value('sessionId', 'session_id')),
    lastTool: value('lastTool', 'last_tool') == null ? undefined : String(value('lastTool', 'last_tool')),
    project: String(raw.project ?? 'Projet inconnu'),
    projectPath: String(value('projectPath', 'project_path') ?? ''),
    department: String(raw.department ?? 'Non affecté'),
    instruction: String(raw.instruction ?? ''),
    permissionMode: String(value('permissionMode', 'permission_mode') ?? 'manual'),
    status,
    createdAt: String(value('createdAt', 'created_at') ?? ''),
    endedAt: value('endedAt', 'ended_at') == null ? undefined : String(value('endedAt', 'ended_at')),
    exitCode: typeof exitCode === 'number' ? exitCode : undefined,
    toolsUsed: Array.isArray(raw.toolsUsed) ? raw.toolsUsed.map(String) : [],
    recentOutput: Array.isArray(raw.recentOutput) ? raw.recentOutput.map(String) : [],
    agentId: value('agentId', 'agent_id') == null ? undefined : String(value('agentId', 'agent_id')),
  };
}
