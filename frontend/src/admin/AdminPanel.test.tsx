import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import AdminPanel from "./AdminPanel";
import {
  AdminApiError,
  createAdminComponent,
  createAdminUser,
  fetchAdminComponents,
  fetchAdminUsers,
  fetchAuditLogs,
  updateAdminComponent,
  updateAdminUser,
  uploadAdminComponentPhoto,
  type AdminComponent,
  type AdminUser,
} from "../api/adminApi";

vi.mock("../api/adminApi", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../api/adminApi")>();
  return {
    ...actual,
    createAdminComponent: vi.fn(),
    createAdminUser: vi.fn(),
    fetchAdminComponents: vi.fn(),
    fetchAdminUsers: vi.fn(),
    fetchAuditLogs: vi.fn(),
    updateAdminComponent: vi.fn(),
    updateAdminUser: vi.fn(),
    uploadAdminComponentPhoto: vi.fn(),
  };
});

const component: AdminComponent = {
  id: "component-1",
  name: "Gate hinge",
  description: "Heavy duty hinge",
  partNumber: "HINGE-1",
  currentQuantity: 8,
  minimumStockLevel: 3,
  photoPath: null,
  isActive: true,
};

const adminUser: AdminUser = {
  id: "admin-1",
  username: "admin",
  role: "ADMIN",
  isActive: true,
  passwordChangeRequired: false,
  createdAt: "2026-03-20T10:00:00.000Z",
  updatedAt: "2026-03-20T10:00:00.000Z",
};

const engineerUser: AdminUser = {
  ...adminUser,
  id: "engineer-1",
  username: "engineer",
  role: "ENGINEER",
};

const actorlessAuditPage = {
  records: [
    {
      id: "audit-1",
      userId: null,
      usernameSnapshot: null,
      action: "USER_UPDATED",
      entityType: "user",
      entityId: "engineer-1",
      details: { changedFields: ["role"] },
      createdAt: "2026-03-20T10:00:00.000Z",
    },
  ],
  total: 26,
  limit: 25,
  offset: 0,
};

const onSessionExpired = vi.fn();
const onInventoryChanged = vi.fn(async () => {});
const onCurrentUserUpdated = vi.fn();

