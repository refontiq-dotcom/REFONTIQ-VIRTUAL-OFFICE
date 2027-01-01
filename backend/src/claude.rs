//! Pont entre l'application et Claude Code.
//!
//! Deux canaux, tous deux **réels** (aucune simulation) :
//!
//! 1. **Observation** : lecture (tail -F) des journaux JSONL de session
//!    `~/.claude/projects/<projet>/<sessionId>.jsonl` et du registre
//!    live `~/.claude/sessions/*.json`. C'est le moyen d'observer les
//!    sessions déjà ouvertes dans VS Code **sans les modifier** et sans
//!    toucher à la configuration Claude Code.
//!
//! 2. **Lancement** : exécution de `claude -p --output-format stream-json
//!    --include-partial-messages <instruction>` dans le répertoire du
//!    projet sélectionné, en tant que **nouveau processus isolé**. Le
//!    backend ne remplace ni ne duplique l'installation existante : il
//!    invoque le même binaire que l'utilisateur, avec la même
//!    authentification, sans passer `--dangerously-skip-permissions` ni
//!    modifier les permissions de l'utilisateur.

use std::path::PathBuf;
use std::process::Stdio;
use std::sync::Arc;
use std::time::Duration;

use anyhow::Result;
use serde::Serialize;
use tokio::io::{AsyncBufReadExt, BufReader};
use tokio::process::{Child, Command};
use tokio::sync::Notify;

use crate::config::Config;
use crate::db::Db;
use crate::events::{Bus, OfficeEvent};

/// État de pilotage d'une session observée.
#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ObservedSession {
    pub session_id: String,
    pub pid: u32,
    pub cwd: String,
    pub name: Option<String>,
    pub status: String,
    pub version: Option<String>,
    pub last_activity: Option<i64>,
    /// Dernier outil identifié dans le journal, le cas échéant.
    pub last_tool: Option<String>,
    /// Nombre de messages assistant récents (indicateur d'activité).
    pub assistant_msgs: u32,
}

/// État de vie d'une mission lancée par l'application.
#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct MissionState {
    pub id: String,
    pub agent_id: Option<String>,
    pub session_id: String,
    pub project: String,
    pub project_path: String,
    pub instruction: String,
    pub permission_mode: String,
    pub status: String,
    pub created_at: String,
    pub ended_at: Option<String>,
    pub exit_code: Option<i32>,
    /// Outil en cours (le dernier appelé).
    pub last_tool: Option<String>,
    /// Derniers outils observés dans la sortie stream-json.
    pub tools_used: Vec<String>,
    /// Sortie récente (bornée à la taille max ci-dessous).
    pub recent_output: Vec<String>,
}

/// Pont Claude Code.
#[derive(Clone)]
pub struct ClaudeBridge {
    cfg: Arc<Config>,
    db: Db,
    events: Bus,
    /// Missions actives, par identifiant.
    missions: Arc<std::sync::Mutex<std::collections::HashMap<String, MissionState>>>,
    /// Signal d'arrêt de chaque mission active.
    stops: Arc<std::sync::Mutex<std::collections::HashMap<String, Arc<Notify>>>>,
}

/// Modes de permission acceptés depuis l'interface.
pub const PERMISSION_MODES: [&str; 3] = ["manual", "plan", "acceptEdits"];

const MAX_TAIL_LINES: usize = 200;
const MAX_TAIL_BYTES: u64 = 1_000_000;
const MAX_OUTPUT_LINES: usize = 200;

impl ClaudeBridge {
    pub fn new(cfg: Config, db: Db, events: Bus) -> Self {
        Self {
            cfg: Arc::new(cfg),
            db,
            events,
            missions: Arc::new(std::sync::Mutex::new(std::collections::HashMap::new())),
            stops: Default::default(),
        }
    }

