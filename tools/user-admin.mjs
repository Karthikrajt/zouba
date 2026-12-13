/**
 * Studio user management: list accounts, add one, change name or role, turn an account
 * off or on, and set a new password. Every change that affects access signs the account out.
 *
 * Safeguards: an administrator can't take away their own access, the store always keeps at
 * least one active administrator, and the administrator set in the hosting settings
 * (ZOUBA_BOOTSTRAP_ADMIN) is managed there, not here.
 */
import { randomBytes, randomUUID } from "node:crypto";
import { googleClientIdRe } from "./google-auth.mjs";

export const ROLES = ["Admin", "Customer"];
const emailRe = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
/** Administrators need longer passwords than shoppers. */
export const minPassword = (role) => (role === "Admin" ? 14 : 12);

/** Adds the columns user management needs to a database made before it existed. */
export function migrateUsers(db) {
  const have = new Set(db.prepare("PRAGMA table_info(users)").all().map((c) => c.name));
  if (!have.has("disabled")) db.exec("ALTER TABLE users ADD COLUMN disabled INTEGER NOT NULL DEFAULT 0");
  if (!have.has("created_at")) db.exec("ALTER TABLE users ADD COLUMN created_at TEXT");
  if (!have.has("last_login")) db.exec("ALTER TABLE users ADD COLUMN last_login TEXT");
  // Google's permanent account id, once someone has signed in with Google.
  if (!have.has("google_sub")) db.exec("ALTER TABLE users ADD COLUMN google_sub TEXT");
  db.exec("CREATE TABLE IF NOT EXISTS sign_in(id INTEGER PRIMARY KEY,data TEXT NOT NULL)");
  db.exec(
    "CREATE TABLE IF NOT EXISTS user_audit(id INTEGER PRIMARY KEY,actor TEXT NOT NULL,target TEXT NOT NULL,event TEXT NOT NULL,created_at TEXT NOT NULL)",
  );
}

/** Inserts an account; returns its id. */
export function insertUser(db, hash, { email, name, password, role }) {
  const id = randomUUID(),
    salt = randomBytes(16).toString("hex");
  db.prepare(
    "INSERT INTO users(id,email,name,hash,salt,role,disabled,created_at) VALUES(?,?,?,?,?,?,0,?)",
  ).run(id, email, name, hash(password, salt), salt, role, new Date().toISOString());
  return id;
}

