import { useEffect, useState } from "react";
import {
  AdminApiError,
  fetchAuditLogs,
  type AuditLogPage as AuditLogData,
} from "../api/adminApi";

const PAGE_SIZE = 25;

function getErrorMessage(error: unknown): string {
  return error instanceof AdminApiError
    ? error.message
    : "Audit logs could not be loaded. Please try again.";
}

export default function AuditLogPage({
  onSessionExpired,
}: {
  onSessionExpired: () => void;
}) {
  const [offset, setOffset] = useState(0);
  const [retryCount, setRetryCount] = useState(0);
  const [page, setPage] = useState<AuditLogData | null>(null);
  const [loading, setLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    void fetchAuditLogs(PAGE_SIZE, offset, controller.signal)
      .then(setPage)
      .catch((error: unknown) => {
        if (controller.signal.aborted) return;
        if (error instanceof AdminApiError && error.status === 401) {
          onSessionExpired();
          return;
        }
        setErrorMessage(getErrorMessage(error));
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [offset, onSessionExpired, retryCount]);

  function retryLoading() {
    setLoading(true);
    setErrorMessage(null);
    setRetryCount((count) => count + 1);
  }

  const totalPages = page ? Math.max(1, Math.ceil(page.total / PAGE_SIZE)) : 1;
  const currentPage = Math.floor(offset / PAGE_SIZE) + 1;

  return (
    <section className="admin-section" aria-labelledby="audit-admin-title">
      <div className="admin-section__heading">
        <div>
          <h2 id="audit-admin-title">Audit logs</h2>
          <p>
            Administrative changes are shown with the actor name captured at the
            time of the event.
          </p>
        </div>
        {page && <span className="admin-count">{page.total} records</span>}
      </div>

      {errorMessage && (
        <div className="admin-message admin-message--error" role="alert">
          <span>{errorMessage}</span>
          <button
            className="button button--secondary"
            type="button"
            onClick={retryLoading}
          >
            Retry
          </button>
        </div>
      )}

      {loading ? (
        <div className="loading-panel" role="status">
          <span className="loading-indicator" aria-hidden="true" />
          <span>Loading audit logs…</span>
        </div>
      ) : !errorMessage && page?.records.length === 0 ? (
        <div className="admin-empty-state">
          <h3>No audit events yet</h3>
          <p>Administrative changes will appear here.</p>
        </div>
      ) : (
        page && (
          <>
            <div className="admin-table-scroll">
              <table className="admin-table admin-audit-table">
                <thead>
                  <tr>
                    <th scope="col">Actor</th>
                    <th scope="col">Action</th>
                    <th scope="col">Record</th>
                    <th scope="col">Date and time</th>
                    <th scope="col">Details</th>
                  </tr>
                </thead>
                <tbody>
                  {page.records.map((record) => (
                    <tr key={record.id}>
                      <td>
                        {record.usernameSnapshot ??
                          "Unavailable (legacy record)"}
                      </td>
                      <td>
                        <span className="admin-audit-action">
                          {record.action.replaceAll("_", " ")}
                        </span>
                      </td>
                      <td>
                        <strong>{record.entityType}</strong>
                        <span className="admin-table__subtext">
                          {record.entityId}
                        </span>
                      </td>
                      <td>
                        <time dateTime={record.createdAt}>
                          {new Date(record.createdAt).toLocaleString()}
                        </time>
                      </td>
                      <td>
                        {Object.keys(record.details).length === 0 ? (
                          "—"
                        ) : (
                          <details className="admin-audit-details">
                            <summary>View details</summary>
                            <pre>{JSON.stringify(record.details, null, 2)}</pre>
                          </details>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="admin-pagination" aria-label="Audit log pagination">
              <span>
                Page {currentPage} of {totalPages}
              </span>
              <div>
                <button
                  className="button button--secondary"
                  type="button"
                  disabled={offset === 0 || loading}
                  onClick={() => {
                    setLoading(true);
                    setOffset((current) => Math.max(0, current - PAGE_SIZE));
                  }}
                >
                  Previous
                </button>
                <button
                  className="button button--secondary"
                  type="button"
                  disabled={
                    !page || offset + page.limit >= page.total || loading
                  }
                  onClick={() => {
                    setLoading(true);
                    setOffset((current) => current + PAGE_SIZE);
                  }}
                >
                  Next
                </button>
              </div>
            </div>
          </>
        )
      )}
    </section>
  );
}
