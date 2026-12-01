use crate::{
    influxdb::client::InfluxClient,
    models::explorer::{
        ColumnInfo, CreateTableInput, TableFieldInput, TableInfo,
        UpdateTableInput,
    },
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
