//! Registre SQLite de l'entreprise : agents, missions, événements, autorisations.
//!
//! La base vit dans `data_dir` (défaut : `data\office.db`). Les sessions et
//! journaux Claude Code ne sont jamais dupliqués ici : la base conserve
//! uniquement l'état de pilotage (missions lancées par l'application,
//! autorisations accordées, cache des agents découverts).

use std::path::Path;
use std::sync::{Arc, Mutex};

use anyhow::{Context, Result};
use rusqlite::{params, Connection};

/// Poignée vers la base SQLite, sécurisée par un `Mutex` (accès séquentiel).
/// Le `Arc` permet de cloner la poignée entre les modules (Db, ClaudeBridge).
#[derive(Clone)]
pub struct Db {
    conn: Arc<Mutex<Connection>>,
}

#[derive(Debug, Clone, serde::Serialize, serde::Deserialize)]
pub struct MissionRow {
    pub id: String,
    pub agent_id: Option<String>,
    pub project: String,
    pub department: String,
    pub instruction: String,
    pub permission_mode: String,
    pub status: String,
    pub created_at: String,
    pub ended_at: Option<String>,
    pub exit_code: Option<i64>,
    pub agent_id: Option<String>,
    pub session_id: Option<String>,
}

#[derive(Debug, Clone, serde::Serialize, serde::Deserialize)]
pub struct AgentRow {
    pub key: String,
    pub source: String,
    pub display_name: String,
    pub department: String,
    pub description: String,
}

#[derive(Debug, Clone, serde::Serialize, serde::Deserialize)]
pub struct AuthorizationRow {
    pub mission_id: String,
    pub action: String,
    pub granted_by: String,
    pub at: String,
}

impl Db {
    pub fn open(data_dir: &Path) -> Result<Self> {
        std::fs::create_dir_all(data_dir).context("création du data_dir")?;
        let path = data_dir.join("office.db");
        let conn = Connection::open(&path)
            .with_context(|| format!("ouverture de {}", path.display()))?;
        Self::migrate(&conn)?;
        Ok(Self {
            conn: Arc::new(Mutex::new(conn)),
        })
    }

    fn migrate(conn: &Connection) -> Result<()> {
        conn.execute_batch(
            "
            CREATE TABLE IF NOT EXISTS missions (
                id TEXT PRIMARY KEY,
                agent_id TEXT,
                project TEXT NOT NULL,
                department TEXT NOT NULL,
                instruction TEXT NOT NULL,
                permission_mode TEXT NOT NULL,
                status TEXT NOT NULL,
                created_at TEXT NOT NULL,
                ended_at TEXT,
                exit_code INTEGER
            );
            CREATE TABLE IF NOT EXISTS agents (
                key TEXT PRIMARY KEY,
                source TEXT NOT NULL,
                display_name TEXT NOT NULL,
                department TEXT NOT NULL,
                description TEXT NOT NULL DEFAULT ''
            );
            CREATE TABLE IF NOT EXISTS authorizations (
                mission_id TEXT NOT NULL,
                action TEXT NOT NULL,
                granted_by TEXT NOT NULL,
                at TEXT NOT NULL
            );
            CREATE INDEX IF NOT EXISTS idx_missions_status ON missions(status);
            ",
        )?;
        // Migration rétrocompatible des bases créées avant l’association mission-agent.
        let has_agent_id = {
            let mut statement = conn.prepare("PRAGMA table_info(missions)")?;
            let columns = statement.query_map([], |row| row.get::<_, String>(1))?;
            let found = columns.filter_map(|column| column.ok()).any(|name| name == "agent_id");
            found
        };
        if !has_agent_id {
            conn.execute("ALTER TABLE missions ADD COLUMN agent_id TEXT", [])?;
        }
        // Ajout colonne session_id si absente
        let has_session_id = {
            let mut statement = conn.prepare("PRAGMA table_info(missions)")?;
            let columns = statement.query_map([], |row| row.get::<_, String>(1))?;
            let found = columns.filter_map(|column| column.ok()).any(|name| name == "session_id");
            found
        };
        if !has_session_id {
            conn.execute("ALTER TABLE missions ADD COLUMN session_id TEXT", [])?;
        }
        Ok(())
    }

