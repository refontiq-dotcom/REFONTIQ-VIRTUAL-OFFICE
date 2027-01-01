import { lazy, Suspense, useEffect } from 'react';
import { MissionPanel } from './components/MissionPanel';
import { useAgents, useOfficeStore } from './store';
import type { AgentState } from './store';
import { api, createEventSocket, type OfficeEvent } from './lib/api';
import { ImmersiveCrosshair, ImmersiveHUD } from './components/CameraController';

const Scene = lazy(() => import('./components/Scene'));

/** Composant principal qui initialise la connexion et lance la synchronisation */
export function App() {
  const connected = useOfficeStore((s) => s.connected);

  // Chargement initial, puis WebSocket avec reconnexion.
  useEffect(() => {
    let cancelled = false;
    let ws: WebSocket | null = null;
    let reconnectTimer: number | undefined;
    let connectionTimer: number | undefined;
    let watchdogTimer: number | undefined;
    const store = useOfficeStore.getState;
    const refreshMissions = () =>
      api.missions().then(({ live, historique }) => {
        // La mission en mémoire prime sur la ligne SQLite de même identifiant.
        const ids = new Set(live.map((m) => m.id));
        store().setMissions(
          [...live, ...historique.filter((m) => !ids.has(m.id))]
            .sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
        );
      }).catch(console.error);

    // Un seul timer de reconnexion peut être actif à la fois. Le délai de
    // connexion évite également de rester bloqué sur un socket CONNECTING.
    const scheduleReconnect = () => {
      if (cancelled || reconnectTimer !== undefined) return;
      store().setConnected(false);
      window.clearTimeout(connectionTimer);
      reconnectTimer = window.setTimeout(() => {
        reconnectTimer = undefined;
        connectSocket();
      }, 3000);
    };

    const connectSocket = () => {
      if (cancelled) return;
      window.clearTimeout(reconnectTimer);
      reconnectTimer = undefined;
      window.clearTimeout(connectionTimer);

      // Ferme toute ancienne instance avant de créer le nouveau flux.
      if (ws && ws.readyState < WebSocket.CLOSING) ws.close();

      const socket = createEventSocket(
        handleEvent,
        () => {
          if (cancelled) return;
          window.clearTimeout(connectionTimer);
          window.clearTimeout(reconnectTimer);
          reconnectTimer = undefined;
          store().setConnected(true);
        },
        () => {
          if (ws !== socket) return;
          ws = null;
          scheduleReconnect();
        },
      );
      ws = socket;
      connectionTimer = window.setTimeout(() => {
        if (ws === socket && socket.readyState === WebSocket.CONNECTING) {
          socket.close();
        }
      }, 8000);
    };

    const handleEvent = (ev: OfficeEvent) => {
      switch (ev.type) {
        case 'agentState':
          store().updateAgentState(ev.agentId, ev.state as AgentState, ev.detail);
          break;
        case 'toolUsed': {
          const mission = store().missions.find((m) => m.id === ev.missionId);
          if (mission) {
            store().updateMission(ev.missionId, {
              lastTool: ev.tool,
              toolsUsed: [...new Set([...mission.toolsUsed, ev.tool])].slice(-30),
            });
          }
          const agentId = ev.agentId ?? mission?.agentId;
          if (agentId) store().updateAgentTool(agentId, ev.tool);
          break;
        }
        case 'mission': {
          refreshMissions();
          const mission = store().missions.find((item) => item.id === ev.missionId);
          const agentId = ev.agentId ?? mission?.agentId;
          if (agentId) {
            const state: AgentState = ['demarree', 'en_cours'].includes(ev.status)
              ? 'active'
              : ev.status === 'terminee'
                ? 'completed'
                : ['echec', 'erreur'].includes(ev.status)
                  ? 'error'
                  : 'available';
            store().updateAgentState(agentId, state);
          }
          store().addNotification(`Mission ${ev.project} : ${ev.status.replace('_', ' ')}`);
          break;
        }
        case 'session':
          api.sessions().then(store().setSessions).catch(console.error);
          break;
      }
    };

    // Filet de sécurité : certains environnements interrompent une socket sans
    // livrer immédiatement l'événement close. Le watchdog relance alors le flux.
    watchdogTimer = window.setInterval(() => {
      if (!cancelled && (!ws || ws.readyState === WebSocket.CLOSED)) {
        scheduleReconnect();
      }
    }, 1000);

    async function load() {
      try {
        const [state, agents, sessions, depts] = await Promise.all([
          api.state(), api.agents(), api.sessions(), api.departments(),
        ]);
        if (cancelled) return;
        store().setAgents(agents);
        store().setSessions(sessions);
        store().setProjects(state.projects.map((name) => ({ name, path: '' })));
        store().setDepartments(
          depts.map((name, i) => ({
            name,
            color: DEPT_COLORS[i % DEPT_COLORS.length],
            floor: Math.floor(i / 2),
            position: [i * 10, Math.floor(i / 2) * 8, 0] as [number, number, number],
            agents: [],
          })),
        );
        await refreshMissions();
        if (cancelled) return;
        connectSocket();
      } catch (e) {
        console.error('Init failed', e);
        if (!cancelled) {
          store().setConnected(false);
          window.clearTimeout(reconnectTimer);
          reconnectTimer = window.setTimeout(() => {
            reconnectTimer = undefined;
            load();
          }, 3000);
        }
      }
    }

    load();
    return () => {
      cancelled = true;
      window.clearTimeout(reconnectTimer);
      window.clearTimeout(connectionTimer);
      window.clearInterval(watchdogTimer);
      ws?.close();
    };
  }, []);

  return (
    <div className="office-app">
      <Suspense fallback={<div className="office-canvas" />}>
        <Scene />
      </Suspense>

      {/* UI Overlay - panels latéraux */}
      <div className="office-overlay">
        <Header connected={connected} />
        <div className="office-content">
          <SidePanel />
          <MainArea />
          <DetailPanel />
        </div>
        <MobileToolbar />
        <MissionPanel />
      </div>

      {/* Immersive HUD + Crosshair (overlay au-dessus du Canvas) */}
      <ImmersiveCrosshair />
      <ImmersiveHUD />
    </div>
  );
}

