"use client";

import { slotDef, type SlotValues } from "@/lib/comment-studio/slots";
import { WECHAT_EMOJI } from "@/lib/comment-studio/style";
import { renderTemplate, splitOptional } from "@/lib/comment-studio/template";
import styles from "./CommentStudio.module.css";

const EMOJI_SPLIT = new RegExp(`(\\[(?:${WECHAT_EMOJI.map((e) => e.code).join("|")})\\])`, "g");

/** 文字里的 [强][加油] 显示成小贴纸；复制出去仍是原样的代码，微信里会变成表情 */
function WithEmoji({ text }: { text: string }) {
  const pieces = text.split(EMOJI_SPLIT);
  if (pieces.length === 1) return <>{text}</>;
  return (
    <>
      {pieces.map((piece, i) =>
        i % 2 ? (
          <span key={i} className={styles.emoji} title={`微信表情 ${piece}`}>
            {piece.slice(1, -1)}
          </span>
        ) : (
          piece
        ),
      )}
    </>
  );
}

/** 把模板代入某个学生的数据显示出来，填进去的部分用浅蓝底标出 */
export function RenderedText({ template, values }: { template: string; values: SlotValues }) {
  const result = renderTemplate(template, values);
  return (
    <p className={styles.renderedText}>
      {result.parts.map((part, i) =>
        part.slot ? (
          <mark key={i} className={styles.slotFill} title={slotDef(part.slot)?.label}>
            {part.text}
          </mark>
        ) : (
          <span key={i}>
            <WithEmoji text={part.text} />
          </span>
        ),
      )}
    </p>
  );
}

/** 显示模板本身：空位显示成中文小标签，可省略的句子用虚线框标出 */
export function TemplateText({ template }: { template: string }) {
  const nodes: React.ReactNode[] = [];
  let key = 0;
  const pushText = (text: string, optional: boolean) => {
    const pieces = text.split(/(\{\{\s*[\w.]+\s*\}\})/g);
    const inner = pieces.map((piece) => {
      const m = piece.match(/^\{\{\s*([\w.]+)\s*\}\}$/);
      if (!m)
        return (
          <span key={key++}>
            <WithEmoji text={piece} />
          </span>
        );
      return (
        <span key={key++} className={styles.slotPill}>
          {slotDef(m[1])?.label ?? m[1]}
        </span>
      );
    });
    nodes.push(
      optional ? (
        <span key={key++} className={styles.optionalSpan} title="没有数据时这句话会自动省略">
          {inner}
        </span>
      ) : (
        <span key={key++}>{inner}</span>
      ),
    );
  };
  for (const piece of splitOptional(template)) pushText(piece.text, piece.optional);
  return <p className={styles.templateText}>{nodes}</p>;
}
