//! API REST + WebSocket de l'entreprise virtuelle.
//!
//! Toutes les routes reçoivent l'`Arc<App>` par `Extension`. Le WebSocket
//! `/api/ws` diffuse les `OfficeEvent` du bus (état d'agents, missions,
//! sessions, outils).

use std::sync::Arc;

use axum::extract::{
    ws::{Message, WebSocket, WebSocketUpgrade},
    Extension, Path, Query,
};
use axum::http::StatusCode;
use axum::response::Response;
use axum::Json;
use serde::{Deserialize, Serialize};

use crate::claude::ObservedSession;
use crate::db::{AgentRow, MissionRow};
use crate::events::Bus;
use crate::App;

/// Liste des départements canoniques de l'entreprise (présentation 3D).
pub const DEPARTMENTS: [&str; 8] = [
    "Direction générale et coordination",
    "Architecture et conception",
    "Développement logiciel",
    "Qualité et tests",
    "Sécurité et audit",
    "Recherche et documentation",
    "Design et expérience utilisateur",
    "Infrastructure et déploiement",
];

pub async fn health() -> &'static str {
    "ok"
}

/// État global compact pour l'interface (comptages + sessions actives).
#[derive(Serialize)]
pub struct StateSummary {
    pub active_sessions: usize,
    pub missions: usize,
    pub agents: usize,
    pub departments: Vec<&'static str>,
    pub projects: Vec<String>,
    pub claude_bin: String,
    pub claude_home: String,
}

pub async fn state(app: Extension<Arc<App>>) -> Json<StateSummary> {
    let app = app.0;
    let sessions = app.claude.observed_sessions().unwrap_or_default();
    let active = sessions.iter().filter(|s| s.status != "terminee").count();
    let missions = app.claude.mission_snapshot().len();
    let agents = app.db.list_agents().map(|a| a.len()).unwrap_or(0);
    Json(StateSummary {
        active_sessions: active,
        missions,
        agents,
        departments: DEPARTMENTS.to_vec(),
        projects: app.cfg.projects.iter().map(|p| p.name.clone()).collect(),
        claude_bin: app.cfg.claude_bin.display().to_string(),
        claude_home: app.cfg.claude_home.display().to_string(),
    })
}

pub async fn agents(app: Extension<Arc<App>>) -> Json<Vec<AgentRow>> {
    Json(app.db.list_agents().unwrap_or_default())
}

pub async fn agent_by_id(
    Path(id): Path<String>,
    app: Extension<Arc<App>>,
) -> Result<Json<AgentRow>, StatusCode> {
    let found = app
        .db
        .list_agents()
        .ok()
        .and_then(|rows| rows.into_iter().find(|a| a.key == id));
    found.map(Json).ok_or(StatusCode::NOT_FOUND)
}

/// Sessions Claude Code réellement observées (registre live + journaux).
pub async fn sessions(app: Extension<Arc<App>>) -> Json<Vec<ObservedSession>> {
    Json(app.claude.observed_sessions().unwrap_or_default())
}

/// Corps de création de mission.
#[derive(Deserialize)]
pub struct CreateMissionBody {
    pub project: String,
    pub project_path: Option<String>,
    pub department: String,
    pub instruction: String,
    /// Mode de permission demandé : manual, acceptEdits, plan, auto…
    /// Jamais interprété comme une autorisation d'origine : seule
    /// l'interface (utilisateur) peut le choisir.
    pub permission_mode: Option<String>,
    pub agent_id: Option<String>,
}

#[derive(Serialize)]
pub struct CreateMissionAck {
    pub id: String,
    pub status: String,
    pub note: String,
}

pub async fn create_mission(
    app: Extension<Arc<App>>,
    Json(body): Json<CreateMissionBody>,
) -> Result<(StatusCode, Json<CreateMissionAck>), (StatusCode, String)> {
    let app = app.0;
    let perm = body.permission_mode.unwrap_or_else(|| "manual".to_string());
    // Guard-rail : le backend ne force jamais `bypassPermissions`.
    let perm = if perm == "bypassPermissions" {
        "manual".to_string()
    } else {
        perm
    };
    let path = match body.project_path {
        Some(p) if !p.is_empty() => p,
        _ => app
            .cfg
            .projects
            .iter()
            .find(|p| p.name == body.project)
            .map(|p| p.path.clone())
            .ok_or_else(|| {
                (
                    StatusCode::BAD_REQUEST,
                    format!("chemin du projet « {} » inconnu", body.project),
                )
            })?,
    };
    let id = uuid::Uuid::new_v4().to_string();
    match app
        .claude
        .launch_mission(
            &id,
            &body.project,
            &path,
            &body.department,
            &body.instruction,
            &perm,
        )
        .await
    {
        Ok(ms) => Ok((
            StatusCode::CREATED,
            Json(CreateMissionAck {
                id: ms.id,
                status: ms.status,
                note: "mission lancée dans un processus isolé ; suivez /api/events".into(),
            }),
        )),
        Err(e) => Err((
            StatusCode::BAD_REQUEST,
            format!("lancement refusé : {e}"),
        )),
    }
}

