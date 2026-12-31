//! Point d'entrée du backend REFONTIQ Virtual Office.
//!
//! Démarre le serveur Axum (REST + WebSocket) sur 127.0.0.1:<port>.
//! `cargo run` suffit ; la base SQLite est créée dans `data\office.db`.

use anyhow::Result;
use refontiq_virtual_office::{App, config::Config};

#[tokio::main]
async fn main() -> Result<()> {
    tracing_subscriber::fmt()
        .with_max_level(tracing::Level::INFO)
        .with_env_filter(
            tracing_subscriber::EnvFilter::try_from_default_env()
                .unwrap_or_else(|_| "info".into()),
        )
        .init();

    let cfg = Config::load()?;
    let app = App::new(cfg.clone())?;
    let router = app.router();

    let addr = format!("{}:{}", cfg.host, cfg.port);
    let listener = tokio::net::TcpListener::bind(&addr).await?;
    tracing::info!(
        "REFONTIQ Virtual Office : serveur sur http://{addr} (Claude : {})",
        cfg.claude_bin.display()
    );
    axum::serve(listener, router).await?;
    Ok(())
}
