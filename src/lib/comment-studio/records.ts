/** 浏览器和服务器共用的数据类型（只有类型，没有代码） */

/** 评语库中的一条评语（带空位的模板） */
export type StoredComment = {
  id: string;
  /** 老师起的名字，方便以后在列表里找 */
  title: string;
  /** 模板原文，空位写作 {{key}} */
  text: string;
  /** 适用的情况，例如 "all|weak1" */
  signatureKey: string;
  signatureLabel: string;
  /** 保存时的反馈目的 */
  purpose: string;
  createdAt: string;
  updatedAt: string;
  useCount: number;
  lastUsedAt: string | null;
};

export type CurrentUser = {
  id: string;
  username: string;
  displayName: string;
  role: "admin" | "teacher";
};

export type AccountInfo = CurrentUser & { disabled: boolean; createdAt: string; lastLoginAt: string | null };

/** 一次反馈（导入一张表，复制出第一条评语时建立） */
export type BatchSummary = {
  id: string;
  fileName: string;
  purpose: string;
  studentCount: number;
  sentCount: number;
  createdAt: string;
};

/** 存档里的一条：某个学生在某一次反馈里最后复制出去的评语 */
export type SendRecord = {
  id: string;
  batchId: string;
  batchFileName?: string;
  studentKey: string;
  studentName: string;
  signatureKey: string;
  text: string;
  createdAt: string;
  updatedAt: string;
};

/** 差异化用的历史：去掉了姓名的模板 */
export type HistoryEntry = {
  batchId: string;
  createdAt: string;
  signatureKey: string;
  /** 用的模板原文；老师改过或用的系统写法时，是把姓名换成 {{name}} 后的全文 */
  template: string;
};