    /// Initialise les agents découverts dans la base SQLite.
    pub fn populate_discovered_agents(&self) -> anyhow::Result<()> {
        let cfg = self.cfg.clone();
        let report = crate::discovery::run(&cfg, &cfg.projects_root);
        for item in &report.agents {
            if item.kind == "agent" || item.kind == "plugin-agents" {
                // Pour les agents globaux individuels
                if item.kind == "agent" {
                    let agent_row = crate::db::AgentRow {
                        key: format!("agent-{}", item.name.to_lowercase().replace(' ', "-")),
                        source: item.source.clone(),
                        display_name: item.name.clone(),
                        department: "Développement logiciel".to_string(), // département par défaut
                        description: item.note.clone().unwrap_or_default(),
                    };
                    let _ = self.db.upsert_agent(&agent_row);
                }
                // Pour les agents de plugin (comptage par plugin), créer un agent représentatif
                else if item.kind == "plugin-agents" {
                    let plugin_key = item.name.to_lowercase()
                        .replace(' ', "-")
                        .replace('(', "")
                        .replace(')', "")
                        .replace(',', "");
                    let agent_row = crate::db::AgentRow {
                        key: format!("plugin-{}-agents", plugin_key),
                        source: item.source.clone(),
                        display_name: item.name.clone(),
                        department: "Architecture et conception".to_string(),
                        description: item.note.clone().unwrap_or_default(),
                    };
                    let _ = self.db.upsert_agent(&agent_row);
                }
            }
        }
        Ok(())
    }

    // ------------------------------------------------------------------
    // 1. Observation : registre live des sessions (~/.claude/sessions)
    // ------------------------------------------------------------------

    /// Lecture du registre live : un fichier `.json` par processus de
    /// session actif (créé par Claude Code lui-même).
    pub fn observed_sessions(&self) -> Result<Vec<ObservedSession>> {
        let mut sys = sysinfo::System::new();
        sys.refresh_processes();
        let dir = self.cfg.claude_home.join("sessions");
        let mut out = Vec::new();
        if !dir.exists() {
            return Ok(out);
        }
        for entry in std::fs::read_dir(&dir)? {
            let entry = entry?;
            let path = entry.path();
            if path.extension().and_then(|e| e.to_str()) != Some("json") {
                continue;
            }
            if let Ok(raw) = std::fs::read_to_string(&path) {
                if let Ok(s) = serde_json::from_str::<serde_json::Value>(&raw) {
                    let pid = s.get("pid").and_then(|v| v.as_u64()).unwrap_or(0) as u32;
                    let alive = pid != 0 && sys.process((pid as usize).into()).is_some();
                    let session_id = s
                        .get("sessionId")
                        .and_then(|v| v.as_str())
                        .unwrap_or("inconnu")
                        .to_string();
                    let status = if alive {
                        s.get("status")
                            .and_then(|v| v.as_str())
                            .unwrap_or("active")
                            .to_string()
                    } else {
                        "terminee".to_string()
                    };
                    // Enrichissement par le journal JSONL (dernier outil).
                    let cwd = s
                        .get("cwd")
                        .and_then(|v| v.as_str())
                        .unwrap_or("")
                        .to_string();
                    let (last_tool, assistant_msgs) = self.enrich_from_log(&session_id, &cwd);
                    out.push(ObservedSession {
                        session_id,
                        pid,
                        cwd,
                        name: s.get("name").and_then(|v| v.as_str()).map(String::from),
                        status,
                        version: s.get("version").and_then(|v| v.as_str()).map(String::from),
                        last_activity: s.get("updatedAt").and_then(|v| v.as_i64()),
                        last_tool,
                        assistant_msgs,
                    });
                }
            }
        }
        out.sort_by(|a, b| b.last_activity.cmp(&a.last_activity));
        Ok(out)
    }

    /// Récupère le dernier outil et le compteur assistant d'un journal JSONL.
    fn enrich_from_log(&self, session_id: &str, cwd: &str) -> (Option<String>, u32) {
        let log = self.find_session_log(session_id, cwd);
        let Some(log) = log else {
            return (None, 0);
        };
        match std::fs::File::open(&log) {
            Ok(file) => tail_jsonl_fields(file),
            Err(_) => (None, 0),
        }
    }

    /// Localise le journal JSONL d'une session : `~/.claude/projects/<slug>/<id>.jsonl`.
    pub fn find_session_log(&self, session_id: &str, cwd: &str) -> Option<PathBuf> {
        let base = self.cfg.claude_home.join("projects");
        if !base.exists() {
            return None;
        }
        let target = format!("{session_id}.jsonl");
        if let Ok(entries) = std::fs::read_dir(&base) {
            for entry in entries.flatten() {
                let p = entry.path().join(&target);
                if p.exists() {
                    return Some(p);
                }
            }
        }
        // Repli : déduit le slug du cwd (Windows : `g:\Projets` -> `g--Projets`).
        if !cwd.is_empty() {
            let slug = slugify_cwd(cwd);
            let p = base.join(&slug).join(target);
            if p.exists() {
                return Some(p);
            }
        }
        None
    }