// Couleurs par département
const DEPT_COLORS = [
  '#1e3a5f', // Direction générale
  '#2d6a4f', // Architecture
  '#3d5a80', // Développement
  '#98c1d9', // Qualité
  '#e63946', // Sécurité
  '#f77f00', // Recherche
  '#fcbf49', // Design
  '#06d6a0', // Infrastructure
];

function Header({ connected }: { connected: boolean }) {
  return (
    <header
      className="office-header"
      style={{
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        padding: '12px 24px',
        background: 'rgba(15, 15, 25, 0.95)',
        borderBottom: '1px solid rgba(255,255,255,0.1)',
        pointerEvents: 'auto',
        zIndex: 100,
        fontFamily: 'system-ui, sans-serif',
      }}
    >
      <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
        <span style={{ fontSize: '20px', fontWeight: 700, color: '#fff' }}>REFONTIQ</span>
        <span style={{ fontSize: '12px', color: '#888', textTransform: 'uppercase' }}>Virtual Office</span>
      </div>
      <div style={{ display: 'flex', alignItems: 'center', gap: '16px' }}>
        <span
          style={{
            width: '10px',
            height: '10px',
            borderRadius: '50%',
            background: connected ? '#06d6a0' : '#e63946',
            boxShadow: connected ? '0 0 8px #06d6a0' : '0 0 8px #e63946',
          }}
        />
        <span style={{ fontSize: '13px', color: '#ccc' }}>
          {connected ? 'Connecté au backend' : 'Déconnecté'}
        </span>
      </div>
    </header>
  );
}

