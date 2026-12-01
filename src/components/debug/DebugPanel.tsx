import { useDebugStore } from "../../stores/debug";

export default function DebugPanel() {
  const entries = useDebugStore(state => state.entries);
  const clear = useDebugStore(state => state.clear);

  return (
    <section className="debug-panel">
      <div className="debug-panel-header">
        <strong>Debug</strong>
        <button className="small-button" onClick={clear}>Clear</button>
      </div>

      {entries.length === 0 ? (
        <div className="debug-empty">No debug entries yet. Enable Debug Mode and run actions.</div>
      ) : (
        <div className="debug-entries">
          {entries.map(entry => (
            <details key={entry.id} className={`debug-entry ${entry.status ?? "ok"}`}>
              <summary>
                <span className="debug-time">{new Date(entry.at).toLocaleTimeString()}</span>
                <span className="debug-kind">{entry.kind}</span>
                <span className="debug-label">{entry.label}</span>
                <span className={`debug-status ${entry.status ?? "ok"}`}>{entry.status ?? "ok"}</span>
              </summary>
              {entry.request && (
                <div className="debug-block">
                  <div className="debug-block-title">Request</div>
                  <pre>{entry.request}</pre>
                </div>
              )}
              {entry.response && (
                <div className="debug-block">
                  <div className="debug-block-title">Response</div>
                  <pre>{entry.response}</pre>
                </div>
              )}
            </details>
          ))}
        </div>
      )}
    </section>
  );
}