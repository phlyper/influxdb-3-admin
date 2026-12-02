use serde_json::Value;

/// Hard upper bound for a single table export.
pub const MAX_EXPORT_ROWS: usize = 100_000;

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum ExportFormat {
    Csv,
    Tsv,
    Json,
    Jsonl,
}

impl ExportFormat {
    pub fn parse(value: &str) -> Result<Self, String> {
        match value.trim().to_ascii_lowercase().as_str() {
            "csv" => Ok(Self::Csv),
            "tsv" => Ok(Self::Tsv),
            "json" => Ok(Self::Json),
            "jsonl" => Ok(Self::Jsonl),
            other => Err(format!("Unsupported export format '{other}'")),
        }
    }
}

/// Column separator chosen for CSV exports.
pub fn parse_delimiter(value: &str) -> Result<char, String> {
    match value {
        "," => Ok(','),
        ";" => Ok(';'),
        other => Err(format!("Unsupported CSV delimiter '{other}'")),
    }
}

pub struct ExportOptions {
    pub schema: String,
    pub table: String,
    pub columns: Vec<String>,
    pub predicate: Option<String>,
    pub limit: usize,
    pub include_header: bool,
}

/// Builds a read-only SELECT for the export. Identifiers are always quoted;
/// the optional predicate is validated to keep it a single SQL condition.
pub fn build_select_sql(options: &ExportOptions) -> Result<String, String> {
    let table = options.table.trim();

    if table.is_empty() {
        return Err("Table name is required".into());
    }

    if options.limit == 0 || options.limit > MAX_EXPORT_ROWS {
        return Err(format!(
            "Row limit must be between 1 and {MAX_EXPORT_ROWS}"
        ));
    }

    let projection = if options.columns.is_empty() {
        "*".to_string()
    } else {
        options
            .columns
            .iter()
            .map(|column| quote_identifier(column.trim()))
            .collect::<Vec<_>>()
            .join(", ")
    };

    let schema = options.schema.trim();
    let qualified_table = if schema.is_empty() {
        quote_identifier(table)
    } else {
        format!("{}.{}", quote_identifier(schema), quote_identifier(table))
    };

    let mut sql = format!("SELECT {projection} FROM {qualified_table}");

    if let Some(predicate) = validate_predicate(options.predicate.as_deref())? {
        sql.push_str(" WHERE ");
        sql.push_str(predicate);
    }

    sql.push_str(&format!(" LIMIT {}", options.limit));

    Ok(sql)
}

/// Rejects stacked statements and SQL comments in the optional user filter.
fn validate_predicate(predicate: Option<&str>) -> Result<Option<&str>, String> {
    let Some(predicate) = predicate else {
        return Ok(None);
    };

    let trimmed = predicate.trim();

    if trimmed.is_empty() {
        return Ok(None);
    }

    if trimmed.contains(';') || trimmed.contains("--") || trimmed.contains("/*") {
        return Err(
            "Filter must be a single SQL condition (no ';', '--' or '/*')".into(),
        );
    }

    Ok(Some(trimmed))
}

fn quote_identifier(value: &str) -> String {
    format!("\"{}\"", value.replace('"', "\"\""))
}

fn cell_text(value: &Value) -> String {
    match value {
        Value::Null => String::new(),
        Value::String(text) => text.clone(),
        Value::Bool(flag) => flag.to_string(),
        Value::Number(number) => number.to_string(),
        other => other.to_string(),
    }
}

fn delimiter_field(value: &str, delimiter: char) -> String {
    if value.contains(delimiter)
        || value.contains('"')
        || value.contains('\n')
        || value.contains('\r')
    {
        format!("\"{}\"", value.replace('"', "\"\""))
    } else {
        value.to_string()
    }
}

/// Output columns are the requested ones, or the union of row keys when no
/// explicit selection was provided.
fn output_columns(rows: &[Value], requested: &[String]) -> Vec<String> {
    if !requested.is_empty() {
        return requested.to_vec();
    }

    let mut columns = Vec::new();

    for row in rows {
        if let Some(object) = row.as_object() {
            for key in object.keys() {
                if !columns.iter().any(|column| column == key) {
                    columns.push(key.clone());
                }
            }
        }
    }

    columns
}

pub fn serialize_rows(
    rows: &[Value],
    requested_columns: &[String],
    format: ExportFormat,
    include_header: bool,
    csv_delimiter: char,
) -> String {
    match format {
        ExportFormat::Json => serde_json::to_string_pretty(rows).unwrap_or_else(|_| "[]".into()),
        ExportFormat::Jsonl => rows
            .iter()
            .map(|row| serde_json::to_string(row).unwrap_or_else(|_| "{}".into()))
            .collect::<Vec<_>>()
            .join("\n"),
        ExportFormat::Csv | ExportFormat::Tsv => {
            let delimiter = if format == ExportFormat::Csv {
                csv_delimiter
            } else {
                '\t'
            };
            let columns = output_columns(rows, requested_columns);
            let mut lines = Vec::new();

            if include_header {
                lines.push(
                    columns
                        .iter()
                        .map(|column| delimiter_field(column, delimiter))
                        .collect::<Vec<_>>()
                        .join(&delimiter.to_string()),
                );
            }

            for row in rows {
                lines.push(
                    columns
                        .iter()
                        .map(|column| {
                            let value = row
                                .as_object()
                                .and_then(|object| object.get(column))
                                .map(cell_text)
                                .unwrap_or_default();
                            delimiter_field(&value, delimiter)
                        })
                        .collect::<Vec<_>>()
                        .join(&delimiter.to_string()),
                );
            }

            lines.join("\n")
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn options() -> ExportOptions {
        ExportOptions {
            schema: "iox".into(),
            table: "mesures".into(),
            columns: vec!["time".into(), "value".into()],
            predicate: Some("value > 10".into()),
            limit: 100,
            include_header: true,
        }
    }

    #[test]
    fn builds_quoted_select() {
        let sql = build_select_sql(&options()).unwrap();
        assert_eq!(
            sql,
            "SELECT \"time\", \"value\" FROM \"iox\".\"mesures\" WHERE value > 10 LIMIT 100"
        );
    }

    #[test]
    fn rejects_stacked_statements() {
        let mut opts = options();
        opts.predicate = Some("value > 10; DROP TABLE x".into());
        assert!(build_select_sql(&opts).is_err());
    }

    #[test]
    fn serializes_csv_with_escaping() {
        let rows = vec![serde_json::json!({
            "time": "2026-01-01T00:00:00Z",
            "value": 12,
            "label": "a,b"
        })];

        let csv = serialize_rows(
            &rows,
            &["label".into(), "value".into()],
            ExportFormat::Csv,
            true,
            ',',
        );

        assert_eq!(csv, "label,value\n\"a,b\",12");
    }

    #[test]
    fn serializes_csv_with_semicolon_delimiter() {
        let rows = vec![serde_json::json!({
            "label": "a;b",
            "value": 12
        })];

        let csv = serialize_rows(
            &rows,
            &["label".into(), "value".into()],
            ExportFormat::Csv,
            true,
            ';',
        );

        assert_eq!(csv, "label;value\n\"a;b\";12");
        assert_eq!(parse_delimiter(";"), Ok(';'));
        assert!(parse_delimiter("|").is_err());
    }
}
