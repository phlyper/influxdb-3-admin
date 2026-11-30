use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct TableInfo {
    pub name: String,
    pub schema: String,
    pub table_type: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ColumnInfo {
    pub name: String,
    pub data_type: String,
    pub is_nullable: bool,
    pub ordinal_position: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct TableFieldInput {
    pub name: String,
    #[serde(rename = "type")]
    pub field_type: String,
}

/// Input for `POST /api/v3/configure/table`.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct CreateTableInput {
    pub database: String,
    pub table: String,
    #[serde(default)]
    pub tags: Vec<String>,
    #[serde(default)]
    pub fields: Vec<TableFieldInput>,
    #[serde(default)]
    pub retention_period: Option<String>,
}

/// Input for `PATCH /api/v3/configure/table` (additive schema updates only).
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct UpdateTableInput {
    pub database: String,
    pub table: String,
    #[serde(default)]
    pub tags: Vec<String>,
    #[serde(default)]
    pub fields: Vec<TableFieldInput>,
}