function SidePanel() {
  const {
    departments, viewMode, setViewMode, projects, agents,
    setSelectedAgentId, addNotification,
  } = useOfficeStore();

  return (
    <aside
      className="office-side-panel"
      style={{
        width: '280px',
        background: 'rgba(15, 15, 25, 0.95)',
        borderRight: '1px solid rgba(255,255,255,0.1)',
        padding: '16px',
        overflow: 'auto',
        display: 'flex',
        flexDirection: 'column',
        gap: '16px',
        fontFamily: 'system-ui, sans-serif',
      }}
    >
      <section>
        <h3 style={{ margin: '0 0 8px', fontSize: '13px', color: '#888', textTransform: 'uppercase' }}>
          Vue
        </h3>
        <div style={{ display: 'flex', gap: '8px' }}>
          <button
            onClick={() => setViewMode('isometric')}
            style={{
              flex: 1,
              padding: '8px',
              border: `1px solid ${viewMode === 'isometric' ? '#06d6a0' : 'rgba(255,255,255,0.2)'}`,
              background: viewMode === 'isometric' ? 'rgba(6,214,160,0.15)' : 'transparent',
              color: '#fff',
              borderRadius: '6px',
              cursor: 'pointer',
              fontSize: '12px',
            }}
          >
            Isométrique
          </button>
          <button
            onClick={() => setViewMode('immersive')}
            style={{
              flex: 1,
              padding: '8px',
              border: `1px solid ${viewMode === 'immersive' ? '#06d6a0' : 'rgba(255,255,255,0.2)'}`,
              background: viewMode === 'immersive' ? 'rgba(6,214,160,0.15)' : 'transparent',
              color: '#fff',
              borderRadius: '6px',
              cursor: 'pointer',
              fontSize: '12px',
            }}
          >
            Immersive
          </button>
        </div>
      </section>

      <section>
        <h3 style={{ margin: '0 0 8px', fontSize: '13px', color: '#888', textTransform: 'uppercase' }}>
          Départements
        </h3>
        <ul style={{ margin: 0, padding: 0, listStyle: 'none', display: 'flex', flexDirection: 'column', gap: '6px' }}>
          {departments.map((d: { name: string; color: string; floor: number }) => (
            <li key={d.name}>
              <button
                type="button"
                aria-label={`Ouvrir le département ${d.name}`}
                onClick={() => {
                  const agent = Array.from(agents.values()).find((item) => item.department === d.name);
                  if (agent) setSelectedAgentId(agent.id);
                  else addNotification(`Aucun agent actuellement affecté à ${d.name}`, 'info');
                }}
                style={{
                  width: '100%',
                  textAlign: 'left',
                  padding: '8px 12px',
                  border: 'none',
                  background: 'transparent',
                  color: '#ddd',
                  borderRadius: '6px',
                  cursor: 'pointer',
                  fontSize: '13px',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '8px',
                }}
              >
                <span
                  style={{
                    width: '10px',
                    height: '10px',
                    borderRadius: '50%',
                    background: d.color,
                  }}
                />
                {d.name}
                <span style={{ color: '#666', fontSize: '11px' }}>
                  {Array.from(agents.values()).filter((agent) => agent.department === d.name).length} agent(s) · Étage {d.floor}
                </span>
              </button>
            </li>
          ))}
        </ul>
      </section>

      <section>
        <h3 style={{ margin: '0 0 8px', fontSize: '13px', color: '#888', textTransform: 'uppercase' }}>
          Projets
        </h3>
        <ul style={{ margin: 0, padding: 0, listStyle: 'none', display: 'flex', flexDirection: 'column', gap: '4px' }}>
          {projects.slice(0, 8).map((p: { name: string }) => (
            <li key={p.name}>
              <span style={{ fontSize: '12px', color: '#aaa' }}>{p.name}</span>
            </li>
          ))}
          {projects.length > 8 && (
            <li>
              <span style={{ fontSize: '11px', color: '#666' }}>+{projects.length - 8} autres...</span>
            </li>
          )}
        </ul>
      </section>
    </aside>
  );
}

