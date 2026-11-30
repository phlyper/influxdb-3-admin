use serde::{Deserialize, Serialize};

/// JSON body returned by `GET /ping` on InfluxDB 3 Core.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ServerInfo {
    #[serde(default)]
    pub product_name: String,
    #[serde(default)]
    pub version: String,
    #[serde(default)]
    pub revision: String,
    #[serde(default)]
    pub process_id: String,
}
