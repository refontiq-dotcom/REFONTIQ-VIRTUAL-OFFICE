import { create } from 'zustand';
import { subscribeWithSelector } from 'zustand/middleware';
import { useMemo } from 'react';

// UUID simple sans dépendre de crypto.randomUUID()
function uuid(): string {
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    const v = c === 'x' ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}

/** État d'un agent (personnage 3D) */
export interface Agent {
  id: string;
  name: string;
  department: string;
  displayName: string;
  state: AgentState;
  lastTool?: string;
  sessionId?: string;
  position: [number, number, number];
  office: string;
  skills: string[];
  mission?: string;
}

/** États visuels canoniques pour les personnages */
export type AgentState =
  | 'available'
  | 'mission_received'
  | 'active'
  | 'tool_using'
  | 'collaborating'
  | 'waiting'
  | 'error'
  | 'completed'
  | 'disconnected'
  | 'unknown';

/** Mission lancée depuis l'interface */
export interface Mission {
  id: string;
  agentId?: string;
  sessionId?: string;
  lastTool?: string;
  project: string;
  projectPath: string;
  department: string;
  instruction: string;
  permissionMode: string;
  status: MissionStatus;
  createdAt: string;
  endedAt?: string;
  exitCode?: number;
  toolsUsed: string[];
  recentOutput: string[];
  agentId?: string;
}

export type MissionStatus =
  | 'demarree'
  | 'en_cours'
  | 'terminee'
  | 'echec'
  | 'interrompue'
  | 'erreur';

/** Session Claude Code observée */
export interface ObservedSession {
  sessionId: string;
  pid: number;
  cwd: string;
  name?: string;
  status: string;
  version?: string;
  lastActivity?: number;
  lastTool?: string;
  assistantMsgs: number;
}

/** Département pour la navigation 3D */
export interface Department {
  name: string;
  color: string;
  floor: number;
  position: [number, number, number];
  agents: string[];
}

interface OfficeState {
  connected: boolean;
  agents: Map<string, Agent>;
  missions: Mission[];
  sessions: ObservedSession[];
  departments: Department[];
  projects: Array<{ name: string; path: string }>;
  viewMode: 'isometric' | 'immersive';
  selectedAgentId: string | null;
  notifications: Array<{ id: string; message: string; type: 'info' | 'success' | 'warning' | 'error' }>;
  missionDraftOpen: boolean;
  missionDraftDepartment: string;
  missionDraftAgentId: string;
}

interface OfficeActions {
  setConnected: (v: boolean) => void;
  setAgents: (agents: Agent[]) => void;
  updateAgentState: (id: string, state: AgentState, detail?: string) => void;
  updateAgentTool: (id: string, tool: string) => void;
  setMissions: (missions: Mission[]) => void;
  addMission: (mission: Mission) => void;
  updateMission: (id: string, partial: Partial<Mission>) => void;
  setSessions: (sessions: ObservedSession[]) => void;
  setDepartments: (departments: Department[]) => void;
  setProjects: (projects: Array<{ name: string; path: string }>) => void;
  setViewMode: (mode: 'isometric' | 'immersive') => void;
  setSelectedAgentId: (id: string | null) => void;
  openMissionDraft: (department: string, agentId: string) => void;
  closeMissionDraft: () => void;
  addNotification: (message: string, type?: 'info' | 'success' | 'warning' | 'error') => void;
  removeNotification: (id: string) => void;
  // PHASE 4: Synchronisation sessions ↔ agents
  linkSessionToAgent: (sessionId: string, agentId: string) => void;
  syncSessionsToAgents: () => void;
  updateAgentFromSession: (agentId: string, session: ObservedSession) => void;
}

type OfficeStore = OfficeState & OfficeActions;

/** Mappe le statut de session Claude Code vers l'état d'agent visuel */
export function mapSessionStatusToAgentState(status: string): AgentState {
  switch (status) {
    case 'busy': return 'active';
    case 'idle': return 'available';
    case 'waiting': return 'waiting';
    case 'error': return 'error';
    case 'completed': return 'completed';
    case 'terminee':
    case 'disconnected': return 'disconnected';
    default: return 'unknown';
  }
}

