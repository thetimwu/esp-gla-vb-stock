import { useEffect, useState, type FormEvent } from "react";
import {
  AdminApiError,
  createAdminComponent,
  fetchAdminComponents,
  updateAdminComponent,
  uploadAdminComponentPhoto,
  type AdminComponent,
  type ComponentInput,
} from "../api/adminApi";

const MAX_PHOTO_BYTES = 5 * 1024 * 1024;
const ALLOWED_PHOTO_TYPES = new Set(["image/jpeg", "image/png", "image/webp"]);
const EMPTY_FORM = {
  name: "",
  description: "",
  partNumber: "",
  minimumStockLevel: "0",
};

function getErrorMessage(error: unknown): string {
  return error instanceof AdminApiError
    ? error.message
    : "The component request failed. Please try again.";
}

export default function ComponentManagement({
  csrfToken,
  onSessionExpired,
  onInventoryChanged,
}: {
  csrfToken: string;
  onSessionExpired: () => void;
  onInventoryChanged: () => Promise<void>;
}) {
  const [components, setComponents] = useState<AdminComponent[]>([]);
  const [loading, setLoading] = useState(true);
  const [retryCount, setRetryCount] = useState(0);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState(EMPTY_FORM);
  const [saving, setSaving] = useState(false);
  const [photo, setPhoto] = useState<File | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    void fetchAdminComponents(controller.signal)
      .then(setComponents)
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

  const editingComponent =
    editingId === null
      ? null
      : (components.find((component) => component.id === editingId) ?? null);

  function startCreate() {
    setCreating(true);
    setEditingId(null);
    setForm(EMPTY_FORM);
    setPhoto(null);
    setNotice(null);
    setErrorMessage(null);
  }

  function startEdit(component: AdminComponent) {
    setCreating(false);
    setEditingId(component.id);
    setForm({
      name: component.name,
      description: component.description,
      partNumber: component.partNumber ?? "",
      minimumStockLevel: String(component.minimumStockLevel),
    });
    setPhoto(null);
    setNotice(null);
    setErrorMessage(null);
  }

  function closeForm() {
    setCreating(false);
    setEditingId(null);
    setForm(EMPTY_FORM);
    setPhoto(null);
  }

  function updateField(field: keyof typeof EMPTY_FORM, value: string) {
    setForm((current) => ({ ...current, [field]: value }));
  }

  async function notifyInventoryChanged() {
    try {
      await onInventoryChanged();
    } catch {
      setNotice(
        "Saved successfully, but the public dashboard could not be refreshed. Reload the dashboard to see the latest inventory.",
      );
    }
  }

  async function refreshComponents() {
    try {
      setComponents(await fetchAdminComponents());
    } catch (error) {
      if (error instanceof AdminApiError && error.status === 401) {
        onSessionExpired();
        return;
      }
      setErrorMessage(getErrorMessage(error));
    }
  }

  async function submitComponent(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving) return;
    const minimumStockLevel = Number(form.minimumStockLevel);
    if (
      !/^\d+$/.test(form.minimumStockLevel) ||
      !Number.isSafeInteger(minimumStockLevel) ||
      minimumStockLevel > 2_147_483_647
    ) {
      setErrorMessage(
        "Minimum stock level must be a whole number from 0 to 2,147,483,647.",
      );
      return;
    }

    const input: ComponentInput = {
      name: form.name.trim(),
      description: form.description,
      partNumber: form.partNumber.trim() || null,
      minimumStockLevel,
    };
    setSaving(true);
    setErrorMessage(null);
    setNotice(null);
    try {
      if (creating) {
        const created = await createAdminComponent(input, csrfToken);
        setNotice(
          "Component created. Current stock starts at zero and can only be changed through stock operations.",
        );
        setCreating(false);
        setEditingId(created.id);
      } else if (editingId) {
        await updateAdminComponent(editingId, input, csrfToken);
        setNotice("Component details saved.");
      }
      await refreshComponents();
      await notifyInventoryChanged();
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

  async function uploadPhoto(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!editingId || !photo || saving) return;
    if (!ALLOWED_PHOTO_TYPES.has(photo.type)) {
      setErrorMessage("Choose a JPEG, PNG, or WebP image.");
      return;
    }
    if (photo.size === 0 || photo.size > MAX_PHOTO_BYTES) {
      setErrorMessage(
        "Image size must be greater than zero and no larger than 5 MB.",
      );
      return;
    }
    setSaving(true);
    setErrorMessage(null);
    setNotice(null);
    try {
      await uploadAdminComponentPhoto(editingId, photo, csrfToken);
      setPhoto(null);
      setNotice("Component photo uploaded.");
      await refreshComponents();
      await notifyInventoryChanged();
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

  async function toggleArchived(component: AdminComponent) {
    const nextActive = !component.isActive;
    const action = nextActive ? "reactivate" : "archive";
    if (
      !window.confirm(
        `${action[0]?.toUpperCase()}${action.slice(1)} ${component.name}?`,
      )
    ) {
      return;
    }
    setSaving(true);
    setErrorMessage(null);
    setNotice(null);
    try {
      await updateAdminComponent(
        component.id,
        { isActive: nextActive },
        csrfToken,
      );
      setNotice(nextActive ? "Component reactivated." : "Component archived.");
      await refreshComponents();
      await notifyInventoryChanged();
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
    <section className="admin-section" aria-labelledby="components-admin-title">
      <div className="admin-section__heading">
        <div>
          <h2 id="components-admin-title">Component management</h2>
          <p>
            Component definitions and minimum levels. Current quantities are
            read-only here.
          </p>
        </div>
        <button
          className="button button--primary"
          type="button"
          onClick={startCreate}
          disabled={saving}
        >
          Add component
        </button>
      </div>

      {errorMessage && (
        <div className="admin-message admin-message--error" role="alert">
          <span>{errorMessage}</span>
          {loading && <span className="loading-indicator" aria-hidden="true" />}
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

      {(creating || editingComponent) && (
        <form
          className="admin-form"
          onSubmit={(event) => void submitComponent(event)}
        >
          <div className="admin-form__heading">
            <h3>
              {creating
                ? "Add component"
                : `Edit ${editingComponent?.name ?? "component"}`}
            </h3>
            <button
              type="button"
              className="button button--secondary"
              onClick={closeForm}
              disabled={saving}
            >
              Cancel
            </button>
          </div>
          <div className="admin-form__grid">
            <label>
              <span>Name</span>
              <input
                required
                maxLength={200}
                value={form.name}
                onChange={(event) => updateField("name", event.target.value)}
              />
            </label>
            <label>
              <span>Part number</span>
              <input
                maxLength={100}
                value={form.partNumber}
                onChange={(event) =>
                  updateField("partNumber", event.target.value)
                }
              />
            </label>
            <label className="admin-form__wide">
              <span>Description</span>
              <textarea
                maxLength={10000}
                rows={3}
                value={form.description}
                onChange={(event) =>
                  updateField("description", event.target.value)
                }
              />
            </label>
            <label>
              <span>Minimum stock level</span>
              <input
                type="number"
                min={0}
                max={2_147_483_647}
                step={1}
                required
                value={form.minimumStockLevel}
                onChange={(event) =>
                  updateField("minimumStockLevel", event.target.value)
                }
              />
            </label>
            {!creating && editingComponent && (
              <p className="admin-readonly-field">
                Current quantity{" "}
                <strong>{editingComponent.currentQuantity}</strong>
                <span>Updated only through stock operations.</span>
              </p>
            )}
          </div>
          <button
            className="button button--primary"
            type="submit"
            disabled={saving}
          >
            {saving
              ? "Saving…"
              : creating
                ? "Create component"
                : "Save changes"}
          </button>
        </form>
      )}

      {editingComponent && (
        <form
          className="admin-photo-form"
          onSubmit={(event) => void uploadPhoto(event)}
        >
          <div>
            <h3>Component photo</h3>
            {editingComponent.photoPath ? (
              <img
                className="admin-photo-preview"
                src={editingComponent.photoPath}
                alt={`${editingComponent.name} current photo`}
              />
            ) : (
              <p>No photo uploaded.</p>
            )}
          </div>
          <label>
            <span>JPEG, PNG, or WebP · maximum 5 MB</span>
            <input
              type="file"
              accept="image/jpeg,image/png,image/webp"
              onChange={(event) => setPhoto(event.target.files?.[0] ?? null)}
            />
          </label>
          <button
            className="button button--secondary"
            type="submit"
            disabled={!photo || saving}
          >
            {saving ? "Uploading…" : "Upload or replace photo"}
          </button>
        </form>
      )}

      {loading ? (
        <div className="loading-panel" role="status">
          <span className="loading-indicator" aria-hidden="true" />
          <span>Loading components…</span>
        </div>
      ) : components.length === 0 ? (
        <div className="admin-empty-state">
          <h3>No components yet</h3>
          <p>Add a component definition to begin managing inventory.</p>
        </div>
      ) : (
        <div className="admin-table-scroll">
          <table className="admin-table">
            <thead>
              <tr>
                <th scope="col">Component</th>
                <th scope="col">Part number</th>
                <th scope="col">Current stock</th>
                <th scope="col">Minimum</th>
                <th scope="col">Status</th>
                <th scope="col">Actions</th>
              </tr>
            </thead>
            <tbody>
              {components.map((component) => (
                <tr key={component.id}>
                  <td>
                    <strong>{component.name}</strong>
                    <span className="admin-table__subtext">
                      {component.description || "No description"}
                    </span>
                  </td>
                  <td>{component.partNumber || "—"}</td>
                  <td>{component.currentQuantity}</td>
                  <td>{component.minimumStockLevel}</td>
                  <td>
                    <span
                      className={
                        component.isActive
                          ? "admin-status admin-status--active"
                          : "admin-status admin-status--inactive"
                      }
                    >
                      {component.isActive ? "Active" : "Archived"}
                    </span>
                  </td>
                  <td>
                    <div className="admin-row-actions">
                      <button
                        className="button button--secondary"
                        type="button"
                        onClick={() => startEdit(component)}
                        disabled={saving}
                      >
                        Edit
                      </button>
                      <button
                        className="button button--secondary"
                        type="button"
                        onClick={() => void toggleArchived(component)}
                        disabled={saving}
                      >
                        {component.isActive ? "Archive" : "Reactivate"}
                      </button>
                    </div>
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