function MainArea() {
  const { agents, missions, sessions, connected, setSelectedAgentId } = useOfficeStore();
  const agentList = Array.from(agents.values());
  const working = agentList.filter((agent) => ['active', 'tool_using'].includes(agent.state)).length;
  const errors = agentList.filter((agent) => agent.state === 'error').length;
  const runningMissions = missions.filter((mission) => ['demarree', 'en_cours'].includes(mission.status)).length;
  const recentMissions = missions.slice(0, 4);

  // Helpers pour la navigation intelligente
  const firstWorkingAgent = agentList.find((a) => ['active', 'tool_using'].includes(a.state));
  const firstErrorAgent = agentList.find((a) => a.state === 'error');
  const firstAgent = agentList[0];

  // Carte : Agents totaux → sélectionne le premier agent (ou ouvre la vue liste)
  const handleAgentsClick = () => {
    if (firstAgent) {
      setSelectedAgentId(firstAgent.id);
    }
  };

  // Carte : En activité → sélectionne le premier agent actif/occupé
  const handleWorkingClick = () => {
    if (firstWorkingAgent) {
      setSelectedAgentId(firstWorkingAgent.id);
    } else if (firstAgent) {
      // Fallback : premier agent dispo
      setSelectedAgentId(firstAgent.id);
    }
  };

  // Carte : Missions actives → bascule vers le panneau Missions (existant en bas à droite)
  const handleMissionsClick = () => {
    // Le panneau MissionPanel est déjà accessible via le toggle en bas à droite.
    // On force le focus visuel en scrollant ou en sélectionnant une mission si besoin.
    const panelToggle = document.querySelector('.mission-panel button[aria-expanded="false"]') as HTMLElement;
    panelToggle?.click();
  };

  // Carte : Alertes → sélectionne le premier agent en erreur, ou montre les notifications
  const handleAlertsClick = () => {
    if (firstErrorAgent) {
      setSelectedAgentId(firstErrorAgent.id);
    }
    // Si pas d'erreur, le panneau de détail montrera "pas d'alerte" (état vide géré)
  };

  return (
    <main className="office-main-area">
      <section className="office-dashboard" aria-label="Tableau de bord de l'entreprise virtuelle">
        <div className="office-dashboard-metrics">
          <button
            type="button"
            className="office-metric"
            onClick={handleAgentsClick}
            aria-label={`Voir les ${agentList.length} agents — cliquez pour sélectionner le premier`}
          >
            <span>Agents</span><strong>{agentList.length}</strong>
          </button>
          <button
            type="button"
            className="office-metric"
            onClick={handleWorkingClick}
            aria-label={`Voir les ${working} agents en activité — cliquez pour sélectionner le premier actif`}
            disabled={working === 0}
          >
            <span>En activité</span><strong>{working}</strong>
          </button>
          <button
            type="button"
            className="office-metric"
            onClick={handleMissionsClick}
            aria-label={`Voir les ${runningMissions} missions actives — cliquez pour ouvrir le panneau missions`}
          >
            <span>Missions actives</span><strong>{runningMissions}</strong>
          </button>
          <button
            type="button"
            className="office-metric"
            onClick={handleAlertsClick}
            aria-label={`Voir les ${errors} alertes — cliquez pour sélectionner l'agent en erreur`}
            disabled={errors === 0}
          >
            <span>Alertes</span><strong className={errors ? 'has-alerts' : ''}>{errors}</strong>
          </button>
        </div>
        <div className="office-dashboard-activity">
          <div className="office-dashboard-heading">
            <strong>Activité récente</strong>
            <span>{connected ? 'Synchronisation active' : 'En attente du backend'}</span>
          </div>
          {recentMissions.length ? recentMissions.map((mission) => (
            <div className="office-activity-row" key={mission.id}>
              <span className="office-activity-project">{mission.project}</span>
              <span className="office-activity-department">{mission.department}</span>
              <span className={`office-activity-status status-${mission.status}`}>
                {mission.status.replace('_', ' ')}
              </span>
            </div>
          )) : (
            <div className="office-activity-empty">
              Aucune mission enregistrée. Les sessions Claude Code observées : {sessions.length}.
            </div>
          )}
        </div>
      </section>
    </main>
  );
}

