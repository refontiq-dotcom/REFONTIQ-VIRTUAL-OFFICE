use chrono::Utc;
use serde::Serialize;
use tokio::sync::broadcast;

/// REFONTIQ Virtual Office — bus d'événements.
///
/// Un `broadcast` Tokio : l'état est partagé entre l'API (publication) et
/// le routeur WebSocket (abonnement). Chaque événement est compact ;
/// les détails complets restent en base SQLite.

/// Événement émis vers l'interface 3D.
#[derive(Clone, Debug, Serialize)]
#[serde(tag = "type", rename_all = "camelCase")]
pub enum OfficeEvent {
    /// Changement d'état d'un agent (personnage 3D).
    AgentState {
        agent_id: String,
        state: String,
        detail: Option<String>,
    },
    /// Cycle de vie d'une mission lancée par l'application.
    Mission {
        mission_id: String,
        agent_id: Option<String>,
        project: String,
        status: String,
        message: Option<String>,
    },
    /// Observation d'une session Claude Code réelle (VS Code ou CLI).
    Session {
        session_id: String,
        name: Option<String>,
        cwd: Option<String>,
        status: String,
    },
    /// Outil identifié lors de l'exécution d'une mission.
    ToolUsed {
        mission_id: String,
        agent_id: Option<String>,
        tool: String,
    },
}

impl OfficeEvent {
    /// Horodatage ISO-8601 (UTC) courant.
    pub fn timestamp() -> String {
        Utc::now().format("%Y-%m-%dT%H:%M:%SZ").to_string()
    }
}

/// Bus de diffusion des événements.
#[derive(Clone)]
pub struct Bus {
    tx: broadcast::Sender<OfficeEvent>,
}

impl Bus {
    pub fn new() -> Self {
        let (tx, _) = broadcast::channel(1024);
        Self { tx }
    }

    pub fn subscribe(&self) -> broadcast::Receiver<OfficeEvent> {
        self.tx.subscribe()
    }

    /// Publie un événement ; les abonnés lents sont simplement écartés.
    pub fn publish(&self, e: OfficeEvent) {
        let _ = self.tx.send(e);
    }
}

impl Default for Bus {
    fn default() -> Self {
        Self::new()
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn bus_diffuse() {
        let bus = Bus::new();
        let mut rx = bus.subscribe();
        bus.publish(OfficeEvent::AgentState {
            agent_id: "a1".into(),
            state: "en_activite".into(),
            detail: None,
        });
        let e = rx.try_recv().unwrap();
        assert!(matches!(e, OfficeEvent::AgentState { .. }));
    }

    #[test]
    fn timestamp_iso8601() {
        let ts = OfficeEvent::timestamp();
        assert_eq!(ts.len(), 20);
        assert!(ts.ends_with('Z'));
        assert!(ts.contains('T'));
    }
}
