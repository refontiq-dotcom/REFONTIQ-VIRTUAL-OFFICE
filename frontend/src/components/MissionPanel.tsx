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
    missionDraftOpen, missionDraftDepartment, missionDraftAgentId, closeMissionDraft, agents,
  } = useOfficeStore();
  const [open, setOpen] = useState(false);
  const [project, setProject] = useState('');
  const [department, setDepartment] = useState('');
  const [instruction, setInstruction] = useState('');
  const [mode, setMode] = useState('plan');
  const [sending, setSending] = useState(false);
  const [agentId, setAgentId] = useState('');
  const notice = notifications.at(-1);

  /* eslint-disable react/set-state-in-effect */
  useEffect(() => {
    if (!missionDraftOpen) return;
    setOpen(true);
    if (missionDraftDepartment) setDepartment(missionDraftDepartment);
    setAgentId(missionDraftAgentId);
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
        agent_id: agentId || undefined,
      });

      // Le POST est l'accusé de création : mettre à jour l'interface immédiatement.
      // La synchronisation REST est déjà déclenchée par l'événement WebSocket
      // « mission » dans App ; ne pas bloquer le formulaire sur des GET répétés.
      const createdMission = {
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
        agentId: agentId || undefined,
      };
      const currentMissions = useOfficeStore.getState().missions;
      if (!currentMissions.some((mission) => mission.id === created.id)) {
        useOfficeStore.getState().setMissions(
          [createdMission, ...currentMissions].sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
        );
      }

      setInstruction('');
      setAgentId('');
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
          {agents.get(agentId) && (
            <div className="mission-row">
              <span>Agent : {agents.get(agentId)!.displayName}</span>
              <button type="button" onClick={() => setAgentId('')}>Retirer</button>
            </div>
          )}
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