    // ------------------------------------------------------------------
    // 2. Lancement : `claude -p --output-format stream-json` isolé
    // ------------------------------------------------------------------

    /// Lance une mission dans le répertoire du projet.
    ///
    /// Sécurité :
    /// - chemin du projet validé contre la liste `cfg.projects` (rejet
    ///   si inconnu ou en dehors de `PROJETS_ROOT`) ;
    /// - mode de permission demandé tel quel (jamais `bypassPermissions`
    ///   sans demande explicite et confirmation) ;
    /// - le processus est lancé avec un `sessionId` propre (`--session-id`
    ///   généré ici) pour pouvoir le reprendre ou l'interrompre.
    pub async fn launch_mission(
        &self,
        id: &str,
        project: &str,
        project_path: &str,
        department: &str,
        instruction: &str,
        permission_mode: &str,
        agent_id: Option<&str>,
    ) -> Result<MissionState> {
        self.validate_project(project, project_path)?;
        if !PERMISSION_MODES.contains(&permission_mode) {
            anyhow::bail!("mode de permission refusé : {permission_mode}");
        }
        let session_id = uuid::Uuid::new_v4().to_string();
        let state = MissionState {
            id: id.to_string(),
            agent_id: agent_id.map(str::to_string),
            session_id: session_id.clone(),
            project: project.to_string(),
            project_path: project_path.to_string(),
            instruction: instruction.to_string(),
            permission_mode: permission_mode.to_string(),
            status: "demarree".into(),
            created_at: OfficeEvent::timestamp(),
            ended_at: None,
            exit_code: None,
            last_tool: None,
            tools_used: Vec::new(),
            recent_output: Vec::new(),
        };

        // Enregistrement persistant (base SQLite) + événement.
        let row = crate::db::MissionRow {
            id: id.to_string(),
            agent_id: agent_id.map(str::to_string),
            project: project.to_string(),
            department: department.to_string(),
            instruction: instruction.to_string(),
            permission_mode: permission_mode.to_string(),
            status: "en_cours".into(),
            created_at: state.created_at.clone(),
            ended_at: None,
            exit_code: None,
            agent_id: state.agent_id.clone(),
            session_id: Some(session_id.clone()),
        };
        self.db.insert_mission(&row)?;
        let auth = crate::db::AuthorizationRow {
            mission_id: id.to_string(),
            action: format!("lancement claude -p ({permission_mode})"),
            granted_by: "utilisateur".into(),
            at: OfficeEvent::timestamp(),
        };
        self.db.record_authorization(&auth)?;
        self.events.publish(OfficeEvent::Mission {
            mission_id: id.into(),
            agent_id: agent_id.map(str::to_string),
            project: project.into(),
            status: "demarree".into(),
            message: Some(instruction.chars().take(120).collect()),
        });

        let mut missions = self.missions.lock().unwrap();
        missions.insert(id.to_string(), state.clone());
        drop(missions);

        let stop = Arc::new(Notify::new());
        self.stops.lock().unwrap().insert(id.to_string(), stop.clone());

        let bridge = self.clone();
        let spawned_state = state.clone();
        tokio::spawn(async move {
            bridge.run_mission_process(&session_id, &spawned_state, stop).await;
        });
        Ok(state)
    }

    /// Validation stricte du chemin de projet : il doit être déclaré
    /// dans `cfg.projects` (ni chemin arbitraire, ni `..`).
    fn validate_project(&self, name: &str, path: &str) -> Result<()> {
        let allowed = self
            .cfg
            .projects
            .iter()
            .any(|p| p.name == name && canonical(&p.path) == canonical(path));
        if !allowed {
            anyhow::bail!("projet « {name} » ({path}) non autorisé par la configuration");
        }
        Ok(())
    }