function renderPanel() {
  return render(
    <AdminPanel
      csrfToken="csrf-test"
      currentUser={{
        id: adminUser.id,
        username: adminUser.username,
        role: "ADMIN",
      }}
      onSessionExpired={onSessionExpired}
      onInventoryChanged={onInventoryChanged}
      onCurrentUserUpdated={onCurrentUserUpdated}
    />,
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(fetchAdminComponents).mockResolvedValue([component]);
  vi.mocked(fetchAdminUsers).mockResolvedValue([adminUser, engineerUser]);
  vi.mocked(createAdminComponent).mockResolvedValue(component);
  vi.mocked(updateAdminComponent).mockResolvedValue(component);
  vi.mocked(createAdminUser).mockResolvedValue(engineerUser);
  vi.mocked(updateAdminUser).mockResolvedValue(engineerUser);
  vi.mocked(uploadAdminComponentPhoto).mockResolvedValue(component);
  vi.mocked(fetchAuditLogs).mockResolvedValue(actorlessAuditPage);
  vi.stubGlobal(
    "confirm",
    vi.fn(() => true),
  );
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("Admin panel", () => {
  it("edits component definitions without exposing current quantity as an editable field", async () => {
    const user = userEvent.setup();
    renderPanel();

    expect(await screen.findByText("Gate hinge")).toBeInTheDocument();
    const componentRow = screen.getByRole("row", { name: /Gate hinge/ });
    expect(within(componentRow).getByText("8")).toBeInTheDocument();
    await user.click(
      within(componentRow).getByRole("button", { name: "Edit" }),
    );

    expect(screen.getByText(/Current quantity/)).toBeInTheDocument();
    expect(screen.queryByLabelText("Current quantity")).toBeNull();
    const minimum = screen.getByLabelText("Minimum stock level");
    await user.clear(minimum);
    await user.type(minimum, "5");
    await user.click(screen.getByRole("button", { name: "Save changes" }));

    await waitFor(() =>
      expect(updateAdminComponent).toHaveBeenCalledWith(
        component.id,
        {
          name: component.name,
          description: component.description,
          partNumber: component.partNumber,
          minimumStockLevel: 5,
        },
        "csrf-test",
      ),
    );
    expect(onInventoryChanged).toHaveBeenCalledOnce();
  });

  it("creates a component with no stock quantity field", async () => {
    const user = userEvent.setup();
    renderPanel();
    await screen.findByText("Gate hinge");
    await user.click(screen.getByRole("button", { name: "Add component" }));
    await user.type(screen.getByLabelText("Name"), "New latch");
    await user.type(screen.getByLabelText("Description"), "Replacement latch");
    await user.click(screen.getByRole("button", { name: "Create component" }));

    await waitFor(() =>
      expect(createAdminComponent).toHaveBeenCalledWith(
        {
          name: "New latch",
          description: "Replacement latch",
          partNumber: null,
          minimumStockLevel: 0,
        },
        "csrf-test",
      ),
    );
    expect(screen.queryByLabelText("Current quantity")).toBeNull();
  });

  it("archives components without deleting their definitions", async () => {
    const user = userEvent.setup();
    renderPanel();
    const row = await screen.findByRole("row", { name: /Gate hinge/ });
    await user.click(within(row).getByRole("button", { name: "Archive" }));

    await waitFor(() =>
      expect(updateAdminComponent).toHaveBeenCalledWith(
        component.id,
        { isActive: false },
        "csrf-test",
      ),
    );
    expect(fetchAdminComponents).toHaveBeenCalled();
  });

  it("uploads a supported component photo through the protected photo API", async () => {
    const user = userEvent.setup();
    renderPanel();
    const row = await screen.findByRole("row", { name: /Gate hinge/ });
    await user.click(within(row).getByRole("button", { name: "Edit" }));
    const file = new File(
      [Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])],
      "hinge.png",
      { type: "image/png" },
    );
    await user.upload(screen.getByLabelText(/JPEG, PNG, or WebP/), file);
    await user.click(
      screen.getByRole("button", { name: "Upload or replace photo" }),
    );

    await waitFor(() =>
      expect(uploadAdminComponentPhoto).toHaveBeenCalledWith(
        component.id,
        file,
        "csrf-test",
      ),
    );
  });

  it("creates Engineer accounts without displaying stored credentials", async () => {
    const user = userEvent.setup();
    renderPanel();
    await screen.findByText("Gate hinge");
    await user.click(screen.getByRole("button", { name: "Users" }));
    await screen.findByText("engineer");
    await user.click(screen.getByRole("button", { name: "Add user" }));
    await user.type(screen.getByLabelText("Username"), "new-engineer");
    await user.type(
      screen.getByLabelText("Initial password"),
      "a secure password",
    );
    await user.click(screen.getByRole("button", { name: "Create account" }));

    await waitFor(() =>
      expect(createAdminUser).toHaveBeenCalledWith(
        {
          username: "new-engineer",
          password: "a secure password",
          role: "ENGINEER",
        },
        "csrf-test",
      ),
    );
    expect(screen.queryByText(/password_hash/i)).toBeNull();
  });

  it("prevents demoting the last active Admin in the interface", async () => {
    vi.mocked(fetchAdminUsers).mockResolvedValue([adminUser]);
    const user = userEvent.setup();
    renderPanel();
    await screen.findByText("Gate hinge");
    await user.click(screen.getByRole("button", { name: "Users" }));
    const row = await screen.findByRole("row", { name: /admin/ });
    await user.click(within(row).getByRole("button", { name: "Edit" }));
    await user.selectOptions(screen.getByLabelText("Role"), "ENGINEER");

    expect(
      screen.getByText(
        "The last active administrator cannot be deactivated or demoted.",
      ),
    ).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Save user" })).toBeDisabled();
    expect(updateAdminUser).not.toHaveBeenCalled();
  });

  it("updates a user's role and active state through the existing admin API", async () => {
    const user = userEvent.setup();
    renderPanel();
    await screen.findByText("Gate hinge");
    await user.click(screen.getByRole("button", { name: "Users" }));
    const row = await screen.findByRole("row", { name: /engineer/ });
    await user.click(within(row).getByRole("button", { name: "Edit" }));
    await user.selectOptions(screen.getByLabelText("Role"), "ADMIN");
    await user.click(screen.getByLabelText("Account active"));
    await user.click(screen.getByRole("button", { name: "Save user" }));

    await waitFor(() =>
      expect(updateAdminUser).toHaveBeenCalledWith(
        engineerUser.id,
        {
          username: engineerUser.username,
          role: "ADMIN",
          isActive: false,
        },
        "csrf-test",
      ),
    );
  });

  it("shows audit snapshots and paginates through server-provided pages", async () => {
    const user = userEvent.setup();
    renderPanel();
    await screen.findByText("Gate hinge");
    await user.click(screen.getByRole("button", { name: "Audit logs" }));

    expect(
      await screen.findByText("Unavailable (legacy record)"),
    ).toBeInTheDocument();
    expect(screen.getByText("Page 1 of 2")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Next" }));

    await waitFor(() =>
      expect(fetchAuditLogs).toHaveBeenLastCalledWith(
        25,
        25,
        expect.anything(),
      ),
    );
    expect(await screen.findByText("Page 2 of 2")).toBeInTheDocument();
  });

  it("returns to sign-in when an Admin request reports an expired session", async () => {
    vi.mocked(fetchAuditLogs).mockRejectedValue(
      new AdminApiError("Login required", 401, "AUTHENTICATION_REQUIRED"),
    );
    const user = userEvent.setup();
    renderPanel();
    await screen.findByText("Gate hinge");
    await user.click(screen.getByRole("button", { name: "Audit logs" }));

    await waitFor(() => expect(onSessionExpired).toHaveBeenCalledOnce());
  });
});