function makeStore() {
  return create<OfficeStore>()(
    subscribeWithSelector((set) => ({
      connected: false,
      agents: new Map<string, Agent>(),
      missions: [],
      sessions: [],
      departments: [],
      projects: [],
      viewMode: 'isometric' as const,
      selectedAgentId: null,
      notifications: [],
      missionDraftOpen: false,
      missionDraftDepartment: '',
      missionDraftAgentId: '',

      setConnected: (v: boolean) => set({ connected: v }),

      setAgents: (agents: Agent[]) =>
        set({ agents: new Map(agents.map((a) => [a.id, a])) }),

      updateAgentState: (id: string, state: AgentState, detail?: string) =>
        set((s: OfficeState) => {
          const a = s.agents.get(id);
          if (!a) return { agents: s.agents };
          const na = { ...a, state, lastTool: detail ?? a.lastTool };
          const naMap = new Map(s.agents);
          naMap.set(id, na);
          return { agents: naMap };
        }),

      updateAgentTool: (id: string, tool: string) =>
        set((s: OfficeState) => {
          const a = s.agents.get(id);
          if (!a) return { agents: s.agents };
          const na = { ...a, state: 'tool_using' as AgentState, lastTool: tool };
          const naMap = new Map(s.agents);
          naMap.set(id, na);
          return { agents: naMap };
        }),

      setMissions: (missions: Mission[]) => set({ missions }),

      addMission: (mission: Mission) =>
        set((s: OfficeState) => ({ missions: [mission, ...s.missions] })),

      updateMission: (id: string, partial: Partial<Mission>) =>
        set((s: OfficeState) => ({
          missions: s.missions.map((m) => (m.id === id ? { ...m, ...partial } : m)),
        })),

      // Synchroniser les sessions et les agents dans une seule transaction Zustand.
      // Évite de lire l'ancien tableau de sessions juste après setSessions().
      setSessions: (sessions: ObservedSession[]) =>
        set((s: OfficeState) => {
          const newAgents = new Map(s.agents);
          for (const session of sessions) {
            let matched = false;
            for (const [id, agent] of newAgents) {
              if (agent.sessionId === session.sessionId) {
                newAgents.set(id, {
                  ...agent,
                  lastTool: session.lastTool ?? agent.lastTool,
                  state: mapSessionStatusToAgentState(session.status),
                });
                matched = true;
                break;
              }
            }
            if (!matched) {
              const sessionKey = `agent-session-${session.sessionId}`;
              newAgents.set(sessionKey, {
                id: sessionKey,
                name: session.name || `Session-${session.sessionId.slice(0, 8)}`,
                department: 'Développement logiciel',
                displayName: session.name || `Agent ${session.sessionId.slice(0, 8)}`,
                state: mapSessionStatusToAgentState(session.status),
                lastTool: session.lastTool,
                sessionId: session.sessionId,
                position: [0, 0, 0],
                office: 'Bureau principal',
                skills: [],
              });
            }
          }
          // Les sessions disparues ne laissent pas de personnage fantôme.
          const live = new Set(sessions.map((x) => x.sessionId));
          for (const [id, agent] of newAgents) {
            if (id.startsWith('agent-session-') && !live.has(agent.sessionId ?? '')) newAgents.delete(id);
          }
          return { sessions, agents: newAgents };
        }),

      setDepartments: (departments: Department[]) => set({ departments }),

      setProjects: (projects: Array<{ name: string; path: string }>) =>
        set({ projects }),

      setViewMode: (mode: 'isometric' | 'immersive') => set({ viewMode: mode }),

      setSelectedAgentId: (id: string | null) => set({ selectedAgentId: id }),

      // Ouvre le panneau de mission avec le département de l'agent sélectionné
      // pré-rempli, pour lancer une mission depuis la scène 3D.
      openMissionDraft: (department: string, agentId: string) =>
        set({ missionDraftOpen: true, missionDraftDepartment: department, missionDraftAgentId: agentId }),

      closeMissionDraft: () =>
        set({ missionDraftOpen: false, missionDraftDepartment: '', missionDraftAgentId: '' }),

      addNotification: (message: string, type = 'info') =>
        set((s: OfficeState) => ({
          notifications: [...s.notifications, { id: uuid(), message, type }],
        })),

      removeNotification: (id: string) =>
        set((s: OfficeState) => ({
          notifications: s.notifications.filter((n) => n.id !== id),
        })),

      // PHASE 4: Lier une session observée à un agent 3D
      linkSessionToAgent: (sessionId: string, agentId: string) =>
        set((s: OfficeState) => {
          const agent = s.agents.get(agentId);
          if (!agent) return { agents: s.agents };
          const na = { ...agent, sessionId };
          const naMap = new Map(s.agents);
          naMap.set(agentId, na);
          return { agents: naMap };
        }),

      // PHASE 4: Synchroniser automatiquement les sessions observées vers les agents
      syncSessionsToAgents: () =>
        set((s: OfficeState) => {
          const newAgents = new Map(s.agents);
          for (const session of s.sessions) {
            // Chercher un agent avec le même sessionId ou en créer un mapping
            let matched = false;
            for (const [id, agent] of newAgents) {
              if (agent.sessionId === session.sessionId) {
                // Mettre à jour l'agent existant
                const na = { ...agent, lastTool: session.lastTool, state: mapSessionStatusToAgentState(session.status) };
                newAgents.set(id, na);
                matched = true;
                break;
              }
            }
            if (!matched) {
              // Créer un nouvel agent pour cette session
              const newAgent: Agent = {
                id: `agent-session-${session.sessionId}`,
                name: session.name || `Session-${session.sessionId.slice(0, 8)}`,
                department: 'Développement logiciel',
                displayName: session.name || `Agent ${session.sessionId.slice(0, 8)}`,
                state: mapSessionStatusToAgentState(session.status),
                lastTool: session.lastTool,
                sessionId: session.sessionId,
                position: [0, 0, 0],
                office: 'Bureau principal',
                skills: [],
              };
              newAgents.set(newAgent.id, newAgent);
            }
          }
          return { agents: newAgents };
        }),

      // PHASE 4: Mettre à jour un agent depuis une session observée
      updateAgentFromSession: (agentId: string, session: ObservedSession) =>
        set((s: OfficeState) => {
          const agent = s.agents.get(agentId);
          if (!agent) return { agents: s.agents };
          const na = {
            ...agent,
            state: mapSessionStatusToAgentState(session.status),
            lastTool: session.lastTool ?? agent.lastTool,
            sessionId: session.sessionId,
          };
          const naMap = new Map(s.agents);
          naMap.set(agentId, na);
          return { agents: naMap };
        }),
    }))
  );
}

