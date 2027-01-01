import { useEffect, useState } from 'react';
import { api } from '../lib/api';
import { useOfficeStore } from '../store';

const MODES = [
  { value: 'manual', label: 'Demander à chaque action' },
  { value: 'plan', label: 'Planifier sans modifier' },
  { value: 'acceptEdits', label: 'Accepter les modifications de fichiers' },
];

export function MissionPanel() {
  const {
    projects, departments, missions, notifications, connected,
    missionDraftOpen, missionDraftDepartment, missionDraftAgentId, closeMissionDraft,
  } = useOfficeStore();
  const [open, setOpen] = useState(false);
  const [project, setProject] = useState('');
  const [department, setDepartment] = useState('');
  const [instruction, setInstruction] = useState('');
  const [mode, setMode] = useState('plan');
  const [sending, setSending] = useState(false);
  const [targetAgentId, setTargetAgentId] = useState('');
  const notice = notifications.at(-1);

  /* eslint-disable react/set-state-in-effect */
  useEffect(() => {
    if (!missionDraftOpen) return;
    setOpen(true);
    if (missionDraftDepartment) setDepartment(missionDraftDepartment);
    setTargetAgentId(missionDraftAgentId);
    closeMissionDraft();
  }, [missionDraftOpen, missionDraftDepartment, missionDraftAgentId, closeMissionDraft]);
  /* eslint-enable react/set-state-in-effect */

  useEffect(() => {
    if (!notice) return;
    const t = window.setTimeout(() => useOfficeStore.getState().removeNotification(notice.id), 5000);
    return () => window.clearTimeout(t);
  }, [notice]);

  const running = missions.filter((m) => m.status === 'demarree' || m.status === 'en_cours');
  const fail = (e: unknown) => useOfficeStore.getState().addNotification(String(e), 'error');

  async function launch() {
    setSending(true);
    try {
      const created = await api.createMission({
        project,
        department: department || departments[0]?.name || '',
        instruction: instruction.trim(),
        permission_mode: mode,
        agent_id: targetAgentId || undefined,
      });

      // Le POST confirme la création : rendre la mission immédiatement visible,
      // même si le GET /missions ou l'événement WebSocket arrive plus tard.
      const currentMissions = useOfficeStore.getState().missions;
      if (!currentMissions.some((mission) => mission.id === created.id)) {
        useOfficeStore.getState().addMission({
          id: created.id,
          project,
          projectPath: '',
          department: department || departments[0]?.name || '',
          instruction: instruction.trim(),
          permissionMode: mode,
          status: created.status as 'demarree' | 'en_cours',
          createdAt: new Date().toISOString(),
          toolsUsed: [],
          recentOutput: [],
          agentId: targetAgentId || undefined,
        });
      }

      // Le POST peut réussir avant que la lecture /missions ne reflète la mission.
      // On synchronise explicitement l'état UI et on tolère ce court délai backend.
      let synchronized = false;
      for (let attempt = 0; attempt < 6; attempt += 1) {
        const { live, historique } = await api.missions();
        const ids = new Set(live.map((mission) => mission.id));
        const all = [...live, ...historique.filter((mission) => !ids.has(mission.id))];
        synchronized = all.some((mission) => mission.id === created.id);
        useOfficeStore.getState().setMissions(
          all.sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
        );
        if (synchronized) break;
        if (attempt < 5) await new Promise((resolve) => window.setTimeout(resolve, 250));
      }

      // Le POST est la confirmation de création. Si la lecture de la liste
      // reste momentanément en retard, afficher immédiatement la mission
      // retournée par le backend plutôt que laisser l'interface vide.
      if (!synchronized) {
        const store = useOfficeStore.getState();
        store.addMission({
          id: created.id,
          project,
          projectPath: '',
          department: department || departments[0]?.name || '',
          instruction: instruction.trim(),
          permissionMode: mode,
          status: created.status as 'demarree' | 'en_cours',
          createdAt: new Date().toISOString(),
          toolsUsed: [],
          recentOutput: [],
          agentId: targetAgentId || undefined,
        });
      }
      setInstruction('');
      setTargetAgentId('');
    } catch (e) {
      fail(e);
    } finally {
      setSending(false);
    }
  }

  return (
    <div className="mission-panel">
      {notice && <p className="mission-notice" role="status">{notice.message}</p>}
      {open && (
        <div className="mission-form">
          <label>Projet
            <select value={project} onChange={(e) => setProject(e.target.value)}>
              <option value="">Choisir un projet</option>
              {projects.map((p) => <option key={p.name}>{p.name}</option>)}
            </select>
          </label>
          <label>Département
            <select value={department} onChange={(e) => setDepartment(e.target.value)}>
              {departments.map((d) => <option key={d.name}>{d.name}</option>)}
            </select>
          </label>
          <label>Permissions
            <select value={mode} onChange={(e) => setMode(e.target.value)}>
              {MODES.map((m) => <option key={m.value} value={m.value}>{m.label}</option>)}
            </select>
          </label>
          <label>Instruction
            <textarea rows={3} value={instruction} onChange={(e) => setInstruction(e.target.value)} />
          </label>
          <button type="button" disabled={!connected || sending || !project || !instruction.trim()} onClick={launch}>
            {sending ? 'Lancement…' : 'Lancer la mission'}
          </button>
          {running.map((m) => (
            <div className="mission-row" key={m.id}>
              <span>{m.project} : {m.instruction.slice(0, 40)}</span>
              <button type="button" onClick={() => api.stopMission(m.id).catch(fail)}>Arrêter</button>
            </div>
          ))}
        </div>
      )}
      <button type="button" aria-expanded={open} onClick={() => setOpen(!open)}>
        {open ? 'Fermer' : `Missions (${running.length})`}
      </button>
    </div>
  );
}
