use std::path::PathBuf;

use serde_json::Value;

use crate::{
    influxdb::client::InfluxClient,
    influxdb::export::{
        build_select_sql, parse_delimiter, serialize_rows, ExportFormat,
        ExportOptions, SqlDialect, SqlExportConfig, SqlStatement,
    },
    models::explorer::{
        ColumnInfo, CreateTableInput, TableFieldInput, TableInfo,
        UpdateTableInput,
    },
    models::export::ExportResult,
    models::monitoring::ServerInfo,
};

// InfluxDB 3 Core only accepts these field types for table schemas.
const ALLOWED_FIELD_TYPES: [&str; 5] =
    ["utf8", "int64", "uint64", "float64", "bool"];

fn normalize_fields(
    fields: Vec<TableFieldInput>
) -> Result<Vec<TableFieldInput>, String> {
    let mut normalized = Vec::new();

    for field in fields {
        let name = field.name.trim();
        let field_type = field.field_type.trim();

        if name.is_empty() || field_type.is_empty() {
            continue;
        }

        if !ALLOWED_FIELD_TYPES.contains(&field_type) {
            return Err(format!(
                "Unsupported field type '{field_type}' for column '{name}'"
            ));
        }

        normalized.push(TableFieldInput {
            name: name.to_string(),
            field_type: field_type.to_string(),
        });
    }

    Ok(normalized)
}

fn normalize_tags(tags: Vec<String>) -> Vec<String> {
    tags.into_iter()
        .map(|tag| tag.trim().to_string())
        .filter(|tag| !tag.is_empty())
        .collect()
}

#[tauri::command]
pub async fn test_connection(url: String, token: String) -> Result<String, String> {
    let client = InfluxClient::new(url, token);
    client.test_connection().await
}

#[tauri::command]
pub async fn server_info(url: String, token: String) -> Result<ServerInfo, String> {
    let client = InfluxClient::new(url, token);
    client.server_info().await
}

#[tauri::command]
pub async fn server_metrics(url: String, token: String) -> Result<String, String> {
    let client = InfluxClient::new(url, token);
    client.metrics().await
}

#[tauri::command]
pub async fn list_databases(url: String, token: String) -> Result<Vec<String>, String> {
    let client = InfluxClient::new(url, token);

    client.database_names().await
}

#[tauri::command]
pub async fn create_database(url: String, token: String, name: String) -> Result<String, String> {
    if name.trim().is_empty() {
        return Err("Database name is required".into());
    }

    let client = InfluxClient::new(url, token);
    client.create_database(name).await
}

#[tauri::command]
pub async fn delete_database(url: String, token: String, name: String) -> Result<String, String> {
    if name.trim().is_empty() {
        return Err("Database name is required".into());
    }

    let client = InfluxClient::new(url, token);
    client.delete_database(name).await
}

#[tauri::command]
pub async fn create_table(
    url: String,
    token: String,
    input: CreateTableInput
) -> Result<String, String> {
    let database = input.database.trim();
    let table = input.table.trim();

    if database.is_empty() {
        return Err("Database name is required".into());
    }

    if table.is_empty() {
        return Err("Table name is required".into());
    }

    let fields = normalize_fields(input.fields)?;
    let tags = normalize_tags(input.tags);

    let retention_period = input.retention_period
        .map(|period| period.trim().to_string())
        .filter(|period| !period.is_empty());

    let client = InfluxClient::new(url, token);

    client.create_table(CreateTableInput {
        database: database.to_string(),
        table: table.to_string(),
        tags,
        fields,
        retention_period,
    }).await
}

/// Adds columns to an existing table via `PATCH /api/v3/configure/table`.
#[tauri::command]
pub async fn update_table(
    url: String,
    token: String,
    input: UpdateTableInput
) -> Result<String, String> {
    let database = input.database.trim();
    let table = input.table.trim();

    if database.is_empty() {
        return Err("Database name is required".into());
    }

    if table.is_empty() {
        return Err("Table name is required".into());
    }

    let fields = normalize_fields(input.fields)?;
    let tags = normalize_tags(input.tags);

    if tags.is_empty() && fields.is_empty() {
        return Err("Add at least one tag or field column".into());
    }

    let client = InfluxClient::new(url, token);

    client.update_table(UpdateTableInput {
        database: database.to_string(),
        table: table.to_string(),
        tags,
        fields,
    }).await
}

#[tauri::command]
pub async fn delete_table(
    url: String,
    token: String,
    database: String,
    table: String
) -> Result<String, String> {
    if database.trim().is_empty() {
        return Err("Database name is required".into());
    }

    if table.trim().is_empty() {
        return Err("Table name is required".into());
    }

    let client = InfluxClient::new(url, token);
    client.delete_table(database, table).await
}

#[tauri::command]
pub async fn execute_sql(
    url: String,
    token: String,
    database: String,
    query: String,
) -> Result<String, String> {
    if database.trim().is_empty() {
        return Err("Database name is required".into());
    }

    if query.trim().is_empty() {
        return Err("SQL query is empty".into());
    }

    let client = InfluxClient::new(url, token);
    client.query_sql(database, query).await
}