    /// Exécute le processus `claude -p` et suit sa sortie stream-json.
    async fn run_mission_process(&self, session_id: &str, state: &MissionState, stop: Arc<Notify>) {
        let mut cmd = Command::new(&self.cfg.claude_bin);
        cmd.current_dir(&state.project_path)
            .args(["-p", "--output-format", "stream-json", "--verbose"])
            .arg("--include-partial-messages")
            .args(["--session-id", session_id])
            .args(["--permission-mode", &state.permission_mode])
            // Tout ce qui suit `--` est du texte, jamais une option.
            .arg("--")
            .arg(&state.instruction)
            .stdin(Stdio::null())
            .stdout(Stdio::piped())
            .stderr(Stdio::piped())
            .kill_on_drop(true);
        // Groupe de processus dédié : l'arrêt touche aussi les sous-processus.
        #[cfg(unix)]
        cmd.process_group(0);

        let mut child = match cmd.spawn() {
            Ok(c) => c,
            Err(e) => {
                self.finish_mission(&state.id, "erreur", None, &format!("spawn : {e}"));
                return;
            }
        };
        self.set_status(&state.id, "en_cours");

        // stdout et stderr sont lus en parallèle pour ne jamais bloquer le processus.
        let readers = [
            child.stdout.take().map(|o| self.spawn_reader(&state.id, o)),
            child.stderr.take().map(|e| self.spawn_reader(&state.id, e)),
        ];

        let result = tokio::select! {
            r = child.wait() => Some(r),
            _ = stop.notified() => None,
        };
        let stopped = result.is_none();
        let result = match result {
            Some(r) => r,
            None => {
                kill_tree(&mut child).await;
                child.wait().await
            }
        };
        for mut reader in readers.into_iter().flatten() {
            if tokio::time::timeout(Duration::from_secs(2), &mut reader).await.is_err() {
                reader.abort();
            }
        }
        match result {
            Ok(c) => {
                let status = if stopped {
                    "interrompue"
                } else if c.success() {
                    "terminee"
                } else {
                    "echec"
                };
                let code = c.code();
                self.finish_mission(&state.id, status, code, &format!("code sortie : {code:?}"));
            }
            Err(e) => self.finish_mission(&state.id, "erreur", None, &format!("processus : {e}")),
        }
    }

    fn spawn_reader<R>(&self, id: &str, stream: R) -> tokio::task::JoinHandle<()>
    where
        R: tokio::io::AsyncRead + Unpin + Send + 'static,
    {
        let bridge = self.clone();
        let id = id.to_string();
        tokio::spawn(async move {
            let mut lines = BufReader::new(stream).lines();
            while let Ok(Some(line)) = lines.next_line().await {
                bridge.push_output(&id, &line);
            }
        })
    }

    fn set_status(&self, id: &str, status: &str) {
        if let Some(ms) = self.missions.lock().unwrap().get_mut(id) {
            ms.status = status.to_string();
        }
    }

    /// Met à jour la mission (mémoire + base + événement) et clôt.
    fn finish_mission(&self, id: &str, status: &str, code: Option<i32>, note: &str) {
        self.stops.lock().unwrap().remove(id);
        let ended = OfficeEvent::timestamp();
        {
            let mut m = self.missions.lock().unwrap();
            if let Some(ms) = m.get_mut(id) {
                ms.status = status.to_string();
                ms.ended_at = Some(ended.clone());
                ms.exit_code = code;
                ms.recent_output.push(note.to_string());
                if ms.recent_output.len() > MAX_OUTPUT_LINES {
                    let drain = ms.recent_output.len() - MAX_OUTPUT_LINES;
                    ms.recent_output.drain(..drain);
                }
            }
        }
        // Mise à jour du statut en base (INSERT OR REPLACE sur la ligne existante).
        if let Some(mut existing) = self
            .db
            .list_missions()
            .ok()
            .and_then(|rows| rows.into_iter().find(|r| r.id == id))
        {
            existing.status = status.to_string();
            existing.ended_at = Some(ended);
            existing.exit_code = code.map(|c| c as i64);
            let _ = self.db.insert_mission(&existing);
        }
        let (project, agent_id) = self.missions.lock().unwrap().get(id)
            .map(|m| (m.project.clone(), m.agent_id.clone()))
            .unwrap_or_default();
        self.events.publish(OfficeEvent::Mission {
            mission_id: id.to_string(),
            agent_id,
            project,
            status: status.to_string(),
            message: Some(note.to_string()),
        });
    }

    /// Interrompt une mission en cours. Le statut passe à `interrompue`
    /// une fois le processus réellement terminé.
    pub fn stop_mission(&self, id: &str) -> Result<bool> {
        let stop = self.stops.lock().unwrap().get(id).cloned();
        Ok(stop.map(|s| s.notify_one()).is_some())
    }

    /// Missions connues (mémoire vive).
    pub fn mission_snapshot(&self) -> Vec<MissionState> {
        self.missions.lock().unwrap().values().cloned().collect()
    }

