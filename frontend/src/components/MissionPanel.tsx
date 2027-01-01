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
    missionDraftOpen, missionDraftDepartment, closeMissionDraft,
  } = useOfficeStore();
  const [open, setOpen] = useState(false);
  const [project, setProject] = useState('');
  const [department, setDepartment] = useState('');
  const [instruction, setInstruction] = useState('');
  const [mode, setMode] = useState('plan');
  const [sending, setSending] = useState(false);
  const notice = notifications.at(-1);

  // Ouverture pré-remplie depuis le panneau de détail 3D : quand un agent est
  // sélectionné dans la scène, on ouvre le formulaire avec son département.
  // C'est une synchronisation store Zustand (système externe) vers l'état local
  // du formulaire, le setState dans l'effet est ici le pattern attendu.
  /* eslint-disable react/set-state-in-effect */
  useEffect(() => {
    if (!missionDraftOpen) return;
    setOpen(true);
    if (missionDraftDepartment) setDepartment(missionDraftDepartment);
    closeMissionDraft();
  }, [missionDraftOpen, missionDraftDepartment, closeMissionDraft]);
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
      await api.createMission({
        project,
        department: department || departments[0]?.name || '',
        instruction: instruction.trim(),
        permission_mode: mode,
      });
      setInstruction('');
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
            Lancer la mission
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
