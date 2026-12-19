export function supportsImageClipboard() {
  const clipboardItem =
    typeof window !== "undefined" ? window.ClipboardItem : undefined;
  return Boolean(
    typeof window !== "undefined" &&
      window.isSecureContext &&
      typeof navigator.clipboard?.write === "function" &&
      clipboardItem &&
      (typeof clipboardItem.supports !== "function" ||
        clipboardItem.supports("image/png")),
  );
}

/**
 * 把图片作为“真正的图片”（位图）放进剪贴板，企业微信、钉钉、QQ 都认。
 * 浏览器只在 https 页面上开放这个接口，http 页面会直接报错提示。
 * 传 Promise 进去：图片还在画的时候就先占住剪贴板，避免 Safari 判定“不是用户点击触发的”。
 */
export async function copyFeedbackImage(blob: Blob | Promise<Blob>) {
  if (!supportsImageClipboard()) {
    throw new Error(
      window.isSecureContext
        ? "这个浏览器不支持复制图片，请换用 Chrome 或 Edge。"
        : "复制图片要用 https 地址打开本页（地址栏以 https:// 开头）。",
    );
  }
  await navigator.clipboard.write([
    new ClipboardItem({ "image/png": blob }, { presentationStyle: "inline" }),
  ]);
}
