"use client";

import { KeyRound, LogOut, UserPlus, X } from "lucide-react";
import { useEffect, useState } from "react";
import {
  changePassword,
  createAccount,
  fetchUsers,
  logout,
  updateAccount,
  type AccountInfo,
  type CurrentUser,
} from "@/lib/comment-studio/client";
import { WhaleBuddy } from "./OceanArt";
import styles from "./CommentStudio.module.css";

type Props = { open: boolean; onClose: () => void; user: CurrentUser };

const dateText = (iso: string | null) => {
  if (!iso) return "还没登录过";
  const d = new Date(iso);
  return `${d.getMonth() + 1} 月 ${d.getDate()} 日登录`;
};

export function AccountDrawer({ open, onClose, user }: Props) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  return (
    <div className={`${styles.drawerRoot} ${open ? styles.drawerOpen : ""}`} aria-hidden={!open}>
      <div className={styles.drawerShade} onClick={onClose} />
      <aside className={styles.drawer} role="dialog" aria-modal="true" aria-label="账号">
        <header className={styles.drawerHead}>
          <WhaleBuddy className={styles.drawerIcon} />
          <div>
            <h2>{user.displayName}</h2>
            <p>
              账号 {user.username} · {user.role === "admin" ? "管理员" : "老师"}
            </p>
          </div>
          <button type="button" className={styles.iconButton} onClick={onClose} aria-label="关闭">
            <X size={20} />
          </button>
        </header>
        <div className={styles.drawerBody}>
          <OwnPassword />
          {user.role === "admin" && open ? <AdminUsers me={user} /> : null}
          <button
            type="button"
            className={styles.ghostButton}
            onClick={async () => {
              await logout().catch(() => undefined);
              window.location.href = "/login";
            }}
          >
            <LogOut size={16} aria-hidden="true" /> 退出登录
          </button>
        </div>
      </aside>
    </div>
  );
}

function OwnPassword() {
  const [oldPassword, setOld] = useState("");
  const [newPassword, setNew] = useState("");
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  return (
    <form
      className={styles.accountCard}
      onSubmit={async (e) => {
        e.preventDefault();
        setBusy(true);
        setMessage(null);
        try {
          await changePassword(oldPassword, newPassword);
          setMessage({ ok: true, text: "密码改好了，请用新密码重新登录。" });
          window.setTimeout(() => (window.location.href = "/login"), 1500);
        } catch (error) {
          setMessage({ ok: false, text: (error as Error).message });
        } finally {
          setBusy(false);
        }
      }}
    >
      <h3>
        <KeyRound size={16} aria-hidden="true" /> 修改我的密码
      </h3>
      <div className={styles.accountGrid}>
        <input className={styles.input} type="password" placeholder="原密码" value={oldPassword} onChange={(e) => setOld(e.target.value)} autoComplete="current-password" required />
        <input className={styles.input} type="password" placeholder="新密码（至少 6 位）" value={newPassword} onChange={(e) => setNew(e.target.value)} autoComplete="new-password" minLength={6} required />
      </div>
      {message ? <p className={message.ok ? styles.okText : styles.errorText}>{message.text}</p> : null}
      <button type="submit" className={styles.primaryButton} disabled={busy}>
        改密码
      </button>
    </form>
  );
}

function AdminUsers({ me }: { me: CurrentUser }) {
  const [users, setUsers] = useState<AccountInfo[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [form, setForm] = useState({ username: "", displayName: "", password: "" });
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    fetchUsers().then(setUsers).catch((e) => setError((e as Error).message));
  }, []);

  const replace = (u: AccountInfo) => setUsers((prev) => (prev ?? []).map((x) => (x.id === u.id ? u : x)));

  const act = async (task: () => Promise<void>) => {
    setError(null);
    setNotice(null);
    try {
      await task();
    } catch (e) {
      setError((e as Error).message);
    }
  };

  return (
    <section className={styles.accountCard}>
      <h3>
        <UserPlus size={16} aria-hidden="true" /> 老师账号（只有管理员能看到）
      </h3>
      <p className={styles.accountNote}>每位老师的评语库和存档互相看不到。账号和初始密码开好后告诉老师，让他们登录后自己改密码。</p>
      <form
        className={styles.accountGrid}
        onSubmit={(e) => {
          e.preventDefault();
          void act(async () => {
            const created = await createAccount(form);
            setUsers((prev) => [...(prev ?? []), created]);
            setNotice(`已开好账号：${created.username}`);
            setForm({ username: "", displayName: "", password: "" });
          });
        }}
      >
        <input className={styles.input} placeholder="登录账号，如 wanglaoshi" value={form.username} onChange={(e) => setForm({ ...form, username: e.target.value })} required />
        <input className={styles.input} placeholder="显示名字，如 王老师" value={form.displayName} onChange={(e) => setForm({ ...form, displayName: e.target.value })} />
        <input className={styles.input} placeholder="初始密码（至少 6 位）" value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} minLength={6} required />
        <button type="submit" className={styles.primaryButton}>
          开账号
        </button>
      </form>
      {notice ? <p className={styles.okText}>{notice}</p> : null}
      {error ? <p className={styles.errorText}>{error}</p> : null}
      <ul className={styles.userList}>
        {(users ?? []).map((u) => (
          <li key={u.id} className={u.disabled ? styles.userDisabled : ""}>
            <div>
              <strong>{u.displayName}</strong>
              <span>
                {u.username} · {u.role === "admin" ? "管理员" : "老师"} · {u.disabled ? "已停用" : dateText(u.lastLoginAt)}
              </span>
            </div>
            <button
              type="button"
              className={styles.textButton}
              onClick={() => {
                const password = window.prompt(`给 ${u.displayName} 设一个新密码（至少 6 位）：`);
                if (!password) return;
                void act(async () => {
                  replace(await updateAccount(u.id, { password }));
                  setNotice(`${u.displayName} 的密码已重置，记得告诉他/她。`);
                });
              }}
            >
              重置密码
            </button>
            {u.id !== me.id ? (
              <button
                type="button"
                className={styles.textButton}
                onClick={() => {
                  if (!u.disabled && !window.confirm(`停用 ${u.displayName} 的账号？停用后不能登录，存档和评语库会保留。`)) return;
                  void act(async () => replace(await updateAccount(u.id, { disabled: !u.disabled })));
                }}
              >
                {u.disabled ? "恢复" : "停用"}
              </button>
            ) : null}
          </li>
        ))}
      </ul>
    </section>
  );
}
