import { useCallback, useEffect, useState } from "react";
import { api, send } from "../lib";
import type { Notify } from "./Admin";
import { Card, Dialog, EmptyState, Icon, timeAgo } from "./ui";

export type Account = {
  id: string;
  name: string;
  email: string;
  role: "Admin" | "Customer";
  disabled: boolean;
  createdAt: string | null;
  lastLogin: string | null;
  /** The signed-in administrator. */
  you: boolean;
  /** Set by the hosting settings (ZOUBA_ADMIN_EMAIL); access can only change there. */
  managed: boolean;
  /** Has signed in with Google at least once. */
  google: boolean;
};

const roleLabel = (r: string) => (r === "Admin" ? "Administrator" : "Customer");
const minPassword = (r: string) => (r === "Admin" ? 14 : 12);
const initials = (name: string) =>
  name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0].toUpperCase())
    .join("") || "?";

type Editing = { mode: "new" } | { mode: "edit" | "password"; account: Account };

/** Studio → Users: every account that can sign in, with role, status and password tools. */
export function UsersPage({ notify }: { notify: Notify }) {
  const [list, setList] = useState<Account[] | null>(null);
  const [error, setError] = useState("");
  const [q, setQ] = useState("");
  const [role, setRole] = useState("all");
  const [editing, setEditing] = useState<Editing | null>(null);
  const load = useCallback(
    () =>
      api<Account[]>("/admin/users")
        .then(setList)
        .catch((e) => setError(e.message)),
    [],
  );
  useEffect(() => {
    void load();
  }, [load]);
  if (error)
    return (
      <EmptyState icon="alert" title="Users could not be loaded">
        <p>{error}</p>
      </EmptyState>
    );
  if (!list) return <div className="ad-spinner" aria-label="Loading" />;
  const term = q.trim().toLowerCase();
  const shown = list.filter(
    (u) =>
      (role === "all" || (role === "off" ? u.disabled : u.role === role)) &&
      (!term || (u.name + " " + u.email).toLowerCase().includes(term)),
  );
  const admins = list.filter((u) => u.role === "Admin" && !u.disabled).length;
  const done = (message: string) => {
    setEditing(null);
    notify(message);
    void load();
  };
  return (
    <div className="ad-stack">
      <Card pad={false}>
        <div className="ad-toolbar">
          <p className="ad-muted">
            {list.length} account{list.length === 1 ? "" : "s"} · {admins} active administrator
            {admins === 1 ? "" : "s"}
          </p>
          <div className="ad-row">
            <select className="ad-select" aria-label="Show" value={role} onChange={(e) => setRole(e.target.value)}>
              <option value="all">All accounts</option>
              <option value="Admin">Administrators</option>
              <option value="Customer">Customers</option>
              <option value="off">Turned off</option>
            </select>
            <label className="ad-input-icon">
              <Icon name="search" size={16} />
              <input
                type="search"
                placeholder="Search name or email"
                aria-label="Search users"
                value={q}
                onChange={(e) => setQ(e.target.value)}
              />
            </label>
            <button className="ad-btn primary" onClick={() => setEditing({ mode: "new" })}>
              <Icon name="plus" size={16} /> Add user
            </button>
          </div>
        </div>
        {shown.length ? (
          <div className="ad-table-wrap">
            <table className="ad-table">
              <thead>
                <tr>
                  <th>User</th>
                  <th>Role</th>
                  <th>Status</th>
                  <th>Last sign-in</th>
                  <th className="r">Actions</th>
                </tr>
              </thead>
              <tbody>
                {shown.map((u) => (
                  <tr key={u.id}>
                    <td data-label="User">
                      <span className="ad-cell-product">
                        <span className="ad-avatar sm" aria-hidden="true">
                          {initials(u.name)}
                        </span>
                        <span>
                          <b className="ad-strong">{u.name}</b> {u.you && <span className="ad-pill muted">You</span>}
                          <small className="ad-sub">
                            {u.email}
                            {u.google && " · Google"}
                          </small>
                        </span>
                      </span>
                    </td>
                    <td data-label="Role">
                      <span className={"ad-pill " + (u.role === "Admin" ? "accent" : "outline")}>{roleLabel(u.role)}</span>
                      {u.managed && <small className="ad-sub">Set in hosting settings</small>}
                    </td>
                    <td data-label="Status">
                      <span className={"ad-pill " + (u.disabled ? "bad" : "good")}>{u.disabled ? "Turned off" : "Active"}</span>
                    </td>
                    <td data-label="Last sign-in">
                      {u.lastLogin ? timeAgo(u.lastLogin) : <span className="ad-muted">Never</span>}
                    </td>
                    <td data-label="Actions" className="r">
                      <div className="ad-row end">
                        <button className="ad-btn sm" onClick={() => setEditing({ mode: "edit", account: u })}>
                          Edit
                        </button>
                        {!u.managed && (
                          <button className="ad-btn sm ghost" onClick={() => setEditing({ mode: "password", account: u })}>
                            Set password
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <EmptyState icon="users" title="No users match">
            <p>Try a different search or filter.</p>
          </EmptyState>
        )}
      </Card>
      <p className="ad-note">
        Administrators can open Studio and change everything in it. Customers can only shop and see their own orders.
        Changing a role, turning an account off or setting a new password signs that person out everywhere.
        {" "}You can&apos;t change your own role or turn off your own account.
      </p>
      <GoogleSignInSettings notify={notify} />
      {editing?.mode === "new" && <NewUser onClose={() => setEditing(null)} onDone={done} />}
      {editing?.mode === "edit" && (
        <EditUser account={editing.account} onClose={() => setEditing(null)} onDone={done} />
      )}
      {editing?.mode === "password" && (
        <SetPassword account={editing.account} onClose={() => setEditing(null)} onDone={done} />
      )}
    </div>
  );
}

function useSubmit(onDone: (m: string) => void) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const run = async (work: () => Promise<string>) => {
    setBusy(true);
    setError("");
    try {
      onDone(await work());
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  return { busy, error, run };
}

function ErrorLine({ error }: { error: string }) {
  return error ? (
    <p className="ad-inline-error" role="alert">
      {error}
    </p>
  ) : null;
}

function NewUser({ onClose, onDone }: { onClose: () => void; onDone: (m: string) => void }) {
  const [role, setRole] = useState<Account["role"]>("Admin");
  const { busy, error, run } = useSubmit(onDone);
  return (
    <Dialog title="Add user" onClose={onClose}>
      <form
        className="ad-stack"
        onSubmit={(e) => {
          e.preventDefault();
          const d = new FormData(e.currentTarget);
          void run(async () => {
            const u = await api<Account>(
              "/admin/users",
              send("POST", {
                name: String(d.get("name") || ""),
                email: String(d.get("email") || ""),
                role,
                password: String(d.get("password") || ""),
              }),
            );
            return `${u.name} can now sign in as ${roleLabel(u.role).toLowerCase()}.`;
          });
        }}
      >
        <label className="ad-field">
          <span>Name</span>
          <input name="name" required maxLength={100} autoComplete="off" />
        </label>
        <label className="ad-field">
          <span>Email</span>
          <input name="email" type="email" required maxLength={254} autoComplete="off" />
        </label>
        <label className="ad-field">
          <span>Role</span>
          <select className="ad-select" value={role} onChange={(e) => setRole(e.target.value as Account["role"])}>
            <option value="Admin">Administrator: full access to Studio</option>
            <option value="Customer">Customer: shopping and own orders only</option>
          </select>
        </label>
        <label className="ad-field">
          <span>Temporary password</span>
          <input name="password" type="password" required minLength={minPassword(role)} maxLength={128} autoComplete="new-password" />
          <small>
            At least {minPassword(role)} characters. Share it privately; they sign in at your store's Account page.
          </small>
        </label>
        <ErrorLine error={error} />
        <div className="ad-row end">
          <button type="button" className="ad-btn" onClick={onClose}>
            Cancel
          </button>
          <button className="ad-btn primary" disabled={busy}>
            {busy ? "Adding…" : "Add user"}
          </button>
        </div>
      </form>
    </Dialog>
  );
}

function EditUser({ account, onClose, onDone }: { account: Account; onClose: () => void; onDone: (m: string) => void }) {
  const [name, setName] = useState(account.name);
  const [role, setRole] = useState(account.role);
  const [active, setActive] = useState(!account.disabled);
  const { busy, error, run } = useSubmit(onDone);
  // The server enforces these too; here they just explain why a control is locked.
  const locked = account.you
    ? "You can't change your own role or turn off your own account."
    : account.managed
      ? "This administrator is set in the hosting settings (ZOUBA_ADMIN_EMAIL), so its role and status can only change there."
      : "";
  return (
    <Dialog title={`Edit ${account.name}`} onClose={onClose}>
      <form
        className="ad-stack"
        onSubmit={(e) => {
          e.preventDefault();
          void run(async () => {
            await api<Account>(
              "/admin/users/" + account.id,
              send("PUT", { name: name.trim(), role, disabled: !active }),
            );
            return `${name.trim()} updated.`;
          });
        }}
      >
        <p className="ad-muted">{account.email}</p>
        <label className="ad-field">
          <span>Name</span>
          <input value={name} required maxLength={100} onChange={(e) => setName(e.target.value)} />
        </label>
        <label className="ad-field">
          <span>Role</span>
          <select
            className="ad-select"
            value={role}
            disabled={!!locked}
            onChange={(e) => setRole(e.target.value as Account["role"])}
          >
            <option value="Admin">Administrator</option>
            <option value="Customer">Customer</option>
          </select>
        </label>
        <label className="ad-toggle">
          <input type="checkbox" role="switch" checked={active} disabled={!!locked} onChange={(e) => setActive(e.target.checked)} />
          <span className="ad-switch" aria-hidden="true" />
          <span>
            <b>Account is active</b>
            <small>Turned off, the account can't sign in. Its orders stay in Studio.</small>
          </span>
        </label>
        {locked && <p className="ad-note">{locked}</p>}
        {role === "Admin" && account.role !== "Admin" && (
          <p className="ad-note">
            Administrators need a password of 14+ characters. If theirs is shorter, set a new one after saving.
          </p>
        )}
        <ErrorLine error={error} />
        <div className="ad-row end">
          <button type="button" className="ad-btn" onClick={onClose}>
            Cancel
          </button>
          <button className="ad-btn primary" disabled={busy || !name.trim()}>
            {busy ? "Saving…" : "Save"}
          </button>
        </div>
      </form>
    </Dialog>
  );
}

function SetPassword({ account, onClose, onDone }: { account: Account; onClose: () => void; onDone: (m: string) => void }) {
  const { busy, error, run } = useSubmit(onDone);
  const min = minPassword(account.role);
  return (
    <Dialog title={`New password for ${account.name}`} onClose={onClose}>
      <form
        className="ad-stack"
        onSubmit={(e) => {
          e.preventDefault();
          const d = new FormData(e.currentTarget);
          const password = String(d.get("password") || "");
          void run(async () => {
            if (password !== String(d.get("confirm") || "")) throw Error("The two passwords don't match.");
            await api("/admin/users/" + account.id + "/password", send("PUT", { password }));
            return `New password set for ${account.name}.${account.you ? "" : " They have been signed out."}`;
          });
        }}
      >
        <p className="ad-muted">{account.email}</p>
        <label className="ad-field">
          <span>New password</span>
          <input name="password" type="password" required minLength={min} maxLength={128} autoComplete="new-password" />
          <small>At least {min} characters. Share it privately.</small>
        </label>
        <label className="ad-field">
          <span>Repeat the new password</span>
          <input name="confirm" type="password" required minLength={min} maxLength={128} autoComplete="new-password" />
        </label>
        <ErrorLine error={error} />
        <div className="ad-row end">
          <button type="button" className="ad-btn" onClick={onClose}>
            Cancel
          </button>
          <button className="ad-btn primary" disabled={busy}>
            {busy ? "Saving…" : "Set password"}
          </button>
        </div>
      </form>
    </Dialog>
  );
}

/** Studio → Users: the Google OAuth client ID that turns on "Continue with Google". */
function GoogleSignInSettings({ notify }: { notify: Notify }) {
  const [value, setValue] = useState<string | null>(null);
  const [saved, setSaved] = useState("");
  const { busy, error, run } = useSubmit(notify);
  useEffect(() => {
    api<{ googleClientId: string }>("/admin/sign-in")
      .then((c) => {
        setValue(c.googleClientId);
        setSaved(c.googleClientId);
      })
      .catch(() => setValue(""));
  }, []);
  if (value === null) return null;
  const origin = location.origin;
  return (
    <Card title="Sign in with Google">
      <form
        className="ad-stack"
        onSubmit={(e) => {
          e.preventDefault();
          void run(async () => {
            const r = await api<{ googleClientId: string }>(
              "/admin/sign-in",
              send("PUT", { googleClientId: value.trim() }),
            );
            setSaved(r.googleClientId);
            return r.googleClientId
              ? "Google sign-in is on. Shoppers see “Continue with Google” on the sign-in page."
              : "Google sign-in is off.";
          });
        }}
      >
        <p className="ad-muted">
          Lets anyone sign in or create an account with their Google (Gmail) account. Someone who already has an
          account with the same email is signed in to that account. New people become customers.
        </p>
        <ol className="ad-note" style={{ paddingLeft: 20, margin: 0, listStyle: "decimal", display: "grid", gap: 4 }}>
          <li>
            In Google Cloud Console → APIs &amp; Services → Credentials, create an <b>OAuth client ID</b> of type{" "}
            <b>Web application</b>. Set up the OAuth consent screen first if asked (External, app name ZOUBA).
          </li>
          <li>
            Under <b>Authorised JavaScript origins</b> add <code>{origin}</code>
            {origin === "https://zouba.in" && (
              <>
                {" "}and <code>https://www.zouba.in</code>
              </>
            )}
            . No redirect URI is needed.
          </li>
          <li>Copy the client ID here and save. Leave it blank to turn Google sign-in off.</li>
        </ol>
        <label className="ad-field">
          <span>Google client ID</span>
          <input
            className="ad-mono"
            value={value}
            placeholder="1234567890-abc123.apps.googleusercontent.com"
            onChange={(e) => setValue(e.target.value)}
          />
          <small>{saved ? "On: shoppers see “Continue with Google”." : "Off."}</small>
        </label>
        <ErrorLine error={error} />
        <div className="ad-row end">
          <button className="ad-btn primary" disabled={busy || value.trim() === saved}>
            {busy ? "Saving…" : "Save"}
          </button>
        </div>
      </form>
    </Card>
  );
}