#[tauri::command]
pub async fn write_line_protocol(
    url: String,
    token: String,
    database: String,
    line_protocol: String,
) -> Result<String, String> {
    if database.trim().is_empty() {
        return Err("Database name is required".into());
    }

    if line_protocol.trim().is_empty() {
        return Err("Line protocol is empty".into());
    }

    let client = InfluxClient::new(url, token);
    client.write_lp(database, line_protocol).await
}

#[tauri::command]
pub async fn list_tables(
    url: String,
    token: String,
    database: String,
) -> Result<Vec<TableInfo>, String> {
    if database.trim().is_empty() {
        return Err("Database name is required".into());
    }

    let client = InfluxClient::new(url, token);
    client.tables(database).await
}

#[tauri::command]
pub async fn get_table_columns(
    url: String,
    token: String,
    database: String,
    schema: String,
    table: String,
) -> Result<Vec<ColumnInfo>, String> {
    if database.trim().is_empty() {
        return Err("Database name is required".into());
    }

    if schema.trim().is_empty() {
        return Err("Table schema is required".into());
    }

    if table.trim().is_empty() {
        return Err("Table name is required".into());
    }

    let client = InfluxClient::new(url, token);
    client.table_columns(database, schema, table).await
}

/// Writes serialized export content to the path chosen by the user.
async fn write_export_file(
    path: &str,
    content: String,
    rows: usize,
) -> Result<ExportResult, String> {
    let destination = PathBuf::from(path);

    if let Some(parent) = destination.parent() {
        if !parent.as_os_str().is_empty() {
            tokio::fs::create_dir_all(parent)
                .await
                .map_err(|e| format!("Cannot create output directory: {e}"))?;
        }
    }

    tokio::fs::write(&destination, content.as_bytes())
        .await
        .map_err(|e| format!("Cannot write export file: {e}"))?;

    Ok(ExportResult {
        path: destination.to_string_lossy().into_owned(),
        rows,
        bytes: content.len(),
    })
}

/// Exports a table to a file chosen by the user. Query building and
/// serialization live in `influxdb::export`; this handler only validates
/// inputs, runs the query and writes the resulting file.
#[tauri::command]
pub async fn export_table(
    url: String,
    token: String,
    database: String,
    schema: String,
    table: String,
    format: String,
    columns: Vec<String>,
    predicate: Option<String>,
    limit: usize,
    include_header: bool,
    csv_delimiter: String,
    sql_statement: String,
    sql_dialect: String,
    sql_schema: String,
    sql_table: String,
    column_types: Vec<String>,
    sql_key_column: Option<String>,
    server_url: String,
    product_name: String,
    version: String,
    revision: String,
    sql_filter: Option<String>,
    sql_limit: Option<usize>,
    path: String,
) -> Result<ExportResult, String> {
    if database.trim().is_empty() {
        return Err("Database name is required".into());
    }

    if path.trim().is_empty() {
        return Err("Output path is required".into());
    }

    let format = ExportFormat::parse(&format)?;
    let csv_delimiter = parse_delimiter(&csv_delimiter)?;
    let sql_statement = SqlStatement::parse(&sql_statement)?;
    let sql_dialect = SqlDialect::parse(&sql_dialect)?;
    let options = ExportOptions {
        schema,
        table,
        columns,
        predicate,
        limit,
        include_header,
    };
    let sql = build_select_sql(&options)?;

    let client = InfluxClient::new(url, token);
    let rows = client.query_rows(database.clone(), sql).await?;
    let content = serialize_rows(
        &rows,
        &options.columns,
        format,
        options.include_header,
        csv_delimiter,
        &SqlExportConfig {
            statement: sql_statement,
            dialect: sql_dialect,
            schema: sql_schema,
            table: sql_table,
            column_types,
            key_column: sql_key_column,
            server_url,
            product_name,
            version,
            revision,
            database,
            filter: sql_filter,
            limit: sql_limit,
        },
    )?;

    write_export_file(&path, content, rows.len()).await
}

/// Exports rows already fetched by the SQL Workbench. This avoids re-running
/// the query: the file contains exactly the result currently displayed.
#[tauri::command]
pub async fn export_rows(
    rows: Vec<Value>,
    columns: Vec<String>,
    database: String,
    format: String,
    include_header: bool,
    csv_delimiter: String,
    sql_statement: String,
    sql_dialect: String,
    sql_schema: String,
    sql_table: String,
    column_types: Vec<String>,
    sql_key_column: Option<String>,
    server_url: String,
    product_name: String,
    version: String,
    revision: String,
    sql_filter: Option<String>,
    sql_limit: Option<usize>,
    path: String,
) -> Result<ExportResult, String> {
    if path.trim().is_empty() {
        return Err("Output path is required".into());
    }

    let format = ExportFormat::parse(&format)?;
    let csv_delimiter = parse_delimiter(&csv_delimiter)?;
    let sql_statement = SqlStatement::parse(&sql_statement)?;
    let sql_dialect = SqlDialect::parse(&sql_dialect)?;
    let row_count = rows.len();
    let content = serialize_rows(
        &rows,
        &columns,
        format,
        include_header,
        csv_delimiter,
        &SqlExportConfig {
            statement: sql_statement,
            dialect: sql_dialect,
            schema: sql_schema,
            table: sql_table,
            column_types,
            key_column: sql_key_column,
            server_url,
            product_name,
            version,
            revision,
            database,
            filter: sql_filter,
            limit: sql_limit,
        },
    )?;

    write_export_file(&path, content, row_count).await
}