export const useOfficeStore = makeStore();

/** Reporte sur chaque personnage l'état de sa mission la plus récente. */
export function applyMissions(agents: Map<string, Agent>, missions: Mission[]): Agent[] {
  const latest = new Map<string, Mission>();
  for (const m of missions) {
    if (!m.agentId) continue;
    const previous = latest.get(m.agentId);
    if (!previous || m.createdAt > previous.createdAt) latest.set(m.agentId, m);
  }
  // La session d'une mission en cours est déjà représentée par son personnage.
  const hidden = new Set(
    [...latest.values()]
      .filter((m) => (m.status === 'demarree' || m.status === 'en_cours') && agents.has(m.agentId!))
      .map((m) => `agent-session-${m.sessionId}`),
  );
  return Array.from(agents.values())
    .filter((a) => !hidden.has(a.id))
    .map((a) => {
      const m = latest.get(a.id);
      if (!m || m.status === 'interrompue') return a;
      const state: AgentState =
        m.status === 'demarree' ? 'mission_received'
        : m.status === 'en_cours' ? (m.lastTool ? 'tool_using' : 'active')
        : m.status === 'terminee' ? 'completed'
        : 'error';
      return { ...a, state, lastTool: m.lastTool ?? a.lastTool, mission: m.instruction };
    });
}

/** Hook pratique pour lire les agents comme un tableau (stabilisé via useMemo) */
export function useAgents(): Agent[] {
  const agentsMap = useOfficeStore((s) => s.agents);
  const missions = useOfficeStore((s) => s.missions);
  return useMemo(() => applyMissions(agentsMap, missions), [agentsMap, missions]);
}
