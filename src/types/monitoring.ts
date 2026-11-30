export interface ServerInfo {
  product_name: string;
  version: string;
  revision: string;
  process_id: string;
}

export interface SystemQueryRow {
  id: string;
  phase: string;
  issue_time: string;
  query_type: string;
  query_text: string;
  end2end_duration: string;
  max_memory: number;
  success: boolean;
  running: boolean;
  cancelled: boolean;
}
