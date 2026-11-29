import { useEffect, useMemo, useState, type FormEvent } from "react";
import {
  AdminApiError,
  createAdminUser,
  fetchAdminUsers,
  updateAdminUser,
  type AdminRole,
  type AdminUser,
} from "../api/adminApi";

const EMPTY_FORM = {
  username: "",
  password: "",
  role: "ENGINEER" as AdminRole,
  isActive: true,
};

function getErrorMessage(error: unknown): string {
  return error instanceof AdminApiError
    ? error.message
    : "The user request failed. Please try again.";
}

function passwordIsValid(password: string): boolean {
  const byteLength = new TextEncoder().encode(password).length;
  return byteLength >= 12 && byteLength <= 72;
}

export default function UserManagement({
  csrfToken,
  currentUserId,
  onSessionExpired,
  onCurrentUserUpdated,
}: {
  csrfToken: string;
  currentUserId: string;
  onSessionExpired: () => void;
  onCurrentUserUpdated: (user: AdminUser) => void;
}) {
  const [users, setUsers] = useState<AdminUser[]>([]);
  const [loading, setLoading] = useState(true);
  const [retryCount, setRetryCount] = useState(0);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const [editingUser, setEditingUser] = useState<AdminUser | null>(null);
  const [form, setForm] = useState(EMPTY_FORM);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    void fetchAdminUsers(controller.signal)
      .then(setUsers)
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
  }, [onSessionExpired, retryCount]);

  function retryLoading() {
    setLoading(true);
    setErrorMessage(null);
    setRetryCount((count) => count + 1);
  }

  const activeAdminCount = useMemo(
    () => users.filter((user) => user.role === "ADMIN" && user.isActive).length,
    [users],
  );
  const removesLastAdmin =
    editingUser?.role === "ADMIN" &&
    editingUser.isActive &&
    activeAdminCount <= 1 &&
    (form.role !== "ADMIN" || !form.isActive);

  function beginCreate() {
    setCreating(true);
    setEditingUser(null);
    setForm(EMPTY_FORM);
    setNotice(null);
    setErrorMessage(null);
  }

  function beginEdit(user: AdminUser) {
    setCreating(false);
    setEditingUser(user);
    setForm({
      username: user.username,
      password: "",
      role: user.role,
      isActive: user.isActive,
    });
    setNotice(null);
    setErrorMessage(null);
  }

  function closeForm() {
    setCreating(false);
    setEditingUser(null);
    setForm(EMPTY_FORM);
  }

  async function refreshUsers() {
    try {
      setUsers(await fetchAdminUsers());
    } catch (error) {
      if (error instanceof AdminApiError && error.status === 401) {
        onSessionExpired();
        return;
      }
      setErrorMessage(getErrorMessage(error));
    }
  }

  async function submitUser(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving || removesLastAdmin) return;
    if (creating && !passwordIsValid(form.password)) {
      setErrorMessage(
        "Password must contain at least 12 characters and no more than 72 UTF-8 bytes.",
      );
      return;
    }
    if (!creating && form.password && !passwordIsValid(form.password)) {
      setErrorMessage(
        "A new password must contain at least 12 characters and no more than 72 UTF-8 bytes.",
      );
      return;
    }

    setSaving(true);
    setErrorMessage(null);
    setNotice(null);
    try {
      if (creating) {
        await createAdminUser(
          {
            username: form.username.trim(),
            password: form.password,
            role: form.role,
          },
          csrfToken,
        );
        setNotice("User account created.");
      } else if (editingUser) {
        const changes = {
          username: form.username.trim(),
          role: form.role,
          isActive: form.isActive,
          ...(form.password ? { password: form.password } : {}),
        };
        const updated = await updateAdminUser(
          editingUser.id,
          changes,
          csrfToken,
        );
        setNotice("User account updated.");
        onCurrentUserUpdated(updated);
        if (
          updated.id === currentUserId &&
          (!updated.isActive || updated.role !== "ADMIN")
        ) {
          closeForm();
          return;
        }
      }
      closeForm();
      await refreshUsers();
    } catch (error) {
      if (error instanceof AdminApiError && error.status === 401) {
        onSessionExpired();
      } else {
        setErrorMessage(getErrorMessage(error));
      }
    } finally {
      setSaving(false);
    }
  }

  return (
    <section className="admin-section" aria-labelledby="users-admin-title">
      <div className="admin-section__heading">
        <div>
          <h2 id="users-admin-title">User management</h2>
          <p>
            Create accounts, assign roles, and activate or deactivate users.
          </p>
        </div>
        <button
          className="button button--primary"
          type="button"
          onClick={beginCreate}
          disabled={saving}
        >
          Add user
        </button>
      </div>

      {errorMessage && (
        <div className="admin-message admin-message--error" role="alert">
          <span>{errorMessage}</span>
          {!loading && (
            <button
              type="button"
              className="button button--secondary"
              onClick={retryLoading}
            >
              Retry
            </button>
          )}
        </div>
      )}
      {notice && (
        <p className="admin-message admin-message--success" role="status">
          {notice}
        </p>
      )}

      {(creating || editingUser) && (
        <form
          className="admin-form"
          onSubmit={(event) => void submitUser(event)}
        >
          <div className="admin-form__heading">
            <h3>
              {creating
                ? "Create user account"
                : `Edit ${editingUser?.username ?? "user"}`}
            </h3>
            <button
              className="button button--secondary"
              type="button"
              onClick={closeForm}
              disabled={saving}
            >
              Cancel
            </button>
          </div>
          <div className="admin-form__grid">
            <label>
              <span>Username</span>
              <input
                required
                maxLength={100}
                value={form.username}
                onChange={(event) =>
                  setForm((current) => ({
                    ...current,
                    username: event.target.value,
                  }))
                }
              />
            </label>
            <label>
              <span>
                {creating ? "Initial password" : "New password (optional)"}
              </span>
              <input
                type="password"
                required={creating}
                minLength={creating ? 12 : undefined}
                autoComplete="new-password"
                value={form.password}
                onChange={(event) =>
                  setForm((current) => ({
                    ...current,
                    password: event.target.value,
                  }))
                }
              />
            </label>
            <label>
              <span>Role</span>
              <select
                value={form.role}
                onChange={(event) =>
                  setForm((current) => ({
                    ...current,
                    role: event.target.value as AdminRole,
                  }))
                }
              >
                <option value="ENGINEER">Engineer</option>
                <option value="ADMIN">Admin</option>
              </select>
            </label>
            {!creating && (
              <label className="admin-checkbox">
                <input
                  type="checkbox"
                  checked={form.isActive}
                  onChange={(event) =>
                    setForm((current) => ({
                      ...current,
                      isActive: event.target.checked,
                    }))
                  }
                />
                <span>Account active</span>
              </label>
            )}
          </div>
          {removesLastAdmin && (
            <p className="admin-message admin-message--error" role="alert">
              The last active administrator cannot be deactivated or demoted.
            </p>
          )}
          <button
            className="button button--primary"
            type="submit"
            disabled={saving || removesLastAdmin}
          >
            {saving ? "Saving…" : creating ? "Create account" : "Save user"}
          </button>
        </form>
      )}

      {loading ? (
        <div className="loading-panel" role="status">
          <span className="loading-indicator" aria-hidden="true" />
          <span>Loading users…</span>
        </div>
      ) : users.length === 0 ? (
        <div className="admin-empty-state">
          <h3>No user accounts found</h3>
          <p>Create an Engineer or Admin account to provide access.</p>
        </div>
      ) : (
        <div className="admin-table-scroll">
          <table className="admin-table">
            <thead>
              <tr>
                <th scope="col">Username</th>
                <th scope="col">Role</th>
                <th scope="col">Status</th>
                <th scope="col">Created</th>
                <th scope="col">Actions</th>
              </tr>
            </thead>
            <tbody>
              {users.map((user) => (
                <tr key={user.id}>
                  <td>
                    <strong>{user.username}</strong>
                    {user.id === currentUserId && (
                      <span className="admin-table__subtext">You</span>
                    )}
                    {user.passwordChangeRequired && (
                      <span className="admin-table__subtext">
                        Password change required
                      </span>
                    )}
                  </td>
                  <td>{user.role === "ADMIN" ? "Admin" : "Engineer"}</td>
                  <td>
                    <span
                      className={
                        user.isActive
                          ? "admin-status admin-status--active"
                          : "admin-status admin-status--inactive"
                      }
                    >
                      {user.isActive ? "Active" : "Inactive"}
                    </span>
                  </td>
                  <td>{new Date(user.createdAt).toLocaleDateString()}</td>
                  <td>
                    <button
                      className="button button--secondary"
                      type="button"
                      onClick={() => beginEdit(user)}
                      disabled={saving}
                    >
                      Edit
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