pub async fn missions(app: Extension<Arc<App>>) -> Json<serde_json::Value> {
    let app = app.0;
    let live: Vec<serde_json::Value> = app
        .claude
        .mission_snapshot()
        .into_iter()
        .map(|m| serde_json::to_value(m).unwrap_or(serde_json::Value::Null))
        .collect();
    let stored: Vec<MissionRow> = app.db.list_missions().unwrap_or_default();
    let rows: Vec<serde_json::Value> = stored
        .into_iter()
        .map(|m| serde_json::to_value(m).unwrap_or(serde_json::Value::Null))
        .collect();
    Json(serde_json::json!({ "live": live, "historique": rows }))
}

pub async fn stop_mission(
    Path(id): Path<String>,
    app: Extension<Arc<App>>,
) -> Result<(StatusCode, Json<serde_json::Value>), (StatusCode, String)> {
    let stopped = app.claude.stop_mission(&id).unwrap_or(false);
    if stopped {
        Ok((
            StatusCode::OK,
            Json(serde_json::json!({ "id": id, "arrête": "signalé" })),
        ))
    } else {
        Err((
            StatusCode::NOT_FOUND,
            format!("mission « {id} » introuvable ou déjà clôturée"),
        ))
    }
}

pub async fn departments() -> Json<Vec<&'static str>> {
    Json(DEPARTMENTS.to_vec())
}

pub async fn discovery(app: Extension<Arc<App>>) -> Json<crate::discovery::DiscoveryReport> {
    let app = app.0;
    let root = projects_root(&app);
    Json(crate::discovery::run(&app.cfg, &root))
}

/// Chemin racine des projets (déduit de `claude_home` ? non : de la config).
fn projects_root(_app: &Arc<App>) -> String {
    std::env::var("PROJETS_ROOT").unwrap_or_else(|_| "G:\\Projets".to_string())
}

#[derive(Deserialize)]
pub struct EventsQuery {
    /// Nombre maximal d'événements récents retournés.
    pub limit: Option<usize>,
}

pub async fn events(app: Extension<Arc<App>>, Query(q): Query<EventsQuery>) -> Json<serde_json::Value> {
    let app = app.0;
    let limit = q.limit.unwrap_or(50).min(200);
    let rows = app.db.list_missions().unwrap_or_default();
    let recent: Vec<serde_json::Value> = rows
        .into_iter()
        .take(limit)
        .map(|m| {
            serde_json::json!({
                "type": "mission",
                "id": m.id,
                "status": m.status,
                "project": m.project,
                "createdAt": m.created_at,
                "endedAt": m.ended_at,
            })
        })
        .collect();
    Json(serde_json::json!({ "events": recent, "note": "événements complets via /api/ws" }))
}

/// WebSocket : diffuse les `OfficeEvent` tant que la connexion est ouverte.
pub async fn ws_handler(
    mut ws: WebSocketUpgrade,
    app: Extension<Arc<App>>,
) -> Result<Response, StatusCode> {
    let bus = app.0.events_bus();
    Ok(ws.on_upgrade(move |socket| ws_loop(socket, bus)))
}

fn ws_loop(mut socket: WebSocket, bus: Bus) -> impl std::future::Future<Output = ()> {
    async move {
        let mut rx = bus.subscribe();
        // Message d'accueil.
        let hello = serde_json::json!({
            "type": "welcome",
            "message": "REFONTIQ Virtual Office — canal événements connecté"
        })
        .to_string();
        let _ = socket.send(Message::Text(hello.into())).await;
        loop {
            // `recv` attend le prochain événement ; erreur seulement si tous
            // les émetteurs du bus ont été déposés.
            match rx.recv().await {
                Ok(ev) => {
                    if let Ok(payload) = serde_json::to_string(&ev) {
                        let mut payload = payload;
                        payload.push('\n');
                        if socket.send(Message::Text(payload.into())).await.is_err() {
                            break;
                        }
                    }
                }
                Err(_) => break,
            }
        }
    }
}

