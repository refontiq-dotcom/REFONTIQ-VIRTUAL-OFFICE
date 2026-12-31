//! Configuration du backend, lue depuis l'environnement et un fichier JSON optionnel.

use std::path::{Path, PathBuf};

use anyhow::Result;

/// Configuration résolu du backend.
#[derive(Clone, Debug)]
pub struct Config {
    /// Port local d'écoute (127.0.0.1 uniquement par défaut).
    pub host: String,
    pub port: u16,
    /// Répertoire de données (base SQLite, sorties de missions).
    pub data_dir: PathBuf,
    /// Chemin du binaire `claude`.
    pub claude_bin: PathBuf,
    /// Racine du dépôt utilisateur de Claude Code (`~/.claude`).
    pub claude_home: PathBuf,
    /// Registre des projets autorisés : nom -> chemin.
    pub projects: Vec<ProjectEntry>,
    /// Dossier dont les sous-dossiers sont des projets autorisés.
    pub projects_root: String,
}

/// Un projet que l'interface peut cibler pour une mission.
#[derive(Clone, Debug, serde::Serialize, serde::Deserialize)]
pub struct ProjectEntry {
    pub name: String,
    pub path: String,
}

fn claude_home_default() -> PathBuf {
    let home = std::env::var_os("USERPROFILE")
        .or_else(|| std::env::var_os("HOME"))
        .map(PathBuf::from)
        .unwrap_or_else(|| PathBuf::from("."));
    home.join(".claude")
}

fn claude_bin_default() -> PathBuf {
    let local = std::env::var_os("LOCALAPPDATA").map(PathBuf::from);
    let candidates = local
        .as_ref()
        .map(|l| l.join("Programs").join("Claude").join("claude.cmd"))
        .into_iter()
        .collect::<Vec<_>>();
    for c in &candidates {
        if c.exists() {
            return c.clone();
        }
    }
    PathBuf::from("claude")
}

impl Config {
    /// Charge la configuration : défauts sûrs, surchargés par l'environnement,
    /// puis par `office.json` si présent à côté du dépôt.
    pub fn load() -> Result<Self> {
        let data_dir = std::env::var("OFFICE_DATA_DIR")
            .map(PathBuf::from)
            .unwrap_or_else(|_| PathBuf::from("data"));
        let claude_home = std::env::var("CLAUDE_HOME")
            .map(PathBuf::from)
            .unwrap_or_else(|_| claude_home_default());
        let claude_bin = std::env::var("CLAUDE_BIN")
            .map(PathBuf::from)
            .unwrap_or_else(|_| claude_bin_default());

        let default_root = claude_home_default()
            .with_file_name("Projets")
            .display()
            .to_string();
        let mut cfg = Self {
            host: "127.0.0.1".into(),
            port: 8787,
            data_dir,
            claude_home,
            claude_bin,
            projects: Vec::new(),
            projects_root: default_root,
        };

        // Surcharge optionnelle par office.json (n'expose jamais de secret).
        let office_json = Path::new("office.json");
        if office_json.exists() {
            let raw = std::fs::read_to_string(office_json)?;
            let overlay: serde_json::Value = serde_json::from_str(&raw)?;
            if let Some(p) = overlay.get("port").and_then(|v| v.as_u64()) {
                cfg.port = p as u16;
            }
            if let Some(h) = overlay.get("host").and_then(|v| v.as_str()) {
                // Sécurité : on refuse d'écouter hors boucle locale.
                if h != "127.0.0.1" && h != "localhost" {
                    anyhow::bail!(
                        "host non local ({h}) refusé : le backend n'écoute que sur 127.0.0.1"
                    );
                }
                cfg.host = h.into();
            }
            if let Some(r) = overlay.get("projects_root").and_then(|v| v.as_str()) {
                cfg.projects_root = r.into();
            }
            if let Some(arr) = overlay.get("projects").and_then(|v| v.as_array()) {
                let mut merged = cfg.projects.clone();
                for item in arr {
                    if let Ok(entry) = serde_json::from_value(item.clone()) {
                        merged.push(entry);
                    }
                }
                cfg.projects = merged;
            }
        }
        if let Ok(root) = std::env::var("PROJETS_ROOT") {
            cfg.projects_root = root;
        }
        cfg.projects.extend(default_projects(&cfg.projects_root));
        Ok(cfg)
    }
}

fn default_projects(root: &str) -> Vec<ProjectEntry> {
    let mut out = Vec::new();
    for dir in std::fs::read_dir(root).into_iter().flatten() {
        if let Ok(entry) = dir {
            let path = entry.path();
            if path.is_dir() {
                if let Some(name) = entry.file_name().to_str() {
                    if !name.starts_with('.') {
                        out.push(ProjectEntry {
                            name: name.to_string(),
                            path: path.display().to_string(),
                        });
                    }
                }
            }
        }
    }
    out
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn host_must_stay_local() {
        // Le comportement de refus d'un host distant est garanti par `load` ;
        // ici on vérifie simplement que les défauts sont locaux.
        let cfg = Config::load().expect("config de base");
        assert_eq!(cfg.host, "127.0.0.1");
        assert!(cfg.claude_home.as_os_str().to_str().is_some());
    }
}