function MobileToolbar() {
  const { viewMode, setViewMode, selectedAgentId } = useOfficeStore();
  return (
    <nav className="office-mobile-toolbar" aria-label="Commandes de navigation">
      <button type="button" aria-pressed={viewMode === 'isometric'} onClick={() => setViewMode('isometric')}>Vue globale</button>
      <button type="button" aria-pressed={viewMode === 'immersive'} onClick={() => setViewMode('immersive')}>Vue libre</button>
      <span>{selectedAgentId ? 'Agent sélectionné' : 'Touchez un agent pour ses détails'}</span>
    </nav>
  );
}

function DetailPanel() {
  const { selectedAgentId, openMissionDraft } = useOfficeStore();
  const agents = useAgents();
  const agent = agents.find((a) => a.id === selectedAgentId);

  if (!agent) {
    return (
      <aside
        className="office-detail-panel"
        style={{
          width: '340px',
          background: 'rgba(15, 15, 25, 0.95)',
          borderLeft: '1px solid rgba(255,255,255,0.1)',
          padding: '16px',
          fontFamily: 'system-ui, sans-serif',
          color: '#666',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        Cliquez sur un agent pour voir ses détails
      </aside>
    );
  }

  return (
    <aside
      className="office-detail-panel"
      style={{
        width: '340px',
        background: 'rgba(15, 15, 25, 0.95)',
        borderLeft: '1px solid rgba(255,255,255,0.1)',
        padding: '16px',
        overflow: 'auto',
        fontFamily: 'system-ui, sans-serif',
      }}
    >
      <h3 style={{ margin: '0 0 12px', fontSize: '14px', color: '#fff' }}>
        {agent.displayName} <span style={{ color: '#888', fontWeight: 400 }}>({agent.name})</span>
      </h3>
      <dl style={{ margin: 0, display: 'grid', gridTemplateColumns: 'auto 1fr', gap: '6px 12px', fontSize: '13px' }}>
        <dt style={{ color: '#888' }}>Département</dt>
        <dd style={{ margin: 0, color: '#ddd' }}>{agent.department}</dd>
        <dt style={{ color: '#888' }}>État</dt>
        <dd style={{ margin: 0 }}>
          <span
            style={{
              display: 'inline-block',
              padding: '2px 8px',
              borderRadius: '999px',
              fontSize: '11px',
              background: STATE_COLORS[agent.state] || '#555',
              color: '#fff',
              textTransform: 'capitalize',
            }}
          >
            {agent.state.replace('_', ' ')}
          </span>
        </dd>
        <dt style={{ color: '#888' }}>Session</dt>
        <dd style={{ margin: 0, color: '#aaa', fontFamily: 'monospace', fontSize: '11px' }}>
          {agent.sessionId || '—'}
        </dd>
        <dt style={{ color: '#888' }}>Mission</dt>
        <dd style={{ margin: 0, color: '#aaa' }}>{agent.mission || '—'}</dd>
        <dt style={{ color: '#888' }}>Dernier outil</dt>
        <dd style={{ margin: 0, color: '#aaa', fontFamily: 'monospace', fontSize: '11px' }}>
          {agent.lastTool || '—'}
        </dd>
        <dt style={{ color: '#888' }}>Skills</dt>
        <dd style={{ margin: 0, color: '#aaa', fontSize: '11px' }}>
          {agent.skills.length ? agent.skills.join(', ') : '—'}
        </dd>
      </dl>

      <button
        type="button"
        onClick={() => openMissionDraft(agent.department, agent.id)}
        style={{
          marginTop: '14px',
          width: '100%',
          padding: '10px',
          border: '1px solid rgba(6,214,160,0.5)',
          background: 'rgba(6,214,160,0.15)',
          color: '#06d6a0',
          borderRadius: '6px',
          cursor: 'pointer',
          fontSize: '13px',
          fontWeight: 600,
        }}
      >
        Lancer une mission pour {agent.displayName}
      </button>
    </aside>
  );
}

const STATE_COLORS: Record<string, string> = {
  available: '#06d6a0',
  mission_received: '#fcbf49',
  active: '#3d5a80',
  tool_using: '#f77f00',
  collaborating: '#2d6a4f',
  waiting: '#98c1d9',
  error: '#e63946',
  completed: '#1e3a5f',
  disconnected: '#666',
  unknown: '#888',
};