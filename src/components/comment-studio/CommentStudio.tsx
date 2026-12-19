"use client";

import { Archive, BookMarked, CircleUser, FileSpreadsheet, RefreshCw, Users, Wand2 } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createLearningFeedbackDemo } from "@/data/learning-feedback-demo";
import { parseLearningFeedbackWorkbook } from "@/lib/learning-feedback/parser";
import type { ParsedLearningWorkbook } from "@/lib/learning-feedback/types";
import { buildAllStudentFacts } from "@/lib/comment-studio/facts";
import {
  createBatch,
  fetchComments,
  fetchHistory,
  fetchStatus,
  generateCandidates,
  recordSend,
  removeSend,
  updateSavedComment,
  type CurrentUser,
  type HistoryEntry,
  type StoredComment,
} from "@/lib/comment-studio/client";
import {
  buildGeneratePayload,
  buildStudentViews,
  freshLibraryTemplates,
  groupStudents,
  type Group,
  type StudentView,
} from "@/lib/comment-studio/workspace";
import { AccountDrawer } from "./AccountDrawer";
import { ArchiveDrawer } from "./ArchiveDrawer";
import { GroupBoard } from "./GroupBoard";
import { LibraryDrawer } from "./LibraryDrawer";
import { Lighthouse, MessageBottle, WaveFooter, WhaleBuddy } from "./OceanArt";
import { loadWorkspace, saveWorkspace } from "./persist";
import { SettingsPanel } from "./SettingsPanel";
import { StudentList } from "./StudentList";
import {
  DEFAULT_SETTINGS,
  libraryCandidates,
  type Candidate,
  type GroupState,
  type Settings,
  type StudentState,
} from "./types";
import styles from "./CommentStudio.module.css";

/** 把新意见接在老意见后面（去重；太长时丢掉最早的） */
function mergeFeedback(old: string, add?: string) {
  const items = [...old.split("；"), ...(add ?? "").split(/[；;\n]/)].map((s) => s.trim()).filter(Boolean);
  const unique = items.filter((s, i) => items.lastIndexOf(s) === i);
  while (unique.join("；").length > 380 && unique.length > 1) unique.shift();
  return unique.join("；");
}

const LEGACY_SETTINGS_KEY = "comment-studio:settings";
const MAX_PARALLEL = 3;

let candidateSeq = 0;
const newId = () => `c${Date.now().toString(36)}${(candidateSeq++).toString(36)}`;

