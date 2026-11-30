export interface TableInfo {
  name: string;
  schema: string;
  table_type: string;
}

export interface ColumnInfo {
  name: string;
  data_type: string;
  is_nullable: boolean;
  ordinal_position: number;
}

export type TableFieldType =
  | "utf8"
  | "int64"
  | "uint64"
  | "float64"
  | "bool";

export interface TableFieldInput {
  name: string;
  type: TableFieldType;
}

export interface CreateTableInput {
  database: string;
  table: string;
  tags: string[];
  fields: TableFieldInput[];
  retention_period?: string | null;
}

export interface UpdateTableInput {
  database: string;
  table: string;
  tags: string[];
  fields: TableFieldInput[];
}