export function createUserAdmin(db, hash, { managedEmail = "" } = {}) {
  const managed = (email) => !!managedEmail && email === managedEmail;
  const audit = (actor, target, event) =>
    db
      .prepare("INSERT INTO user_audit(actor,target,event,created_at) VALUES(?,?,?,?)")
      .run(actor, target, event, new Date().toISOString());
  const activeAdmins = () =>
    db.prepare("SELECT count(*) n FROM users WHERE role='Admin' AND disabled=0").get().n;
  // Never hashes, salts or sessions.
  const view = (u, me) => ({
    id: u.id,
    name: u.name,
    email: u.email,
    role: u.role,
    disabled: !!u.disabled,
    createdAt: u.created_at || null,
    lastLogin: u.last_login || null,
    you: u.id === me.id,
    managed: managed(u.email),
    google: !!u.google_sub,
  });
  const find = (id) => db.prepare("SELECT * FROM users WHERE id=?").get(id);
  const checkPassword = (password, role) => {
    if (typeof password !== "string" || password.length < minPassword(role) || password.length > 128)
      return `The password needs ${minPassword(role)} to 128 characters.`;
    return "";
  };

  const signInConfig = () => {
    const row = db.prepare("SELECT data FROM sign_in WHERE id=1").get();
    return { googleClientId: "", ...(row ? JSON.parse(row.data) : {}) };
  };

  /**
   * Finds or creates the account for a verified Google profile.
   * Returns { user } or { error: [status, message] }.
   */
  function googleAccount({ sub, email, name }) {
    let u = db.prepare("SELECT * FROM users WHERE google_sub=?").get(sub);
    if (!u) {
      u = db.prepare("SELECT * FROM users WHERE email=?").get(email);
      // The address now belongs to a different Google account than the one linked before.
      if (u?.google_sub && u.google_sub !== sub)
        return { error: [401, "This email is linked to a different Google account."] };
      if (u) db.prepare("UPDATE users SET google_sub=? WHERE id=?").run(sub, u.id);
      else {
        // Google accounts get a random password nobody knows; they sign in with Google.
        const id = insertUser(db, hash, { email, name, password: randomBytes(32).toString("hex"), role: "Customer" });
        db.prepare("UPDATE users SET google_sub=? WHERE id=?").run(sub, id);
        audit(id, id, "user_created_google");
      }
      u = db.prepare("SELECT * FROM users WHERE google_sub=?").get(sub);
    }
    if (u.disabled) return { error: [403, "This account has been turned off. Please contact the store."] };
    return { user: u };
  }

  /** Returns true when it answered the request. `user` is a signed-in administrator. */
  function handle({ p, method, body, user, token, reply, fail }) {
    if (p === "/admin/sign-in" && method === "GET") return reply(200, signInConfig()), true;
    if (p === "/admin/sign-in" && method === "PUT") {
      const googleClientId = String(body.googleClientId ?? "").trim();
      if (googleClientId && !googleClientIdRe.test(googleClientId))
        return fail(400, "The client ID looks like 1234567890-abc123.apps.googleusercontent.com."), true;
      const next = { ...signInConfig(), googleClientId };
      db.prepare("INSERT INTO sign_in VALUES(1,?) ON CONFLICT(id) DO UPDATE SET data=excluded.data").run(JSON.stringify(next));
      audit(user.id, "store", googleClientId ? "google_sign_in_set" : "google_sign_in_off");
      return reply(200, next), true;
    }
    if (p === "/admin/users" && method === "GET")
      return (
        reply(
          200,
          db
            .prepare("SELECT * FROM users ORDER BY role='Admin' DESC, created_at DESC, email")
            .all()
            .map((u) => view(u, user)),
        ),
        true
      );
    if (p === "/admin/users" && method === "POST") {
      const email = String(body.email || "").trim().toLowerCase(),
        name = String(body.name || "").trim(),
        role = body.role;
      if (!emailRe.test(email) || email.length > 254) return fail(400, "Enter a valid email address."), true;
      if (name.length < 1 || name.length > 100) return fail(400, "Enter a name of up to 100 characters."), true;
      if (!ROLES.includes(role)) return fail(400, "Choose Administrator or Customer."), true;
      const bad = checkPassword(body.password, role);
      if (bad) return fail(400, bad), true;
      if (db.prepare("SELECT id FROM users WHERE email=?").get(email))
        return fail(409, "An account with that email already exists."), true;
      const id = insertUser(db, hash, { email, name, password: body.password, role });
      audit(user.id, id, "user_created_" + role.toLowerCase());
      return reply(200, view(find(id), user)), true;
    }
    const m = p.match(/^\/admin\/users\/([0-9a-f-]{36})(\/password)?$/);
    if (!m || method !== "PUT") return false;
    const target = find(m[1]);
    if (!target) return fail(404, "Account not found."), true;
    const signOut = () =>
      db.prepare("DELETE FROM sessions WHERE user_id=? AND token<>?").run(target.id, token || "");

    if (m[2]) {
      const bad = checkPassword(body.password, target.role);
      if (bad) return fail(400, bad), true;
      if (managed(target.email))
        return fail(400, "This administrator's password is set in the hosting settings (ZOUBA_ADMIN_PASSWORD)."), true;
      const salt = randomBytes(16).toString("hex");
      db.prepare("UPDATE users SET hash=?,salt=? WHERE id=?").run(hash(body.password, salt), salt, target.id);
      signOut();
      audit(user.id, target.id, "user_password_set");
      return reply(200, view(find(target.id), user)), true;
    }

    const name = body.name === undefined ? target.name : String(body.name).trim();
    const role = body.role === undefined ? target.role : body.role;
    const disabled = body.disabled === undefined ? !!target.disabled : body.disabled;
    if (name.length < 1 || name.length > 100) return fail(400, "Enter a name of up to 100 characters."), true;
    if (!ROLES.includes(role)) return fail(400, "Choose Administrator or Customer."), true;
    if (typeof disabled !== "boolean") return fail(400, "Choose whether the account is on or off."), true;
    const accessChanged = role !== target.role || disabled !== !!target.disabled;
    if (accessChanged && target.id === user.id)
      return fail(400, "You can't change your own role or turn off your own account."), true;
    if (accessChanged && managed(target.email))
      return fail(400, "This administrator is set in the hosting settings (ZOUBA_ADMIN_EMAIL) and can't be changed here."), true;
    const wasActiveAdmin = target.role === "Admin" && !target.disabled;
    if (wasActiveAdmin && (role !== "Admin" || disabled) && activeAdmins() <= 1)
      return fail(400, "The store needs at least one active administrator."), true;
    db.prepare("UPDATE users SET name=?,role=?,disabled=? WHERE id=?").run(name, role, disabled ? 1 : 0, target.id);
    if (accessChanged) {
      signOut();
      if (role !== target.role) audit(user.id, target.id, "user_role_" + role.toLowerCase());
      if (disabled !== !!target.disabled) audit(user.id, target.id, disabled ? "user_disabled" : "user_enabled");
    } else if (name !== target.name) audit(user.id, target.id, "user_renamed");
    return reply(200, view(find(target.id), user)), true;
  }
  return { handle, signInConfig, googleAccount };
}
