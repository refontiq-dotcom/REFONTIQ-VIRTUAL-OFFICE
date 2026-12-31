use std::collections::HashMap;
use std::sync::Arc;

use axum::extract::Request;
use axum::http::{header, StatusCode};
use axum::middleware::{self, Next};
use axum::response::Response;

use axum::{
    routing::{get, post},
    Extension,
    Router,
};

/// REFONTIQ Virtual Office — backend.
///
/// Observation réelle et pilotage des sessions Claude Code :
/// - lecture des journaux JSONL de session (`~/.claude/projects/…`),
/// - lancement de missions via `claude -p --output-format stream-json`,
/// - registre SQLite (agents, missions, autorisations),
/// - API REST + WebSocket, découverte des agents / skills / MCP.

pub mod api;
pub mod claude;
pub mod config;
pub mod db;
pub mod discovery;
pub mod events;

/// État partagé du backend, injecté dans les routeurs via `Extension`.
pub struct App {
    pub db: db::Db,
    pub cfg: config::Config,
    pub claude: claude::ClaudeBridge,
    pub events: events::Bus,
}

impl App {
    pub fn new(cfg: config::Config) -> anyhow::Result<Self> {
        let db = db::Db::open(&cfg.data_dir)?;
        let events = events::Bus::new();
        let claude = claude::ClaudeBridge::new(cfg.clone(), db.clone(), events.clone());
        // Populate discovered agents
        claude.populate_discovered_agents()?;
        Ok(Self {
            db,
            cfg,
            claude,
            events,
        })
    }

    /// Renvoie un clone du bus d'événements partagé.
    pub fn events_bus(&self) -> events::Bus {
        self.events.clone()
    }

    /// Construit le routeur REST + WebSocket complet.
    pub fn router(self) -> Router {
        use std::time::Duration;
        use axum::http::header::HeaderValue;
        use tower_http::cors::{Any, CorsLayer};

        let app = Arc::new(self);
        watch_sessions(app.claude.clone(), app.events.clone());
        let port = app.cfg.port;
        let cors = CorsLayer::new()
            .allow_origin([
                HeaderValue::from_static("http://localhost:5173"),
                HeaderValue::from_static("http://localhost:5174"),
                HeaderValue::from_static("http://127.0.0.1:5173"),
                HeaderValue::from_static("http://127.0.0.1:5174"),
            ])
            .allow_methods([
                axum::http::Method::GET,
                axum::http::Method::POST,
                axum::http::Method::OPTIONS,
            ])
            .allow_headers(Any)
            .max_age(Duration::from_secs(3600));

        Router::new()
            .route("/api/health", get(api::health))
            .route("/api/state", get(api::state))
            .route("/api/agents", get(api::agents))
            .route("/api/agents/{id}", get(api::agent_by_id))
            .route("/api/sessions", get(api::sessions))
            .route(
                "/api/missions",
                get(api::missions).post(api::create_mission),
            )
            .route(
                "/api/missions/{id}/stop",
                post(api::stop_mission),
            )
            .route("/api/departments", get(api::departments))
            .route("/api/discovery", get(api::discovery))
            .route("/api/events", get(api::events))
            .route("/api/ws", get(api::ws_handler))
            .layer(Extension(app))
            .layer(cors)
            .layer(middleware::from_fn(move |req: Request, next: Next| local_only(port, req, next)))
    }
}

const ORIGINS: [&str; 4] = [
    "http://localhost:5173",
    "http://localhost:5174",
    "http://127.0.0.1:5173",
    "http://127.0.0.1:5174",
];

/// Refuse les `Host` non locaux (DNS rebinding) et les `Origin` étrangères
/// (WebSocket et requêtes inter-sites).
fn allowed(port: u16, host: Option<&str>, origin: Option<&str>) -> bool {
    let host_ok = host.is_some_and(|h| {
        h == format!("127.0.0.1:{port}") || h == format!("localhost:{port}")
    });
    host_ok && origin.is_none_or(|o| ORIGINS.contains(&o))
}

async fn local_only(port: u16, req: Request, next: Next) -> Result<Response, StatusCode> {
    let ok = {
        let get = |name| req.headers().get(name).map(|v| v.to_str().unwrap_or("invalide"));
        allowed(port, get(header::HOST), get(header::ORIGIN))
    };
    if !ok {
        return Err(StatusCode::FORBIDDEN);
    }
    Ok(next.run(req).await)
}

/// Publie un événement `session` à chaque apparition, changement ou disparition.
fn watch_sessions(claude: claude::ClaudeBridge, events: events::Bus) {
    tokio::spawn(async move {
        let mut known: HashMap<String, (String, Option<String>)> = HashMap::new();
        loop {
            let bridge = claude.clone();
            let scan = tokio::task::spawn_blocking(move || bridge.observed_sessions()).await;
            if let Ok(Ok(sessions)) = scan {
                let mut current = HashMap::new();
                for s in sessions {
                    let sig = (s.status.clone(), s.last_tool.clone());
                    if known.get(&s.session_id) != Some(&sig) {
                        events.publish(events::OfficeEvent::Session {
                            session_id: s.session_id.clone(),
                            name: s.name,
                            cwd: Some(s.cwd),
                            status: s.status,
                        });
                    }
                    current.insert(s.session_id, sig);
                }
                for id in known.keys().filter(|id| !current.contains_key(*id)) {
                    events.publish(events::OfficeEvent::Session {
                        session_id: id.clone(),
                        name: None,
                        cwd: None,
                        status: "disconnected".into(),
                    });
                }
                known = current;
            }
            tokio::time::sleep(std::time::Duration::from_secs(2)).await;
        }
    });
}

#[cfg(test)]
mod tests {
    use super::allowed;

    #[test]
    fn filtre_local() {
        assert!(allowed(8787, Some("127.0.0.1:8787"), None));
        assert!(!allowed(8787, Some("evil.example"), None));
        assert!(!allowed(8787, Some("localhost:8787"), Some("https://evil.example")));
    }
}
