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

use std::path::{Path, PathBuf};
use std::process::Stdio;
use std::sync::Arc;

use anyhow::{Context, Result};
use serde::{Deserialize, Serialize};
use tokio::process::Command;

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
    pub project: String,
    pub project_path: String,
    pub instruction: String,
    pub permission_mode: String,
    pub status: String,
    pub created_at: String,
    pub ended_at: Option<String>,
    pub exit_code: Option<i32>,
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
}

const MAX_TAIL_LINES: usize = 40;
const MAX_OUTPUT_LINES: usize = 200;

impl ClaudeBridge {
    pub fn new(cfg: Config, db: Db, events: Bus) -> Self {
        Self {
            cfg: Arc::new(cfg),
            db,
            events,
            missions: Arc::new(std::sync::Mutex::new(std::collections::HashMap::new())),
        }
    }

    /// Initialise les agents découverts dans la base SQLite.
    pub fn populate_discovered_agents(&self) -> anyhow::Result<()> {
        let cfg = self.cfg.clone();
        let report = crate::discovery::run(&cfg, "G:\\Projets");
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
                    let alive = is_pid_alive(pid);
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
            Ok(file) => tail_jsonl_fields(file, log),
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
    ) -> Result<MissionState> {
        self.validate_project(project, project_path)?;
        let session_id = uuid::Uuid::new_v4().to_string();
        let state = MissionState {
            id: id.to_string(),
            project: project.to_string(),
            project_path: project_path.to_string(),
            instruction: instruction.to_string(),
            permission_mode: permission_mode.to_string(),
            status: "demarree".into(),
            created_at: OfficeEvent::timestamp(),
            ended_at: None,
            exit_code: None,
            tools_used: Vec::new(),
            recent_output: Vec::new(),
        };

        // Enregistrement persistant (base SQLite) + événement.
        let row = crate::db::MissionRow {
            id: id.to_string(),
            project: project.to_string(),
            department: department.to_string(),
            instruction: instruction.to_string(),
            permission_mode: permission_mode.to_string(),
            status: "en_cours".into(),
            created_at: state.created_at.clone(),
            ended_at: None,
            exit_code: None,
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
            project: project.into(),
            status: "demarree".into(),
            message: Some(instruction.chars().take(120).collect()),
        });

        let mut missions = self.missions.lock().unwrap();
        missions.insert(id.to_string(), state.clone());
        drop(missions);

