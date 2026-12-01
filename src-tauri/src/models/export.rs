use serde::Serialize;

#[derive(Debug, Serialize)]
pub struct ExportResult {
    pub path: String,
    pub rows: usize,
    pub bytes: usize,
}