    /// Push borné de la sortie, extraction des outils identifiés.
    fn push_output(&self, id: &str, line: &str) {
        let trimmed = line.trim();
        if trimmed.is_empty() {
            return;
        }
        let tools = serde_json::from_str::<serde_json::Value>(trimmed)
            .map(|v| extract_tools(&v))
            .unwrap_or_default();
        let mut m = self.missions.lock().unwrap();
        let Some(ms) = m.get_mut(id) else { return };
        let agent_id = ms.agent_id.clone();
        for name in tools {
            if !ms.tools_used.contains(&name) {
                ms.tools_used.push(name.clone());
            }
            if ms.last_tool.as_deref() != Some(name.as_str()) {
                ms.last_tool = Some(name.clone());
                self.events.publish(OfficeEvent::ToolUsed {
                    mission_id: id.to_string(),
                    agent_id: agent_id.clone(),
                    tool: name,
                });
            }
        }
        ms.recent_output.push(trimmed.to_string());
        if ms.recent_output.len() > MAX_OUTPUT_LINES {
            let drain = ms.recent_output.len() - MAX_OUTPUT_LINES;
            ms.recent_output.drain(..drain);
        }
    }
}

/// Outils d'une ligne stream-json ou JSONL : blocs `tool_use` de `message.content`
/// et événements partiels `content_block_start`.
fn extract_tools(v: &serde_json::Value) -> Vec<String> {
    let content = v.pointer("/message/content").and_then(|c| c.as_array());
    content
        .into_iter()
        .flatten()
        .chain(v.pointer("/event/content_block"))
        .filter(|b| b["type"] == "tool_use")
        .filter_map(|b| b["name"].as_str().map(String::from))
        .collect()
}

/// Termine le processus et ses descendants.
async fn kill_tree(child: &mut Child) {
    if let Some(pid) = child.id() {
        #[cfg(windows)]
        let _ = Command::new("taskkill")
            .args(["/T", "/F", "/PID", &pid.to_string()])
            .status()
            .await;
        #[cfg(unix)]
        let _ = Command::new("kill")
            .args(["-KILL", "--", &format!("-{pid}")])
            .status()
            .await;
    }
    let _ = child.start_kill();
}

fn canonical(p: &str) -> String {
    // Normalise les doubles backslashes (JSON) en simples, puis convertit.
    let s = p.replace("\\\\", "\\");
    s.replace('\\', "/").to_lowercase()
}

/// Slugification du cwd telle que Claude Code la fait (`g:\Projets` -> `g--Projets`).
fn slugify_cwd(cwd: &str) -> String {
    let lower = cwd.to_lowercase();
    lower
        .chars()
        .map(|c| match c {
            ':' | '\\' | '/' | ' ' => '-',
            c => c,
        })
        .collect()
}
/// Dernier outil et nombre de messages assistant dans la fin d'un journal JSONL.
fn tail_jsonl_fields(mut file: std::fs::File) -> (Option<String>, u32) {
    use std::io::{Read, Seek, SeekFrom};
    let len = file.metadata().map(|m| m.len()).unwrap_or(0);
    let _ = file.seek(SeekFrom::Start(len.saturating_sub(MAX_TAIL_BYTES)));
    let mut bytes = Vec::new();
    let _ = file.read_to_end(&mut bytes);
    let text = String::from_utf8_lossy(&bytes);
    let lines: Vec<&str> = text.lines().collect();
    let mut last_tool = None;
    let mut assistant = 0;
    for l in &lines[lines.len().saturating_sub(MAX_TAIL_LINES)..] {
        let Ok(v) = serde_json::from_str::<serde_json::Value>(l) else {
            continue;
        };
        if v["type"] == "assistant" {
            assistant += 1;
        }
        let legacy = v.pointer("/tools/0").and_then(|t| t.as_str()).map(String::from);
        if let Some(t) = extract_tools(&v).pop().or(legacy) {
            last_tool = Some(t);
        }
    }
    (last_tool, assistant)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn outils_imbriques() {
        let v = serde_json::json!({"message":{"content":[{"type":"tool_use","name":"Bash"}]}});
        assert_eq!(extract_tools(&v), ["Bash"]);
    }

    #[test]
    fn lit_la_fin_du_journal() {
        use std::io::Write;
        let mut f = tempfile::NamedTempFile::new().unwrap();
        for i in 0..500 {
            writeln!(f, r#"{{"type":"assistant","message":{{"content":[{{"type":"tool_use","name":"T{i}"}}]}}}}"#).unwrap();
        }
        let (tool, n) = tail_jsonl_fields(f.reopen().unwrap());
        assert_eq!(tool.as_deref(), Some("T499"));
        assert_eq!(n, 200);
    }
}
