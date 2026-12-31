//! Découverte (lecture seule) des agents, skills et serveurs MCP configurés.
//!
//! Aucune modification de configuration. Les secrets ne sont jamais lus :
//! seuls les noms et l'origine sont inventoriés.

use std::path::Path;

use crate::config::Config;

/// Élément découvert, avec indication de provenance et de fiabilité.
#[derive(Debug, Clone, serde::Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DiscoveryItem {
    pub kind: String,
    pub name: String,
    pub source: String,
    pub reliable: bool,
    pub note: Option<String>,
}

/// Rapport de découverte complet.
#[derive(Debug, Clone, serde::Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DiscoveryReport {
    pub agents: Vec<DiscoveryItem>,
    pub skills: Vec<DiscoveryItem>,
    pub mcp_servers: Vec<DiscoveryItem>,
    pub mcp_files: Vec<DiscoveryItem>,
    pub scanned_at: String,
}

/// Agents locaux globaux (`~/.claude/agents/*.md`) et agents définis
/// dans les plugins installés (`plugins/cache/<ns>/<plugin>/…/agents`).
fn discover_agents(cfg: &Config) -> Vec<DiscoveryItem> {
    let mut out = Vec::new();
    let global = cfg.claude_home.join("agents");
    if global.is_dir() {
        for entry in std::fs::read_dir(&global).into_iter().flatten().flatten() {
            let p = entry.path();
            if p.extension().and_then(|e| e.to_str()) == Some("md") {
                let name = p
                    .file_stem()
                    .and_then(|s| s.to_str())
                    .unwrap_or("agent")
                    .to_string();
                out.push(DiscoveryItem {
                    kind: "agent".into(),
                    name,
                    source: "global (~/.claude/agents)".into(),
                    reliable: true,
                    note: None,
                });
            }
        }
    }
    // Agents embarqués dans les plugins (comptage par plugin).
    let cache = cfg.claude_home.join("plugins").join("cache");
    if cache.is_dir() {
        if let Ok(ns_list) = std::fs::read_dir(&cache) {
            for ns in ns_list.flatten() {
                let ns_name = ns.file_name().to_string_lossy().to_string();
                let count = count_agent_files(&ns.path());
                if count > 0 {
                    out.push(DiscoveryItem {
                        kind: "plugin-agents".into(),
                        name: format!("{ns_name} ({count} agents)"),
                        source: "plugin installé".into(),
                        reliable: true,
                        note: Some("agents fournis par un plugin — ne pas les dupliquer".into()),
                    });
                }
            }
        }
    }
    out
}

fn count_agent_files(dir: &Path) -> usize {
    let agents_dir = dir.join("agents");
    if !agents_dir.is_dir() {
        // Parcourir récursivement à 2 niveaux (cache/<ns>/<plugin>/<version>).
        return std::fs::read_dir(dir)
            .into_iter()
            .flatten()
            .filter_map(|e| e.ok())
            .map(|e| e.path())
            .map(|p| count_agent_files(&p))
            .sum();
    }
    std::fs::read_dir(&agents_dir)
        .map(|entries| {
            entries
                .flatten()
                .filter(|e| {
                    e.path()
                        .extension()
                        .and_then(|x| x.to_str())
                        .map(|s| s == "md")
                        .unwrap_or(false)
                })
                .count()
        })
        .unwrap_or(0)
}

/// Skills globaux et projet (noms de dossier + frontmatter `description`).
fn discover_skills(cfg: &Config, projects_root: &str) -> Vec<DiscoveryItem> {
    let mut out = Vec::new();
    let global = cfg.claude_home.join("skills");
    if global.is_dir() {
        for entry in std::fs::read_dir(&global).into_iter().flatten().flatten() {
            if entry.path().is_dir() {
                out.push(DiscoveryItem {
                    kind: "skill".into(),
                    name: entry.file_name().to_string_lossy().to_string(),
                    source: "global (~/.claude/skills)".into(),
                    reliable: true,
                    note: None,
                });
            }
        }
    }
    let local = Path::new(projects_root).join(".claude").join("skills");
    if local.is_dir() {
        for entry in std::fs::read_dir(&local).into_iter().flatten().flatten() {
            out.push(DiscoveryItem {
                kind: "skill".into(),
                name: entry.file_name().to_string_lossy().to_string(),
                source: "local (projet .claude/skills)".into(),
                reliable: true,
                note: None,
            });
        }
    }
    out
}

/// Serveurs MCP déclarés dans les fichiers `.mcp.json` (noms uniquement,
/// aucune valeur de `env` n'est lue).
fn discover_mcp(cfg: &Config, projects_root: &str) -> (Vec<DiscoveryItem>, Vec<DiscoveryItem>) {
    let mut servers = Vec::new();
    let mut files = Vec::new();
    let scan = |file: &Path, label: &mut Vec<DiscoveryItem>| {
        if !file.exists() {
            return;
        }
        if let Ok(raw) = std::fs::read_to_string(file) {
            if let Ok(v) = serde_json::from_str::<serde_json::Value>(&raw) {
                if let Some(srv) = v.get("mcpServers").and_then(|s| s.as_object()) {
                    for (name, _def) in srv {
                        label.push(DiscoveryItem {
                            kind: "mcp-server".into(),
                            name: name.clone(),
                            source: file.display().to_string(),
                            reliable: true,
                            note: None,
                        });
                    }
                }
            }
        }
    };
    let global = cfg.claude_home.with_extension("mcp.json"); // ~/.claude.json n'existe pas ici ; le fichier global est ~/.mcp.json
    let user_mcp = user_mcp_path(cfg);
    scan(&user_mcp, &mut servers);
    files.push(DiscoveryItem {
        kind: "mcp-file".into(),
        name: user_mcp.display().to_string(),
        source: "global".into(),
        reliable: user_mcp.exists(),
        note: None,
    });
    let proj = Path::new(projects_root).join(".mcp.json");
    scan(&proj, &mut servers);
    files.push(DiscoveryItem {
        kind: "mcp-file".into(),
        name: proj.display().to_string(),
        source: "projet".into(),
        reliable: proj.exists(),
        note: None,
    });
    let _ = &global;
    (servers, files)
}

fn user_mcp_path(cfg: &Config) -> std::path::PathBuf {
    let user = std::env::var_os("USERPROFILE")
        .or_else(|| std::env::var_os("HOME"))
        .map(std::path::PathBuf::from)
        .unwrap_or_else(|| std::path::PathBuf::from("C:\\Users\\dukou"));
    let _ = cfg;
    user.join(".mcp.json")
}

/// Construit le rapport complet.
pub fn run(cfg: &Config, projects_root: &str) -> DiscoveryReport {
    let (servers, files) = discover_mcp(cfg, projects_root);
    DiscoveryReport {
        agents: discover_agents(cfg),
        skills: discover_skills(cfg, projects_root),
        mcp_servers: servers,
        mcp_files: files,
        scanned_at: crate::events::OfficeEvent::timestamp(),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn rapport_se_construit() {
        let cfg = Config::load().unwrap();
        let rep = run(&cfg, "G:\\Projets");
        // Ne casse pas si les dossiers sont vides ; la structure est valide.
        assert!(rep.scanned_at.ends_with('Z'));
    }
}