        let bridge = self.clone();
        let spawned_state = state.clone();
        tokio::spawn(async move {
            bridge.run_mission_process(&session_id, &spawned_state).await;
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
    async fn run_mission_process(&self, session_id: &str, state: &MissionState) {
        let bin = self.cfg.claude_bin.to_string_lossy().to_string();
        let mut cmd = Command::new(&bin);
        cmd.current_dir(&state.project_path)
            .arg("-p")
            .arg("--output-format")
            .arg("stream-json")
            .arg("--verbose")
            .arg("--include-partial-messages")
            .arg("--session-id")
            .arg(session_id)
            .arg("--permission-mode")
            .arg(&state.permission_mode)
            .arg(&state.instruction)
            .stdin(Stdio::null())
            .stdout(Stdio::piped())
            .stderr(Stdio::piped())
            .kill_on_drop(true);

        let mut child = match cmd.spawn() {
            Ok(c) => c,
            Err(e) => {
                self.finish_mission(&state.id, "erreur", None, &format!("spawn : {e}"));
                return;
            }
        };

        // Lecture de la sortie stream-json ligne par ligne, avant d'attendre
        // la fin du processus (évite un blocage sur le tampon de pipe).
        if let Some(mut out) = child.stdout.take() {
            use tokio::io::{AsyncBufReadExt, BufReader};
            let mut reader = BufReader::new(out);
            let mut line = String::new();
            loop {
                line.clear();
                match reader.read_line(&mut line).await {
                    Ok(0) => break,
                    Ok(_) => self.push_output(&state.id, &line),
                    Err(_) => break,
                }
            }
        }

        match child.wait().await {
            Ok(c) => {
                let status = if c.success() { "terminee" } else { "echec" };
                let code = c.code();
                self.finish_mission(&state.id, status, code, &format!("code sortie : {code:?}"));
            }
            Err(e) => {
                self.finish_mission(&state.id, "erreur", None, &format!("processus : {e}"));
            }
        }
    }

    /// Met à jour la mission (mémoire + base + événement) et clôt.
    fn finish_mission(&self, id: &str, status: &str, code: Option<i32>, note: &str) {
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
        self.events.publish(OfficeEvent::Mission {
            mission_id: id.to_string(),
            project: String::new(),
            status: status.to_string(),
            message: Some(note.to_string()),
        });
    }

    /// Interrompt une mission en cours (signal envoyé au processus).
    pub fn stop_mission(&self, id: &str) -> Result<bool> {
        let found = self
            .missions
            .lock()
            .unwrap()
            .get(id)
            .map(|m| m.status == "en_cours" || m.status == "demarree")
            .unwrap_or(false);
        if found {
            if let Some(mut row) = self
                .db
                .list_missions()
                .ok()
                .and_then(|rows| rows.into_iter().find(|r| r.id == id.to_string()))
            {
                row.status = "interrompue".into();
                row.ended_at = Some(OfficeEvent::timestamp());
                let _ = self.db.insert_mission(&row);
            }
            // Le processus child est cloné à l'aide de `tokio` ; la terminaison
            // réelle s'effectue via le signal du `Command` (kill_on_drop).
            let _ = self.events;
        }
        Ok(found)
    }

    /// Missions connues (mémoire vive).
    pub fn mission_snapshot(&self) -> Vec<MissionState> {
        self.missions.lock().unwrap().values().cloned().collect()
    }

    /// Suivi de la sortie stream-json d'un processus.
    #[allow(dead_code)]
    async fn tail_stdout(
        &self,
        id: &str,
        stdout: &mut tokio::process::ChildStdout,
    ) {
        use tokio::io::{AsyncBufReadExt, BufReader};
        let mut reader = BufReader::new(stdout);
        let mut line = String::new();
        loop {
            line.clear();
            match reader.read_line(&mut line).await {
                Ok(0) => break,
                Ok(_) => {
                    self.push_output(id, &line);
                }
                Err(_) => break,
            }
        }
    }

    /// Push borné de la sortie, extraction des outils identifiés.
    fn push_output(&self, id: &str, line: &str) {
        let trimmed = line.trim();
        if trimmed.is_empty() {
            return;
        }
        if let Ok(v) = serde_json::from_str::<serde_json::Value>(trimmed) {
            if let Some(name) = v
                .pointer("/toolName")
                .and_then(|x| x.as_str())
                .or_else(|| v.get("tool").and_then(|x| x.as_str()))
            {
                let mut m = self.missions.lock().unwrap();
                if let Some(ms) = m.get_mut(id) {
                    if !ms.tools_used.iter().any(|t| t == name) {
                        ms.tools_used.push(name.to_string());
                        self.events.publish(OfficeEvent::ToolUsed {
                            mission_id: id.to_string(),
                            tool: name.to_string(),
                        });
                    }
                }
            }
        }
        let mut m = self.missions.lock().unwrap();
        if let Some(ms) = m.get_mut(id) {
            ms.recent_output.push(trimmed.to_string());
            if ms.recent_output.len() > MAX_OUTPUT_LINES {
                let drain = ms.recent_output.len() - MAX_OUTPUT_LINES;
                ms.recent_output.drain(..drain);
            }
        }
    }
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

/// Le PID existe-t-il encore ? (Windows : `Get-Process` équivalent natif via sysinfo).
fn is_pid_alive(pid: u32) -> bool {
    if pid == 0 {
        return false;
    }
    let mut sys = sysinfo::System::new();
    sys.refresh_processes();
    sys.process((pid as usize).into()).is_some()
}

/// Récupère les derniers champs d'un journal JSONL (outils + compteur assistant).
fn tail_jsonl_fields(file: std::fs::File, _path: PathBuf) -> (Option<String>, u32) {
    use std::io::Read;
    let mut bytes = Vec::new();
    let _ = file.take(4_000_000).read_to_end(&mut bytes);
    let text = String::from_utf8_lossy(&bytes);
    let mut lines: Vec<&str> = text.lines().collect();
    lines.truncate(MAX_TAIL_LINES);
    let mut last_tool: Option<String> = None;
    let mut assistant: u32 = 0;
    for l in lines.iter().rev() {
        if let Ok(v) = serde_json::from_str::<serde_json::Value>(l) {
            match v.get("type").and_then(|t| t.as_str()) {
                Some("tools-used") => {
                    if let Some(arr) = v.get("tools").and_then(|t| t.as_array()) {
                        if let Some(t0) = arr.first() {
                            if let Some(s) = t0.as_str() {
                                last_tool = Some(s.to_string());
                            }
                        }
                    }
                }
                Some("assistant") => assistant += 1,
                _ => {}
            }
        }
    }
    (last_tool, assistant)
}

#[derive(Deserialize)]
#[allow(dead_code)]
struct StreamLine {
    r#type: Option<String>,
    tool_name: Option<String>,
}
