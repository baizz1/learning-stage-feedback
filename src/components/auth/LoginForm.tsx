"use client";

import { LogIn } from "lucide-react";
import { useState } from "react";
import { WaveFooter, WhaleBuddy } from "@/components/comment-studio/OceanArt";
import styles from "@/components/comment-studio/CommentStudio.module.css";

export function LoginForm({ next }: { next: string }) {
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ username, password }),
      });
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) throw new Error(data.error || "登录失败，请稍后再试。");
      window.location.href = next;
    } catch (e) {
      setError((e as Error).message === "Failed to fetch" ? "连接服务器失败，请检查网络。" : (e as Error).message);
      setBusy(false);
    }
  };

  return (
    <div className={styles.page}>
      <main className={styles.landing}>
        <form className={styles.loginCard} onSubmit={submit}>
          <WhaleBuddy className={styles.setupWhale} />
          <h1>学情评语</h1>
          <p className={styles.loginHint}>用管理员给你开的账号登录</p>
          <label className={styles.field}>
            <span className={styles.fieldLabel}>账号</span>
            <input
              className={styles.input}
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              autoComplete="username"
              autoFocus
              required
            />
          </label>
          <label className={styles.field}>
            <span className={styles.fieldLabel}>密码</span>
            <input
              className={styles.input}
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              autoComplete="current-password"
              required
            />
          </label>
          {error ? <p className={styles.errorText}>{error}</p> : null}
          <button type="submit" className={`${styles.primaryButton} ${styles.bigButton}`} disabled={busy}>
            <LogIn size={18} aria-hidden="true" /> {busy ? "正在登录…" : "登录"}
          </button>
          <p className={styles.loginHint}>忘了密码请找管理员重置。</p>
        </form>
      </main>
      <WaveFooter className={styles.waveFooter} />
    </div>
  );
}
