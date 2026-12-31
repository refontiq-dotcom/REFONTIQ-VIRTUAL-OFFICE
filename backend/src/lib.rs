use std::sync::Arc;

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
    }
}

#[cfg(test)]
mod tests {
    #[test]
    fn smoke() {
        assert!(true);
    }
}
