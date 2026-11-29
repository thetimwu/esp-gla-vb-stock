import { useState } from "react";
import type { AuthUser } from "../api/authApi";
import type { AdminUser } from "../api/adminApi";
import AuditLogPage from "./AuditLogPage";
import ComponentManagement from "./ComponentManagement";
import UserManagement from "./UserManagement";

type AdminSection = "components" | "users" | "audit";

export default function AdminPanel({
  csrfToken,
  currentUser,
  onSessionExpired,
  onInventoryChanged,
  onCurrentUserUpdated,
}: {
  csrfToken: string;
  currentUser: AuthUser;
  onSessionExpired: () => void;
  onInventoryChanged: () => Promise<void>;
  onCurrentUserUpdated: (user: AdminUser) => void;
}) {
  const [section, setSection] = useState<AdminSection>("components");

  return (
    <main className="admin-main">
      <section className="admin-heading" aria-labelledby="admin-title">
        <div>
          <p className="eyebrow">Administrator workspace</p>
          <h1 id="admin-title">Administration</h1>
          <p>Manage component definitions, accounts, and audit history.</p>
        </div>
        <span className="admin-role-badge">Admin access</span>
      </section>

      <nav className="admin-tabs" aria-label="Administration sections">
        <button
          type="button"
          className={
            section === "components"
              ? "admin-tab admin-tab--active"
              : "admin-tab"
          }
          aria-pressed={section === "components"}
          onClick={() => setSection("components")}
        >
          Components
        </button>
        <button
          type="button"
          className={
            section === "users" ? "admin-tab admin-tab--active" : "admin-tab"
          }
          aria-pressed={section === "users"}
          onClick={() => setSection("users")}
        >
          Users
        </button>
        <button
          type="button"
          className={
            section === "audit" ? "admin-tab admin-tab--active" : "admin-tab"
          }
          aria-pressed={section === "audit"}
          onClick={() => setSection("audit")}
        >
          Audit logs
        </button>
      </nav>

      {section === "components" && (
        <ComponentManagement
          csrfToken={csrfToken}
          onSessionExpired={onSessionExpired}
          onInventoryChanged={onInventoryChanged}
        />
      )}
      {section === "users" && (
        <UserManagement
          csrfToken={csrfToken}
          currentUserId={currentUser.id}
          onSessionExpired={onSessionExpired}
          onCurrentUserUpdated={onCurrentUserUpdated}
        />
      )}
      {section === "audit" && (
        <AuditLogPage onSessionExpired={onSessionExpired} />
      )}
    </main>
  );
}
