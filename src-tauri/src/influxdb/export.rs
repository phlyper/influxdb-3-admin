use chrono::Utc;
use serde_json::Value;

/// Hard upper bound for a single table export.
pub const MAX_EXPORT_ROWS: usize = 100_000;

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum ExportFormat {
    Csv,
    Tsv,
    Json,
    Jsonl,
    Sql,
}

impl ExportFormat {
    pub fn parse(value: &str) -> Result<Self, String> {
        match value.trim().to_ascii_lowercase().as_str() {
            "csv" => Ok(Self::Csv),
            "tsv" => Ok(Self::Tsv),
            "json" => Ok(Self::Json),
            "jsonl" => Ok(Self::Jsonl),
            "sql" => Ok(Self::Sql),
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

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum SqlStatement {
    Insert,
    Update,
    Replace,
}

impl SqlStatement {
    pub fn parse(value: &str) -> Result<Self, String> {
        match value.trim().to_ascii_lowercase().as_str() {
            "insert" => Ok(Self::Insert),
            "update" => Ok(Self::Update),
            "replace" => Ok(Self::Replace),
            other => Err(format!("Unsupported SQL statement type '{other}'")),
        }
    }
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum SqlDialect {
    Postgres,
    MySql,
    Sqlite,
}

impl SqlDialect {
    pub fn parse(value: &str) -> Result<Self, String> {
        match value.trim().to_ascii_lowercase().as_str() {
            "postgres" | "postgresql" => Ok(Self::Postgres),
            "mysql" => Ok(Self::MySql),
            "sqlite" => Ok(Self::Sqlite),
            other => Err(format!("Unsupported SQL dialect '{other}'")),
        }
    }
}

#[derive(Clone, Debug)]
pub struct SqlExportConfig {
    pub statement: SqlStatement,
    pub dialect: SqlDialect,
    pub schema: String,
    pub table: String,
    /// Declared InfluxDB type for each requested column, in the same order.
    pub column_types: Vec<String>,
    /// Column used in the WHERE clause of UPDATE statements.
    pub key_column: Option<String>,
    /// Metadata written as comments at the top of the SQL file.
    pub server_url: String,
    pub product_name: String,
    pub version: String,
    pub revision: String,
    pub database: String,
    pub filter: Option<String>,
    pub limit: Option<usize>,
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

/// Identifiers use the quoting rules of the target SQL engine.
fn quote_dialect_identifier(value: &str, dialect: SqlDialect) -> String {
    if dialect == SqlDialect::MySql {
        format!("`{}`", value.replace('`', "``"))
    } else {
        quote_identifier(value)
    }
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

fn sql_type_for(
    name: &str,
    declared: Option<&str>,
    rows: &[Value],
    dialect: SqlDialect,
) -> String {
    let declared = declared.unwrap_or("").trim().to_ascii_lowercase();

    match declared.as_str() {
        "utf8" | "string" | "varchar" | "text" => "VARCHAR(255)".into(),
        "int64" | "integer" | "bigint" => "BIGINT".into(),
        "uint64" => "DECIMAL(20, 0)".into(),
        "float64" | "double" | "float" => "DOUBLE PRECISION".into(),
        "bool" | "boolean" => "BOOLEAN".into(),
        "timestamp" | "time" => timestamp_type(dialect).into(),
        _ => {
            let sample = rows
                .iter()
                .find_map(|row| row.get(name).filter(|value| !value.is_null()));

            match sample {
                Some(Value::Bool(_)) => "BOOLEAN".into(),
                Some(Value::Number(number)) if number.is_i64() || number.is_u64() => {
                    "BIGINT".into()
                }
                Some(Value::Number(_)) => "DOUBLE PRECISION".into(),
                Some(Value::String(_)) if name.eq_ignore_ascii_case("time") => {
                    timestamp_type(dialect).into()
                }
                _ => "VARCHAR(255)".into(),
            }
        }
    }
}

/// MySQL TIMESTAMP cannot parse InfluxDB's RFC3339 values, so keep them as
/// text for that dialect.
fn timestamp_type(dialect: SqlDialect) -> &'static str {
    if dialect == SqlDialect::MySql {
        "VARCHAR(255)"
    } else {
        "TIMESTAMP"
    }
}

fn sql_literal(value: &Value) -> String {
    match value {
        Value::Null => "NULL".into(),
        Value::Bool(flag) => {
            if *flag { "TRUE".into() } else { "FALSE".into() }
        }
        Value::Number(number) => number.to_string(),
        Value::String(text) => format!("'{}'", text.replace('\'', "''")),
        other => format!("'{}'", other.to_string().replace('\'', "''")),
    }
}

/// Removes credentials and query strings so the exported file never leaks
/// secrets embedded in a connection URL.
fn sanitize_server_url(raw: &str) -> String {
    match url::Url::parse(raw) {
        Ok(mut parsed) => {
            let _ = parsed.set_username("");
            let _ = parsed.set_password(Some(""));
            parsed.set_query(None);
            parsed.set_fragment(None);
            parsed.to_string()
        }
        Err(_) => "(invalid server URL)".into(),
    }
}

fn or_unknown(value: &str) -> &str {
    let value = value.trim();

    if value.is_empty() {
        "unknown"
    } else {
        value
    }
}

fn dialect_name(dialect: SqlDialect) -> &'static str {
    match dialect {
        SqlDialect::Postgres => "PostgreSQL",
        SqlDialect::MySql => "MySQL",
        SqlDialect::Sqlite => "SQLite",
    }
}

fn statement_name(config: &SqlExportConfig) -> &'static str {
    match config.statement {
        SqlStatement::Insert => "INSERT INTO",
        SqlStatement::Update => "UPDATE",
        SqlStatement::Replace => {
            if config.dialect == SqlDialect::Postgres {
                "INSERT ... ON CONFLICT DO UPDATE (REPLACE)"
            } else {
                "REPLACE INTO"
            }
        }
    }
}

fn build_sql_header(
    rows: &[Value],
    columns: &[String],
    config: &SqlExportConfig,
) -> Vec<String> {
    let mut lines = vec![
        "-- ------------------------------------------------------------".to_string(),
        "-- InfluxAdmin - SQL export".to_string(),
        format!("-- Generated by InfluxAdmin {}", env!("CARGO_PKG_VERSION")),
        format!("-- Exported at: {}", Utc::now().to_rfc3339()),
        format!("-- Source server: {}", sanitize_server_url(&config.server_url)),
        format!("-- Source database: {}", or_unknown(&config.database)),
        format!("-- InfluxDB product: {}", or_unknown(&config.product_name)),
        format!("-- InfluxDB version: {}", or_unknown(&config.version)),
        format!("-- InfluxDB revision: {}", or_unknown(&config.revision)),
        format!("-- Source object: {}", or_unknown(&config.table)),
        format!("-- Exported rows: {}", rows.len()),
        format!("-- Columns: {}", columns.join(", ")),
        format!("-- SQL dialect: {}", dialect_name(config.dialect)),
        format!("-- Statement: {}", statement_name(config)),
    ];

    if let Some(filter) = config.filter.as_deref().map(str::trim).filter(|v| !v.is_empty()) {
        lines.push(format!("-- Filter (WHERE): {filter}"));
    }

    if let Some(limit) = config.limit {
        lines.push(format!("-- Row limit: {limit}"));
    }

    if let Some(key) = config.key_column.as_deref().map(str::trim).filter(|v| !v.is_empty()) {
        lines.push(format!("-- Key column: {key}"));
    }

    lines.push("-- Review types and constraints before running on the target engine.".into());
    lines.push("-- ------------------------------------------------------------".into());
    lines
}

fn build_sql_script(
    rows: &[Value],
    requested_columns: &[String],
    config: &SqlExportConfig,
) -> Result<String, String> {
    let table = config.table.trim();

    if table.is_empty() {
        return Err("SQL table name is required".into());
    }

    let columns = if requested_columns.is_empty() {
        output_columns(rows, requested_columns)
    } else {
        requested_columns.to_vec()
    };

    if columns.is_empty() {
        return Err("No columns available for SQL export".into());
    }

    let quote = |value: &str| quote_dialect_identifier(value, config.dialect);
    let schema = config.schema.trim();
    let qualified_table = if schema.is_empty() {
        quote(table)
    } else {
        format!("{}.{}", quote(schema), quote(table))
    };

    let definitions = columns
        .iter()
        .enumerate()
        .map(|(index, column)| {
            format!(
                "  {} {}",
                quote(column),
                sql_type_for(
                    column,
                    config.column_types.get(index).map(String::as_str),
                    rows,
                    config.dialect
                )
            )
        })
        .collect::<Vec<_>>()
        .join(",\n");

    let mut parts = build_sql_header(rows, &columns, config);
    parts.push(format!("CREATE TABLE {qualified_table} (\n{definitions}\n);"));

    match config.statement {
        SqlStatement::Insert | SqlStatement::Replace => {
            let postgres_replace =
                config.statement == SqlStatement::Replace &&
                    config.dialect == SqlDialect::Postgres;
            let verb = if config.statement == SqlStatement::Insert || postgres_replace {
                "INSERT INTO"
            } else {
                "REPLACE INTO"
            };

            if rows.is_empty() {
                parts.push(format!("-- No rows to {verb}"));
            } else {
                let column_list = columns
                    .iter()
                    .map(|column| quote(column))
                    .collect::<Vec<_>>()
                    .join(", ");

                let values = rows
                    .iter()
                    .enumerate()
                    .map(|(index, row)| {
                        let literals = columns
                            .iter()
                            .map(|column| {
                                sql_literal(
                                    row.as_object()
                                        .and_then(|object| object.get(column))
                                        .unwrap_or(&Value::Null),
                                )
                            })
                            .collect::<Vec<_>>()
                            .join(", ");
                        let separator = if index + 1 == rows.len() { "" } else { "," };
                        format!("  ({literals}){separator}")
                    })
                    .collect::<Vec<_>>()
                    .join("\n");

                if postgres_replace {
                    let key = config.key_column.as_deref().unwrap_or("").trim();

                    if key.is_empty() {
                        return Err(
                            "Select a key column for REPLACE with PostgreSQL".into()
                        );
                    }

                    if !columns.iter().any(|column| column == key) {
                        return Err(format!(
                            "Key column '{key}' is not part of the export"
                        ));
                    }

                    let assignments = columns
                        .iter()
                        .filter(|column| column.as_str() != key)
                        .map(|column| {
                            format!("{} = EXCLUDED.{}", quote(column), quote(column))
                        })
                        .collect::<Vec<_>>()
                        .join(", ");

                    if assignments.is_empty() {
                        return Err(
                            "At least one non-key column is required for REPLACE".into()
                        );
                    }

                    parts.push(format!(
                        "{verb} {qualified_table} ({column_list}) VALUES\n{values}\nON CONFLICT ({}) DO UPDATE SET {assignments};",
                        quote(key)
                    ));
                } else {
                    parts.push(format!(
                        "{verb} {qualified_table} ({column_list}) VALUES\n{values};"
                    ));
                }
            }
        }
        SqlStatement::Update => {
            let key = config.key_column.as_deref().unwrap_or("").trim();

            if key.is_empty() {
                return Err("Select a key column for UPDATE".into());
            }

            if !columns.iter().any(|column| column == key) {
                return Err(format!("Key column '{key}' is not part of the export"));
            }

            for row in rows {
                let assignments = columns
                    .iter()
                    .filter(|column| column.as_str() != key)
                    .map(|column| {
                        format!(
                            "{} = {}",
                            quote(column),
                            sql_literal(
                                row.as_object()
                                    .and_then(|object| object.get(column))
                                    .unwrap_or(&Value::Null),
                            )
                        )
                    })
                    .collect::<Vec<_>>()
                    .join(", ");

                if assignments.is_empty() {
                    continue;
                }

                let key_value = sql_literal(
                    row.as_object()
                        .and_then(|object| object.get(key))
                        .unwrap_or(&Value::Null),
                );

                parts.push(format!(
                    "UPDATE {qualified_table}\nSET {assignments}\nWHERE {} = {key_value};",
                    quote(key)
                ));
            }
        }
    }

    Ok(parts.join("\n\n"))
}

pub fn serialize_rows(
    rows: &[Value],
    requested_columns: &[String],
    format: ExportFormat,
    include_header: bool,
    csv_delimiter: char,
    sql: &SqlExportConfig,
) -> Result<String, String> {
    let content = match format {
        ExportFormat::Json => {
            serde_json::to_string_pretty(rows).unwrap_or_else(|_| "[]".into())
        }
        ExportFormat::Jsonl => rows
            .iter()
            .map(|row| serde_json::to_string(row).unwrap_or_else(|_| "{}".into()))
            .collect::<Vec<_>>()
            .join("\n"),
        ExportFormat::Sql => build_sql_script(rows, requested_columns, sql)?,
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
    };

    Ok(content)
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

    fn sql_config() -> SqlExportConfig {
        SqlExportConfig {
            statement: SqlStatement::Insert,
            dialect: SqlDialect::Postgres,
            schema: "iox".into(),
            table: "mesures".into(),
            column_types: vec!["timestamp".into(), "float64".into()],
            key_column: None,
            server_url: "http://127.0.0.1:8181".into(),
            product_name: "InfluxDB 3 Core".into(),
            version: "3.2.0".into(),
            revision: "abc123".into(),
            database: "mydb".into(),
            filter: None,
            limit: Some(100),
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
            &sql_config(),
        )
        .unwrap();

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
            &sql_config(),
        )
        .unwrap();

        assert_eq!(csv, "label;value\n\"a;b\";12");
        assert_eq!(parse_delimiter(";"), Ok(';'));
        assert!(parse_delimiter("|").is_err());
    }

    #[test]
    fn serializes_sql_insert_script() {
        let rows = vec![serde_json::json!({
            "time": "2026-01-01T00:00:00Z",
            "label": "O'Reilly",
            "value": 12
        })];

        let mut config = sql_config();
        config.column_types = vec![
            "timestamp".into(),
            "utf8".into(),
            "float64".into(),
        ];

        let script = serialize_rows(
            &rows,
            &["time".into(), "label".into(), "value".into()],
            ExportFormat::Sql,
            true,
            ',',
            &config,
        )
        .unwrap();

        assert!(script.contains("CREATE TABLE \"iox\".\"mesures\""));
        assert!(script.contains("\"label\" VARCHAR(255)"));
        assert!(script.contains("\"value\" DOUBLE PRECISION"));
        assert!(script.contains("INSERT INTO \"iox\".\"mesures\""));
        assert!(script.contains("'O''Reilly'"));
        assert!(script.contains("VALUES\n  ("));
    }

    #[test]
    fn serializes_sql_update_with_key_column() {
        let rows = vec![serde_json::json!({
            "time": "2026-01-01T00:00:00Z",
            "value": 12
        })];
        let mut config = sql_config();
        config.statement = SqlStatement::Update;
        config.key_column = Some("time".into());

        let script = serialize_rows(
            &rows,
            &["time".into(), "value".into()],
            ExportFormat::Sql,
            true,
            ',',
            &config,
        )
        .unwrap();

        assert!(script.contains("UPDATE \"iox\".\"mesures\""));
        assert!(script.contains("SET \"value\" = 12"));
        assert!(script.contains("WHERE \"time\" = '2026-01-01T00:00:00Z';"));
    }

    #[test]
    fn sql_header_contains_export_metadata() {
        let rows = vec![serde_json::json!({ "time": "2026-01-01T00:00:00Z" })];
        let mut config = sql_config();
        config.server_url = "http://user:secret@127.0.0.1:8181/db?token=abc".into();
        config.filter = Some("value > 10".into());

        let script = serialize_rows(
            &rows,
            &["time".into()],
            ExportFormat::Sql,
            true,
            ',',
            &config,
        )
        .unwrap();

        assert!(script.contains("-- InfluxAdmin - SQL export"));
        assert!(script.contains("-- Exported at: 20"));
        assert!(script.contains("-- Source server: http://127.0.0.1:8181/db"));
        assert!(!script.contains("secret"));
        assert!(!script.contains("token=abc"));
        assert!(script.contains("-- InfluxDB version: 3.2.0"));
        assert!(script.contains("-- Source database: mydb"));
        assert!(script.contains("-- Exported rows: 1"));
        assert!(script.contains("-- Filter (WHERE): value > 10"));
        assert!(script.contains("-- Row limit: 100"));
    }

    #[test]
    fn mysql_uses_backtick_identifiers() {
        let rows = vec![serde_json::json!({ "value": 12 })];
        let mut config = sql_config();
        config.dialect = SqlDialect::MySql;
        config.column_types = vec!["int64".into()];

        let script = serialize_rows(
            &rows,
            &["value".into()],
            ExportFormat::Sql,
            true,
            ',',
            &config,
        )
        .unwrap();

        assert!(script.contains("CREATE TABLE `iox`.`mesures`"));
        assert!(script.contains("`value` BIGINT"));
        assert!(script.contains("INSERT INTO `iox`.`mesures` (`value`)"));
    }

    #[test]
    fn postgres_replace_uses_on_conflict() {
        let rows = vec![serde_json::json!({
            "time": "2026-01-01T00:00:00Z",
            "value": 12
        })];
        let mut config = sql_config();
        config.statement = SqlStatement::Replace;
        config.key_column = Some("time".into());

        let script = serialize_rows(
            &rows,
            &["time".into(), "value".into()],
            ExportFormat::Sql,
            true,
            ',',
            &config,
        )
        .unwrap();

        assert!(script.contains("INSERT INTO \"iox\".\"mesures\""));
        assert!(script.contains("ON CONFLICT (\"time\") DO UPDATE SET"));
        assert!(script.contains("\"value\" = EXCLUDED.\"value\""));
    }

    #[test]
    fn sql_update_requires_key_column() {
        let rows = vec![serde_json::json!({ "value": 12 })];
        let mut config = sql_config();
        config.statement = SqlStatement::Update;

        let result = serialize_rows(
            &rows,
            &["value".into()],
            ExportFormat::Sql,
            true,
            ',',
            &config,
        );

        assert!(result.is_err());
    }
}