    fn lock(&self) -> Result<std::sync::MutexGuard<'_, Connection>> {
        self.conn
            .lock()
            .map_err(|_| anyhow::anyhow!("base verrouillée (poisoned)"))
    }

    pub fn insert_mission(&self, m: &MissionRow) -> Result<()> {
        let c = self.lock()?;
        c.execute(
            "INSERT OR REPLACE INTO missions (id,project,department,instruction,permission_mode,status,created_at,ended_at,exit_code,agent_id,session_id) VALUES (?1,?2,?3,?4,?5,?6,?7,?8,?9,?10,?11)",
            params![
                m.id,
                m.project,
                m.department,
                m.instruction,
                m.permission_mode,
                m.status,
                m.created_at,
                m.ended_at,
                m.exit_code,
                m.agent_id,
                m.session_id,
            ],
        )?;
        Ok(())
    }

    pub fn list_missions(&self) -> Result<Vec<MissionRow>> {
        let c = self.lock()?;
        let mut st = c.prepare("SELECT id,project,department,instruction,permission_mode,status,created_at,ended_at,exit_code,agent_id,session_id FROM missions ORDER BY created_at DESC")?;
        let rows = st
            .query_map([], |r| {
                Ok(MissionRow {
                    id: r.get(0)?,
                    project: r.get(1)?,
                    department: r.get(2)?,
                    instruction: r.get(3)?,
                    permission_mode: r.get(4)?,
                    status: r.get(5)?,
                    created_at: r.get(6)?,
                    ended_at: r.get(7)?,
                    exit_code: r.get(8)?,
                    agent_id: r.get(9)?,
                    session_id: r.get(10)?,
                })
            })?
            .collect::<rusqlite::Result<Vec<_>>>()?;
        Ok(rows)
    }

    /// Clôt les missions restées ouvertes après l'arrêt d'un précédent backend :
    /// plus aucun processus n'est suivi pour elles. Renvoie leur nombre.
    pub fn interrupt_orphan_missions(&self, ended_at: &str) -> Result<usize> {
        let c = self.lock()?;
        let n = c.execute(
            "UPDATE missions SET status = 'interrompue', ended_at = ?1
             WHERE status IN ('demarree', 'en_cours')",
            params![ended_at],
        )?;
        Ok(n)
    }

    pub fn record_authorization(&self, a: &AuthorizationRow) -> Result<()> {
        let c = self.lock()?;
        c.execute(
            "INSERT INTO authorizations VALUES (?1,?2,?3,?4)",
            params![a.mission_id, a.action, a.granted_by, a.at],
        )?;
        Ok(())
    }

    pub fn upsert_agent(&self, a: &AgentRow) -> Result<()> {
        let c = self.lock()?;
        c.execute(
            "INSERT OR REPLACE INTO agents VALUES (?1,?2,?3,?4,?5)",
            params![a.key, a.source, a.display_name, a.department, a.description],
        )?;
        Ok(())
    }

    pub fn list_agents(&self) -> Result<Vec<AgentRow>> {
        let c = self.lock()?;
        let mut st = c.prepare("SELECT key,source,display_name,department,description FROM agents")?;
        let rows = st
            .query_map([], |r| {
                Ok(AgentRow {
                    key: r.get(0)?,
                    source: r.get(1)?,
                    display_name: r.get(2)?,
                    department: r.get(3)?,
                    description: r.get(4)?,
                })
            })?
            .collect::<rusqlite::Result<Vec<_>>>()?;
        Ok(rows)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn migration_creates_tables() {
        let tmp = tempfile::tempdir().unwrap();
        let db = Db::open(tmp.path()).unwrap();
        assert!(db.list_missions().unwrap().is_empty());
        assert!(db.list_agents().unwrap().is_empty());
    }

    #[test]
    fn migration_ajoute_agent_id_aux_bases_existantes() {
        let tmp = tempfile::tempdir().unwrap();
        let path = tmp.path().join("office.db");
        {
            let conn = Connection::open(&path).unwrap();
            conn.execute_batch(
                "CREATE TABLE missions (
                    id TEXT PRIMARY KEY,
                    project TEXT NOT NULL,
                    department TEXT NOT NULL,
                    instruction TEXT NOT NULL,
                    permission_mode TEXT NOT NULL,
                    status TEXT NOT NULL,
                    created_at TEXT NOT NULL,
                    ended_at TEXT,
                    exit_code INTEGER
                );",
            ).unwrap();
        }
        let db = Db::open(tmp.path()).unwrap();
        let columns = {
            let conn = db.lock().unwrap();
            let mut statement = conn.prepare("PRAGMA table_info(missions)").unwrap();
            let rows = statement.query_map([], |row| row.get::<_, String>(1)).unwrap();
            let values = rows.collect::<rusqlite::Result<Vec<_>>>().unwrap();
            values
        };
        assert!(columns.iter().any(|column| column == "agent_id"));
    }

    #[test]
    fn mission_roundtrip() {
        let tmp = tempfile::tempdir().unwrap();
        let db = Db::open(tmp.path()).unwrap();
        let now = "2026-12-31T00:00:00Z";
        let m = MissionRow {
            id: "m-1".into(),
            agent_id: Some("agent-1".into()),
            project: "saas".into(),
            department: "Développement logiciel".into(),
            instruction: "Ajouter une route".into(),
            permission_mode: "manual".into(),
            status: "en_cours".into(),
            created_at: now.into(),
            ended_at: None,
            exit_code: None,
            agent_id: Some("agent-dev".into()),
            session_id: Some("s-1".into()),
        };
        db.insert_mission(&m).unwrap();
        let list = db.list_missions().unwrap();
        assert_eq!(list.len(), 1);
        assert_eq!(list[0].project, "saas");
        assert_eq!(list[0].agent_id.as_deref(), Some("agent-dev"));
        assert_eq!(list[0].session_id.as_deref(), Some("s-1"));
    }

    #[test]
    fn ancienne_base_migree_sans_perte() {
        let tmp = tempfile::tempdir().unwrap();
        let old = Connection::open(tmp.path().join("office.db")).unwrap();
        old.execute_batch(
            "CREATE TABLE missions (id TEXT PRIMARY KEY, project TEXT NOT NULL,
             department TEXT NOT NULL, instruction TEXT NOT NULL,
             permission_mode TEXT NOT NULL, status TEXT NOT NULL,
             created_at TEXT NOT NULL, ended_at TEXT, exit_code INTEGER);
             INSERT INTO missions VALUES ('v','p','d','i','plan','terminee','t',NULL,0);",
        )
        .unwrap();
        drop(old);
        for _ in 0..2 {
            let list = Db::open(tmp.path()).unwrap().list_missions().unwrap();
            assert_eq!(list.len(), 1);
            assert!(list[0].agent_id.is_none() && list[0].session_id.is_none());
        }
    }

    #[test]
    fn missions_orphelines_interrompues() {
        let tmp = tempfile::tempdir().unwrap();
        let db = Db::open(tmp.path()).unwrap();
        for (id, status) in [("a", "demarree"), ("b", "en_cours"), ("c", "terminee")] {
            db.insert_mission(&MissionRow {
                id: id.into(),
                project: "saas".into(),
                department: "Développement logiciel".into(),
                instruction: "test".into(),
                permission_mode: "plan".into(),
                status: status.into(),
                created_at: "2026-12-31T00:00:00Z".into(),
                ended_at: None,
                exit_code: None,
                agent_id: None,
                session_id: None,
            })
            .unwrap();
        }
        let now = "2027-01-01T00:00:00Z";
        assert_eq!(db.interrupt_orphan_missions(now).unwrap(), 2);
        for m in db.list_missions().unwrap() {
            if m.id == "c" {
                assert_eq!(m.status, "terminee");
                assert!(m.ended_at.is_none());
            } else {
                assert_eq!(m.status, "interrompue");
                assert_eq!(m.ended_at.as_deref(), Some(now));
            }
        }
        assert_eq!(db.interrupt_orphan_missions(now).unwrap(), 0);
    }
}