export default function CommentStudio({ user }: { user: CurrentUser }) {
  const settingsKey = `comment-studio:settings:${user.id}`;
  const [settings, setSettings] = useState<Settings>(DEFAULT_SETTINGS);
  const [settingsLoaded, setSettingsLoaded] = useState(false);
  const [workbook, setWorkbook] = useState<ParsedLearningWorkbook | null>(null);
  /** 导入表格后先让老师写要求，点“开始写评语”才开始分组调用 AI */
  const [started, setStarted] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [parsing, setParsing] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [weakOverrides, setWeakOverrides] = useState<Record<string, string[]>>({});
  const [groupStates, setGroupStates] = useState<Record<string, GroupState>>({});
  const [studentStates, setStudentStates] = useState<Record<string, StudentState>>({});
  const [library, setLibrary] = useState<StoredComment[]>([]);
  const [libraryLoaded, setLibraryLoaded] = useState(false);
  const [libraryOpen, setLibraryOpen] = useState(false);
  const [ai, setAi] = useState<{ ready: boolean; model: string | null } | null>(null);
  const [tab, setTab] = useState<"groups" | "students">("groups");
  const [selectedGroup, setSelectedGroup] = useState<string | null>(null);
  const [studentFilterGroup, setStudentFilterGroup] = useState<string | null>(null);
  /** 上次的进度读完之前不显示首页，也不往本地写 */
  const [hydrated, setHydrated] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);
  const usedThisSession = useRef(new Set<string>());
  /** 这一次反馈在服务器存档里的编号；复制第一条时才建 */
  const [batchId, setBatchId] = useState<string | null>(null);
  const batchPromise = useRef<Promise<string> | null>(null);
  /** 这张表里的学生以前收到过的评语（去掉姓名的模板） */
  const [history, setHistory] = useState<Record<string, HistoryEntry[]>>({});
  const [historyLoaded, setHistoryLoaded] = useState(false);
  const [archiveOpen, setArchiveOpen] = useState(false);
  const [archiveQuery, setArchiveQuery] = useState<string | undefined>(undefined);
  const [accountOpen, setAccountOpen] = useState(false);

  // ---- 初始化：读上次的设置、评语库、AI 状态 ----
  useEffect(() => {
    try {
      const saved = localStorage.getItem(settingsKey) ?? localStorage.getItem(LEGACY_SETTINGS_KEY);
      if (saved) setSettings({ ...DEFAULT_SETTINGS, ...JSON.parse(saved) });
    } catch {
      /* 忽略损坏的本地设置 */
    }
    setSettingsLoaded(true);
    loadWorkspace(user.id)
      .then((saved) => {
        if (!saved) return;
        setWorkbook(saved.workbook);
        setStarted(saved.started);
        setBatchId(saved.batchId ?? null);
        setWeakOverrides(saved.weakOverrides ?? {});
        setGroupStates(saved.groupStates ?? {});
        setStudentStates(saved.studentStates ?? {});
        setSelectedGroup(saved.selectedGroup ?? null);
        setTab(saved.tab ?? "groups");
      })
      .catch(() => undefined)
      .finally(() => setHydrated(true));
    fetchStatus()
      .then((s) => setAi({ ready: s.aiReady, model: s.model }))
      .catch(() => setAi({ ready: false, model: null }));
    fetchComments()
      .then(setLibrary)
      .catch(() => setLibrary([]))
      .finally(() => setLibraryLoaded(true));
  }, [user.id, settingsKey]);

  useEffect(() => {
    if (settingsLoaded) localStorage.setItem(settingsKey, JSON.stringify(settings));
  }, [settings, settingsKey, settingsLoaded]);

  // 进度自动存到浏览器本地，刷新后接着做
  useEffect(() => {
    if (!hydrated || !workbook) return;
    const timer = window.setTimeout(() => {
      saveWorkspace(user.id, { workbook, started, weakOverrides, groupStates, studentStates, selectedGroup, tab, batchId }).catch(
        () => undefined,
      );
    }, 400);
    return () => window.clearTimeout(timer);
  }, [hydrated, workbook, started, weakOverrides, groupStates, studentStates, selectedGroup, tab, batchId, user.id]);

  // ---- 学生事实与分组 ----
  const facts = useMemo(() => (workbook ? buildAllStudentFacts(workbook.rows) : []), [workbook]);
  const views = useMemo(() => buildStudentViews(facts, weakOverrides), [facts, weakOverrides]);
  const groups = useMemo(() => groupStudents(views), [views]);
  const groupByKey = useMemo(() => new Map(groups.map((g) => [g.key, g])), [groups]);

  // ---- 以前发过的评语：换表后查一次 ----
  const batchIdRef = useRef(batchId);
  const groupStatesRef = useRef(groupStates);
  groupStatesRef.current = groupStates;
  batchIdRef.current = batchId;
  useEffect(() => {
    if (!hydrated || !facts.length) return;
    let cancelled = false;
    setHistoryLoaded(false);
    fetchHistory(
      facts.map((f) => f.studentKey),
      batchIdRef.current,
    )
      .then((h) => !cancelled && setHistory(h))
      .catch(() => !cancelled && setHistory({}))
      .finally(() => !cancelled && setHistoryLoaded(true));
    return () => {
      cancelled = true;
    };
  }, [hydrated, facts]);

  /** 每个学生在“错开范围”内收到过的模板 */
  const recentByStudent = useMemo(() => {
    const out: Record<string, string[]> = {};
    if (!settings.diffWindow) return out;
    for (const [key, entries] of Object.entries(history)) out[key] = entries.slice(0, settings.diffWindow).map((e) => e.template);
    return out;
  }, [history, settings.diffWindow]);
  const historyCount = facts.filter((f) => history[f.studentKey]?.length).length;

  const markUsed = useCallback((savedId: string) => {
    if (usedThisSession.current.has(savedId)) return;
    usedThisSession.current.add(savedId);
    updateSavedComment(savedId, { markUsed: true })
      .then((updated) => setLibrary((prev) => prev.map((c) => (c.id === updated.id ? updated : c))))
      .catch(() => undefined);
  }, []);

  // 新出现的组：评语库里有对应的就直接用，没有就排队让 AI 写
  useEffect(() => {
    if (!workbook || !libraryLoaded || !started || !historyLoaded) return;
    setGroupStates((prev) => {
      let changed = false;
      const next = { ...prev };
      for (const group of groups) {
        if (next[group.key]) continue;
        changed = true;
        // 要和以前错开时，评语库里和这组学生最近收到的太像的不自动用
        const all = libraryCandidates(library, group.key);
        const freshTexts = new Set(freshLibraryTemplates(all.map((c) => c.text), group.members, recentByStudent));
        const fromLibrary = all.filter((c) => freshTexts.has(c.text));
        if (fromLibrary.length) {
          next[group.key] = {
            status: "ready",
            candidates: [],
            chosen: [fromLibrary[0].id],
            autoChosen: true,
            feedback: "",
          };
          markUsed(fromLibrary[0].savedId!);
        } else {
          next[group.key] = {
            status: ai?.ready === false ? "error" : "queued",
            candidates: [],
            chosen: [],
            autoChosen: true,
            feedback: "",
            error: ai?.ready === false ? "服务器还没有配置 AI，可以先用评语库里的评语。" : undefined,
          };
        }
      }
      return changed ? next : prev;
    });
  }, [groups, workbook, library, libraryLoaded, ai, markUsed, started, historyLoaded, recentByStudent]);

  useEffect(() => {
    if (!selectedGroup || !groupByKey.has(selectedGroup)) setSelectedGroup(groups[0]?.key ?? null);
  }, [groups, groupByKey, selectedGroup]);

  // ---- 生成队列：最多同时 3 组 ----
  const runGeneration = useCallback(
    async (group: Group, state: GroupState) => {
      const previous = state.candidates.filter((c) => c.source !== "library").map((c) => c.text).slice(0, 4);
      const examples = library
        .filter((c) => c.signatureKey !== group.key)
        .sort((a, b) => b.useCount - a.useCount)
        .slice(0, 3)
        .map((c) => c.text);
      try {
        const result = await generateCandidates({
          ...buildGeneratePayload(group, {
            purpose: settings.purpose,
            advice: settings.advice,
            length: settings.length,
            emoji: settings.emoji,
            audience: settings.audience,
            tone: settings.tone,
            feedback: state.feedback || undefined,
            previous: state.feedback ? previous : undefined,
            examples,
          }),
          // 服务器按这些学生去存档里查最近几次的评语，让 AI 避开
          avoidKeys: settings.diffWindow ? group.members.map((m) => m.facts.studentKey) : undefined,
          avoidWindow: settings.diffWindow,
          batchId: batchIdRef.current,
        });
        const passed = result.candidates.filter((c) => !c.issues.length);
        setGroupStates((prev) => {
          const current = prev[group.key];
          if (!current) return prev;
          if (!passed.length) {
            return {
              ...prev,
              [group.key]: { ...current, status: "error", error: "AI 这次写的评语没通过检查，请重新生成一次。" },
            };
          }
          const fresh: Candidate[] = passed.map((c) => ({ id: newId(), text: c.text, angle: c.angle, source: "ai", plan: c.plan }));
          // 之前选中的、存过的保留，其余旧候选丢掉
          const keep = current.candidates.filter((c) => current.chosen.includes(c.id) || c.savedId);
          const hadFeedback = Boolean(state.feedback?.trim());
          const shouldAutoChoose = hadFeedback || current.autoChosen || current.chosen.length === 0;
          return {
            ...prev,
            [group.key]: {
              ...current,
              status: "ready",
              error: undefined,
              candidates: [...fresh, ...keep],
              chosen: shouldAutoChoose ? [fresh[0].id] : current.chosen,
              autoChosen: hadFeedback ? false : shouldAutoChoose,
            },
          };
        });
      } catch (error) {
        setGroupStates((prev) =>
          prev[group.key]
            ? { ...prev, [group.key]: { ...prev[group.key], status: "error", error: (error as Error).message } }
            : prev,
        );
      }
    },
    [library, settings],
  );

  useEffect(() => {
    const loading = Object.values(groupStates).filter((s) => s.status === "loading").length;
    const slots = MAX_PARALLEL - loading;
    if (slots <= 0) return;
    const queued = groups.filter((g) => groupStates[g.key]?.status === "queued").slice(0, slots);
    if (!queued.length) return;
    setGroupStates((prev) => {
      const next = { ...prev };
      for (const g of queued) next[g.key] = { ...next[g.key], status: "loading" };
      return next;
    });
    for (const g of queued) void runGeneration(g, groupStates[g.key]);
  }, [groupStates, groups, runGeneration]);

  // ---- 操作 ----
  const updateGroup = useCallback((key: string, patch: Partial<GroupState> | ((s: GroupState) => GroupState)) => {
    setGroupStates((prev) => {
      const current = prev[key];
      if (!current) return prev;
      return { ...prev, [key]: typeof patch === "function" ? patch(current) : { ...current, ...patch } };
    });
  }, []);

  const regenerate = useCallback(
    (key: string, feedback?: string) => {
      if (ai?.ready === false) return;
      // 老师的意见一直保留：这一类以后每次重写都照着来，新意见加在后面
      updateGroup(key, (s) => ({ ...s, status: "queued", feedback: mergeFeedback(s.feedback, feedback), error: undefined }));
    },
    [ai, updateGroup],
  );

  const aiTweakCandidate = useCallback(
    async (key: string, candidate: Candidate, instruction: string) => {
      const group = groupByKey.get(key);
      if (!group) throw new Error("找不到对应的学生分组");
      const result = await generateCandidates({
        ...buildGeneratePayload(group, {
          purpose: settings.purpose,
          advice: settings.advice,
          length: settings.length,
          emoji: settings.emoji,
          audience: settings.audience,
          tone: settings.tone,
          feedback: instruction,
          tweakTarget: candidate.text,
          count: 1,
        }),
        batchId: batchIdRef.current,
      });
      const hit = result.candidates.find((c) => !c.issues.length) ?? result.candidates[0];
      if (!hit) throw new Error("AI 没有返回微调结果，请重试");
      updateGroup(key, (s) => {
        const tweaked: Candidate = {
          id: newId(),
          text: hit.text,
          angle: "AI 微调版",
          source: "edited",
          plan: hit.plan ?? candidate.plan,
        };
        const wasChosen = s.chosen.includes(candidate.id);
        return {
          ...s,
          candidates: [tweaked, ...s.candidates.filter((c) => c.id !== candidate.id || candidate.source === "library")],
          chosen: wasChosen
            ? [...s.chosen.filter((id) => id !== candidate.id), tweaked.id]
            : [tweaked.id],
          autoChosen: false,
        };
      });
    },
    [groupByKey, settings, updateGroup],
  );

  const regenerateAll = useCallback(() => {
    setGroupStates((prev) => {
      const next = { ...prev };
      for (const [key, state] of Object.entries(prev)) {
        const usesLibraryOnly = state.chosen.length > 0 && state.chosen.every((id) => id.startsWith("lib:"));
        if (!usesLibraryOnly && state.status !== "loading") {
          next[key] = { ...state, status: "queued", autoChosen: true };
        }
      }
      return next;
    });
  }, []);

  const loadWorkbook = useCallback(async (file: File) => {
    setParsing(true);
    setLoadError(null);
    try {
      const parsed = await parseLearningFeedbackWorkbook(file);
      resetWorkspace(parsed);
    } catch (error) {
      setLoadError((error as Error).message || "读取文件失败。");
    } finally {
      setParsing(false);
    }
  }, []);

  function resetWorkspace(parsed: ParsedLearningWorkbook | null) {
    setWorkbook(parsed);
    setBatchId(null);
    batchPromise.current = null;
    setHistory({});
    setHistoryLoaded(false);
    setStarted(false);
    setWeakOverrides({});
    setGroupStates({});
    setStudentStates({});
    setSelectedGroup(null);
    setStudentFilterGroup(null);
    setTab("groups");
    usedThisSession.current.clear();
  }

  const onDrop = (event: React.DragEvent) => {
    event.preventDefault();
    setDragging(false);
    const file = event.dataTransfer.files?.[0];
    if (file) void loadWorkbook(file);
  };

  // ---- 存档：复制一次记一次 ----
  const ensureBatch = useCallback(async () => {
    if (batchIdRef.current) return batchIdRef.current;
    if (!batchPromise.current) {
      batchPromise.current = createBatch({
        fileName: workbook?.fileName ?? "未命名表格",
        purpose: settings.purpose,
        studentCount: facts.length,
      }).then((id) => {
        batchIdRef.current = id;
        setBatchId(id);
        return id;
      });
      batchPromise.current.catch(() => (batchPromise.current = null));
    }
    return batchPromise.current;
  }, [workbook, settings.purpose, facts.length]);

  const onCopied = useCallback(
    async (view: StudentView, text: string, template: string | null) => {
      const f = view.facts;
      // 用的是哪种写法，存下来下次避开
      const plan = template ? groupStatesRef.current[view.key]?.candidates.find((c) => c.text === template)?.plan : undefined;
      const send = (id: string) =>
        recordSend({
          batchId: id,
          studentKey: f.studentKey,
          studentId: f.rows[0]?.studentId ?? "",
          studentName: f.studentName,
          signatureKey: view.key,
          template,
          text,
          facts: {
            lessons: [f.lessonStart, f.lessonEnd],
            watched: f.watchedLessons,
            total: f.totalLessons,
            exitDone: f.exitDone,
            exitConfigured: f.exitConfigured,
            exitAvg: f.exitAvg,
            classAvg: f.classAvg,
            weak: view.weak.map((s) => s.subject),
            plan,
          },
        });
      try {
        await send(await ensureBatch());
      } catch (error) {
        // 这次的存档被删了：重新建一个再存
        if ((error as Error).message.includes("不在了")) {
          batchIdRef.current = null;
          batchPromise.current = null;
          setBatchId(null);
          await send(await ensureBatch()).catch(() => undefined);
        }
      }
    },
    [ensureBatch],
  );

  const onUncopied = useCallback((view: StudentView) => {
    if (batchIdRef.current) void removeSend(batchIdRef.current, view.facts.studentKey).catch(() => undefined);
  }, []);

  const openArchive = useCallback((query?: string) => {
    setArchiveQuery(query);
    setArchiveOpen(true);
  }, []);

  // ---- 统计 ----
  const readyGroups = groups.filter((g) => groupStates[g.key]?.chosen.length).length;
  const libraryGroups = groups.filter((g) => libraryCandidates(library, g.key).length).length;
  const busyGroups = groups.filter((g) => ["queued", "loading"].includes(groupStates[g.key]?.status ?? "")).length;
  const copiedCount = views.filter((v) => studentStates[v.facts.studentKey]?.copied).length;

  const header = (
    <header className={styles.topbar}>
      <div className={styles.brand}>
        <WhaleBuddy className={styles.brandMark} />
        <strong>学情评语</strong>
      </div>
      <div className={styles.topbarRight}>
        {ai && !ai.ready ? (
          <span className={`${styles.aiPill} ${styles.aiOff}`}>
            <span className={styles.aiDot} />
            AI 未配置
          </span>
        ) : null}
        <button type="button" className={styles.libraryButton} onClick={() => openArchive()}>
          <Archive size={18} aria-hidden="true" />
          存档
        </button>
        <button type="button" className={styles.libraryButton} onClick={() => setLibraryOpen(true)}>
          <Lighthouse className={styles.libraryIcon} />
          评语库
          <span className={styles.badge}>{library.length}</span>
        </button>
        <button type="button" className={styles.userButton} onClick={() => setAccountOpen(true)} title="账号">
          <CircleUser size={18} aria-hidden="true" />
          {user.displayName}
        </button>
      </div>
    </header>
  );

  return (
    <div className={styles.page}>
      {header}
      <input
        ref={fileInput}
        type="file"
        accept=".xlsx,.xls,.csv"
        hidden
        onChange={(e) => {
          const file = e.target.files?.[0];
          if (file) void loadWorkbook(file);
          e.target.value = "";
        }}
      />

      {!hydrated ? (
        <main className={styles.landing} />
      ) : !workbook ? (
        <main className={styles.landing}>
          <div
            className={`${styles.dropZone} ${dragging ? styles.dropActive : ""}`}
            onDragOver={(e) => {
              e.preventDefault();
              setDragging(true);
            }}
            onDragLeave={() => setDragging(false)}
            onDrop={onDrop}
            onClick={() => fileInput.current?.click()}
            role="button"
            tabIndex={0}
            onKeyDown={(e) => {
              if (e.key === "Enter" || e.key === " ") fileInput.current?.click();
            }}
            aria-label="选择或拖入学情 Excel"
          >
            <MessageBottle className={styles.bottle} />
            <h2>{parsing ? "正在读取表格…" : "把学情 Excel 拖到这里"}</h2>
            <p>或者点击选择文件</p>
            {loadError ? <p className={styles.errorText}>{loadError}</p> : null}
            <div className={styles.dropActions}>
              <button
                type="button"
                className={styles.primaryButton}
                onClick={(e) => {
                  e.stopPropagation();
                  fileInput.current?.click();
                }}
              >
                <FileSpreadsheet size={18} aria-hidden="true" /> 选择文件
              </button>
              <button
                type="button"
                className={styles.ghostButton}
                onClick={(e) => {
                  e.stopPropagation();
                  resetWorkspace(createLearningFeedbackDemo());
                }}
              >
                用示例数据试试
              </button>
            </div>
          </div>
        </main>
      ) : !started ? (
        <main className={styles.landing}>
          <section className={styles.setupCard}>
            <div className={styles.setupHead}>
              <WhaleBuddy className={styles.setupWhale} />
              <div>
                <h2>这次反馈有什么要求？</h2>
                <p>
                  <FileSpreadsheet size={15} aria-hidden="true" /> {workbook.fileName} · {views.length} 名学生 · {groups.length} 类情况
                  {libraryGroups ? ` · 其中 ${libraryGroups} 类直接用评语库` : ""}
                </p>
              </div>
            </div>
            <SettingsPanel
              settings={settings}
              onChange={setSettings}
              variant="setup"
              historyNote={
                !historyLoaded ? "正在查以前发过的评语…" : historyCount ? `这张表里有 ${historyCount} 人以前收到过你的评语。` : "这张表里的学生以前还没收到过你的评语。"
              }
            />
            {loadError ? <p className={styles.errorText}>{loadError}</p> : null}
            <div className={styles.setupActions}>
              <button type="button" className={styles.ghostButton} onClick={() => fileInput.current?.click()}>
                <RefreshCw size={16} aria-hidden="true" /> 换一张表
              </button>
              <button type="button" className={`${styles.primaryButton} ${styles.bigButton}`} onClick={() => setStarted(true)}>
                <Wand2 size={18} aria-hidden="true" /> 开始写评语
              </button>
            </div>
          </section>
        </main>
      ) : (
        <main className={styles.workspace}>
          <section className={styles.summaryBar}>
            <FileSpreadsheet size={18} aria-hidden="true" className={styles.summaryIcon} />
            <strong className={styles.summaryFile}>{workbook.fileName}</strong>
            <span>{views.length} 人</span>
            <span>
              已复制 <b>{copiedCount}</b>/{views.length}
            </span>
            {busyGroups ? <span className={styles.summaryBusy}>AI 正在写 {busyGroups} 类</span> : null}
            <button type="button" className={styles.textButton} onClick={() => fileInput.current?.click()}>
              <RefreshCw size={15} aria-hidden="true" /> 换一张表
            </button>
          </section>

          <SettingsPanel settings={settings} onChange={setSettings} variant="compact" onRegenerateAll={ai?.ready ? regenerateAll : undefined} />

          <nav className={styles.tabs} aria-label="工作区">
            <button type="button" className={tab === "groups" ? styles.tabActive : ""} onClick={() => setTab("groups")}>
              <BookMarked size={17} aria-hidden="true" /> ① 按情况挑评语
              {groups.length - readyGroups > 0 ? <span className={styles.tabBadge}>{groups.length - readyGroups} 类待定</span> : null}
            </button>
            <button type="button" className={tab === "students" ? styles.tabActive : ""} onClick={() => setTab("students")}>
              <Users size={17} aria-hidden="true" /> ② 逐个发给家长
            </button>
          </nav>

          {tab === "groups" ? (
            <GroupBoard
              groups={groups}
              groupStates={groupStates}
              library={library}
              selectedKey={selectedGroup}
              onSelect={setSelectedGroup}
              settings={settings}
              aiReady={ai?.ready !== false}
              onUpdateGroup={updateGroup}
              onRegenerate={regenerate}
              onAiTweak={aiTweakCandidate}
              onLibraryChange={setLibrary}
              onMarkUsed={markUsed}
              onViewStudents={(key) => {
                setStudentFilterGroup(key);
                setTab("students");
              }}
            />
          ) : (
            <StudentList
              advice={settings.advice}
              workbook={workbook}
              views={views}
              groups={groups}
              groupStates={groupStates}
              library={library}
              studentStates={studentStates}
              filterGroup={studentFilterGroup}
              onFilterGroup={setStudentFilterGroup}
              onStudentState={(key, patch) =>
                setStudentStates((prev) => ({ ...prev, [key]: { ...prev[key], ...patch, shift: patch.shift ?? prev[key]?.shift ?? 0 } }))
              }
              weakOverrides={weakOverrides}
              onWeakChange={(key, subjects) => setWeakOverrides((prev) => ({ ...prev, [key]: subjects }))}
              onResetWeak={(key) =>
                setWeakOverrides((prev) => {
                  const next = { ...prev };
                  delete next[key];
                  return next;
                })
              }
              onGoToGroup={(key) => {
                setSelectedGroup(key);
                setTab("groups");
              }}
              recentByStudent={recentByStudent}
              history={history}
              onCopied={onCopied}
              onUncopied={onUncopied}
              onOpenArchive={openArchive}
            />
          )}
        </main>
      )}

      <LibraryDrawer
        open={libraryOpen}
        onClose={() => setLibraryOpen(false)}
        library={library}
        onLibraryChange={setLibrary}
        groups={groups}
      />
      <ArchiveDrawer
        open={archiveOpen}
        onClose={() => setArchiveOpen(false)}
        initialQuery={archiveQuery}
        currentBatchId={batchId}
      />
      <AccountDrawer open={accountOpen} onClose={() => setAccountOpen(false)} user={user} />
      <WaveFooter className={styles.waveFooter} />
    </div>
  );
}
