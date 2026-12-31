import { useEffect, useRef } from 'react';
import { Canvas } from '@react-three/fiber';
import { OrbitControls, PerspectiveCamera } from '@react-three/drei';
import { OfficeBuilding } from './components/OfficeBuilding';
import { AgentCharacters } from './components/AgentCharacters';
import { ImmersiveControls } from './components/CameraController';
import { useOfficeStore } from './store';
import { api, createEventSocket } from './lib/api';

/** Composant principal qui initialise la connexion et lance la synchronisation */
export function App() {
  const {
    connected,
    setConnected,
    setAgents,
    setSessions,
    setMissions,
    setDepartments,
    setProjects,
    updateAgentState,
    updateMission,
    addNotification,
    viewMode,
  } = useOfficeStore();
  const isTouchDevice = typeof navigator !== 'undefined' && navigator.maxTouchPoints > 0;
  const wsRef = useRef<WebSocket | null>(null);
  const initRef = useRef(false);

  // Initialisation : récupération des données + ouverture WebSocket
  useEffect(() => {
    if (initRef.current) return;
    initRef.current = true;

    const load = async () => {
      try {
        const [, agents, sessions, missions, depts, discovery] = await Promise.all([
          api.state(),
          api.agents(),
          api.sessions(),
          api.missions(),
          api.departments(),
          api.discovery(),
        ]);

        setConnected(true);
        console.log('[App] Agents received:', agents);
        setAgents(agents);
        console.log('[App] After setAgents');
        setSessions(sessions);
        setMissions([...missions.live, ...missions.historique]);
        setDepartments(
          depts.map((name: string, i: number) => ({
            name,
            color: DEPT_COLORS[i % DEPT_COLORS.length],
            floor: Math.floor(i / 2),
            position: [i * 10, Math.floor(i / 2) * 8, 0] as [number, number, number],
            agents: [],
          }))
        );
        setProjects(discovery.mcp_files?.map((f: { name: string; source: string }) => ({ name: f.name, path: f.source })) || []);

        // WebSocket temps réel
        wsRef.current = createEventSocket(
          (ev: any) => handleEvent(ev),
          () => console.log('[WS] connecté'),
          () => {
            setConnected(false);
            addNotification('Connexion WebSocket perdue', 'warning');
            // Tentative de reconnexion après 3s
            setTimeout(() => {
              if (wsRef.current?.readyState === WebSocket.CLOSED) {
                initRef.current = false;
                load();
              }
            }, 3000);
          }
        );
      } catch (e) {
        console.error('Init failed', e);
        addNotification('Impossible de joindre le backend', 'error');
      }
    };

    load();

    return () => {
      wsRef.current?.close();
    };
  }, [
    setConnected,
    setAgents,
    setSessions,
    setMissions,
    setDepartments,
    setProjects,
    addNotification,
  ]);

  // Gestion des événements WebSocket
  const handleEvent = (ev: any) => {
    switch (ev.type) {
      case 'agentState':
        updateAgentState(ev.agentId, ev.state as any, ev.detail);
        break;
      case 'toolUsed': {
        // Le backend identifie la mission, pas l'agent : ne pas confondre les deux IDs.
        const mission = useOfficeStore.getState().missions.find((item) => item.id === ev.missionId);
        if (mission) {
          updateMission(ev.missionId, {
            toolsUsed: [...mission.toolsUsed, ev.tool].slice(-30),
          });
        }
        break;
      }
      case 'mission':
        updateMission(ev.missionId, { status: ev.status as any });
        addNotification(`Mission ${ev.missionId}: ${ev.status}`, 'info');
        break;
      case 'session':
        // Rafraîchir les sessions et synchroniser vers les agents
        api.sessions().then((sessions) => {
          setSessions(sessions);
        }).catch(console.error);
        break;
    }
  };

  return (
    <div className="office-app">
      <Canvas
        camera={{ position: [60, 55, 70], fov: 45 }}
        className="office-canvas" style={{ touchAction: 'none', background: '#1a1a2e' }}
        onCreated={({ gl }) => console.log('[R3F] Canvas created, gl:', !!gl)}
      >
        <PerspectiveCamera makeDefault position={[60, 55, 70]} />
        <ambientLight intensity={0.7} />
        <directionalLight position={[40, 80, 40]} intensity={1.4} castShadow />
        {viewMode === 'isometric' || isTouchDevice ? (
          <OrbitControls
            target={[0, 14, 0]}
            enablePan={true}
            enableZoom={true}
            enableRotate={true}
            minPolarAngle={0.1}
            maxPolarAngle={Math.PI / 2 - 0.05}
            minDistance={20}
            maxDistance={250}
          />
        ) : (
          <ImmersiveControls />
        )}
        <OfficeBuilding />
        <AgentCharacters />
      </Canvas>

      {/* UI Overlay - panels latéraux */}
      <div
        className="office-overlay"
      >
        <Header connected={connected} />
        <div className="office-content">
          <SidePanel />
          <MainArea />
          <DetailPanel />
        </div>
        <MobileToolbar />
      </div>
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
  const { agents, missions, sessions, connected } = useOfficeStore();
  const agentList = Array.from(agents.values());
  const working = agentList.filter((agent) => ['active', 'tool_using'].includes(agent.state)).length;
  const errors = agentList.filter((agent) => agent.state === 'error').length;
  const runningMissions = missions.filter((mission) => ['demarree', 'en_cours'].includes(mission.status)).length;
  const recentMissions = missions.slice(0, 4);

  return (
    <main className="office-main-area">
      <section className="office-dashboard" aria-label="Tableau de bord de l'entreprise virtuelle">
        <div className="office-dashboard-metrics">
          <div className="office-metric">
            <span>Agents</span><strong>{agentList.length}</strong>
          </div>
          <div className="office-metric">
            <span>En activité</span><strong>{working}</strong>
          </div>
          <div className="office-metric">
            <span>Missions actives</span><strong>{runningMissions}</strong>
          </div>
          <div className="office-metric">
            <span>Alertes</span><strong className={errors ? 'has-alerts' : ''}>{errors}</strong>
          </div>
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
  const { selectedAgentId, agents } = useOfficeStore();
  const agent = selectedAgentId ? agents.get(selectedAgentId) : null;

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