import {
  PARENT_FEEDBACK_COLUMNS,
  PARENT_FEEDBACK_GROUPS,
  parentFeedbackDisplayValue,
  stripProvinceFromTitle,
} from "./presentation";
import type { LearningFeedbackRow } from "./types";

type FeedbackImageInput = {
  sourceTitle: string;
  rows: LearningFeedbackRow[];
};

export type RenderedFeedbackImage = {
  blob: Blob;
  dataUrl: string;
  width: number;
  height: number;
};

export async function renderFeedbackImage({
  sourceTitle,
  rows,
}: FeedbackImageInput): Promise<RenderedFeedbackImage> {
  const canvas = document.createElement("canvas");
  const titleHeight = 96;
  const groupHeight = 56;
  const headerHeight = 68;
  const rowHeight = 60;
  const width = PARENT_FEEDBACK_COLUMNS.reduce(
    (sum, column) => sum + column.width,
    0,
  );
  const height = titleHeight + groupHeight + headerHeight + rowHeight * rows.length;
  canvas.width = width;
  canvas.height = height;

  const context = canvas.getContext("2d");
  if (!context) throw new Error("当前浏览器无法生成反馈图片。");
  context.imageSmoothingEnabled = true;
  context.textBaseline = "middle";
  context.fillStyle = "#ffffff";
  context.fillRect(0, 0, width, height);

  drawTitle(context, stripProvinceFromTitle(sourceTitle), width, titleHeight);

  let top = titleHeight;
  for (const group of PARENT_FEEDBACK_GROUPS) {
    const left = columnLeft(group.start);
    const groupWidth = columnLeft(group.end + 1) - left;
    drawCell(context, left, top, groupWidth, groupHeight, "#9ed2f4", "#18344f");
    drawText(context, group.label, left, top, groupWidth, groupHeight, {
      font: '700 24px "Microsoft YaHei", "Noto Sans SC", sans-serif',
    });
  }

  top += groupHeight;
  let left = 0;
  for (const column of PARENT_FEEDBACK_COLUMNS) {
    drawCell(context, left, top, column.width, headerHeight, "#d9ecf9", "#18344f");
    drawWrappedText(context, column.label, left, top, column.width, headerHeight, {
      font: '700 18px "Microsoft YaHei", "Noto Sans SC", sans-serif',
      maxLines: 2,
      lineHeight: 23,
      padding: 8,
      align: "center",
      preferBreakBeforeParen: true,
    });
    left += column.width;
  }

  top += headerHeight;
  rows.forEach((row, rowIndex) => {
    let cellLeft = 0;
    for (const column of PARENT_FEEDBACK_COLUMNS) {
      const fill = rowIndex % 2 === 0 ? "#ffffff" : "#fbfdff";
      const isLessonName = column.key === "lessonName";
      drawCell(context, cellLeft, top, column.width, rowHeight, fill, "#334155");
      drawWrappedText(
        context,
        parentFeedbackDisplayValue(row, column.key),
        cellLeft,
        top,
        column.width,
        rowHeight,
        {
          font: isLessonName
            ? '600 18px "Microsoft YaHei", "Noto Sans SC", sans-serif'
            : '600 20px "Microsoft YaHei", "Noto Sans SC", sans-serif',
          maxLines: isLessonName ? 2 : 1,
          lineHeight: isLessonName ? 24 : 24,
          padding: isLessonName ? 10 : 6,
          align: column.align,
        },
      );
      cellLeft += column.width;
    }
    top += rowHeight;
  });

  const blob = await canvasToBlob(canvas);
  return { blob, dataUrl: canvas.toDataURL("image/png"), width, height };
}

export async function renderCompleteFeedbackImage(
  tableImage: RenderedFeedbackImage,
  feedback: string,
): Promise<RenderedFeedbackImage> {
  const image = await loadImage(tableImage.dataUrl);
  const canvas = document.createElement("canvas");
  const context = canvas.getContext("2d");
  if (!context) throw new Error("当前浏览器无法生成完整反馈图。");

  const paddingX = 72;
  const messageTop = 52;
  const titleHeight = 62;
  const titleGap = 34;
  const lineHeight = 108;
  const bottomPadding = 64;
  const messageWidth = tableImage.width - paddingX * 2;
  context.font = '500 72px "Microsoft YaHei", "Noto Sans SC", sans-serif';
  const lines = wrapText(context, feedback.trim(), messageWidth);
  const messageHeight =
    messageTop + titleHeight + titleGap + lines.length * lineHeight + bottomPadding;

  canvas.width = tableImage.width;
  canvas.height = tableImage.height + messageHeight;
  const drawing = canvas.getContext("2d");
  if (!drawing) throw new Error("当前浏览器无法生成完整反馈图。");

  drawing.fillStyle = "#ffffff";
  drawing.fillRect(0, 0, canvas.width, canvas.height);
  drawing.drawImage(image, 0, 0, tableImage.width, tableImage.height);

  const panelTop = tableImage.height;
  drawing.fillStyle = "#0f766e";
  drawing.fillRect(0, panelTop, canvas.width, 8);
  drawing.fillStyle = "#f7faf8";
  drawing.fillRect(0, panelTop + 8, canvas.width, messageHeight - 8);
  drawing.fillStyle = "#0f766e";
  drawing.font = '700 52px "Microsoft YaHei", "Noto Sans SC", sans-serif';
  drawing.textAlign = "left";
  drawing.textBaseline = "top";
  drawing.fillText("给家长的反馈", paddingX, panelTop + messageTop);

  drawing.fillStyle = "#14221e";
  drawing.font = '500 72px "Microsoft YaHei", "Noto Sans SC", sans-serif';
  const textTop = panelTop + messageTop + titleHeight + titleGap;
  lines.forEach((line, index) => {
    drawing.fillText(line, paddingX, textTop + index * lineHeight);
  });

  const blob = await canvasToBlob(canvas);
  return {
    blob,
    dataUrl: canvas.toDataURL("image/png"),
    width: canvas.width,
    height: canvas.height,
  };
}

function drawTitle(
  context: CanvasRenderingContext2D,
  sourceTitle: string,
  width: number,
  height: number,
) {
  context.fillStyle = "#3ca4eb";
  context.fillRect(0, 0, width, height);
  const lines = sourceTitle
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean)
    .slice(0, 2);
  const safeLines = lines.length ? lines : ["学情阶段反馈"];
  context.fillStyle = "#ffffff";
  context.textAlign = "center";
  context.font = '700 30px "Microsoft YaHei", "Noto Sans SC", sans-serif';
  if (safeLines.length === 1) {
    context.fillText(safeLines[0], width / 2, height / 2);
  } else {
    context.fillText(safeLines[0], width / 2, height / 2 - 16);
    context.font = '600 20px "Microsoft YaHei", "Noto Sans SC", sans-serif';
    context.fillText(safeLines[1], width / 2, height / 2 + 20);
  }
}

function drawCell(
  context: CanvasRenderingContext2D,
  left: number,
  top: number,
  width: number,
  height: number,
  fill: string,
  stroke: string,
) {
  context.fillStyle = fill;
  context.fillRect(left, top, width, height);
  context.strokeStyle = stroke;
  context.lineWidth = 1;
  context.strokeRect(left + 0.5, top + 0.5, width - 1, height - 1);
}

function drawText(
  context: CanvasRenderingContext2D,
  text: string,
  left: number,
  top: number,
  width: number,
  height: number,
  options: { font: string },
) {
  context.fillStyle = "#0f172a";
  context.font = options.font;
  context.textAlign = "center";
  context.fillText(text, left + width / 2, top + height / 2);
}

function drawWrappedText(
  context: CanvasRenderingContext2D,
  text: string,
  left: number,
  top: number,
  width: number,
  height: number,
  options: {
    font: string;
    maxLines: number;
    lineHeight?: number;
    padding: number;
    align: "left" | "center";
    preferBreakBeforeParen?: boolean;
  },
) {
  context.fillStyle = "#0f172a";
  context.font = options.font;
  context.textAlign = options.align;
  const maxWidth = Math.max(10, width - options.padding * 2);
  const lines = fitText(
    context,
    text || "-",
    maxWidth,
    options.maxLines,
    options.preferBreakBeforeParen,
  );
  const lineHeight = options.lineHeight ?? (options.maxLines > 1 ? 23 : 22);
  const startY = top + height / 2 - ((lines.length - 1) * lineHeight) / 2;
  const x = options.align === "left" ? left + options.padding : left + width / 2;
  lines.forEach((line, index) => {
    context.fillText(line, x, startY + index * lineHeight);
  });
}

function fitText(
  context: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  maxLines: number,
  preferBreakBeforeParen = false,
) {
  if (context.measureText(text).width <= maxWidth) return [text];
  if (preferBreakBeforeParen && maxLines === 2) {
    const parenIdx = text.search(/[（(]/);
    if (parenIdx > 0) {
      const first = text.slice(0, parenIdx);
      const second = text.slice(parenIdx);
      if (
        context.measureText(first).width <= maxWidth &&
        context.measureText(second).width <= maxWidth
      ) {
        return [first, second];
      }
    }
  }
  const characters = [...text];
  const lines: string[] = [];
  let current = "";
  for (const character of characters) {
    if (context.measureText(current + character).width <= maxWidth) {
      current += character;
      continue;
    }
    lines.push(current || character);
    current = current ? character : "";
    if (lines.length === maxLines) break;
  }
  if (lines.length < maxLines && current) lines.push(current);
  if (lines.length > maxLines) lines.length = maxLines;
  const consumed = lines.join("").length;
  if (consumed < text.length && lines.length) {
    let last = lines[lines.length - 1];
    while (last && context.measureText(`${last}…`).width > maxWidth) {
      last = last.slice(0, -1);
    }
    lines[lines.length - 1] = `${last}…`;
  }
  return lines;
}

function columnLeft(index: number) {
  return PARENT_FEEDBACK_COLUMNS.slice(0, index).reduce(
    (sum, column) => sum + column.width,
    0,
  );
}

function canvasToBlob(canvas: HTMLCanvasElement) {
  return new Promise<Blob>((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (blob) resolve(blob);
      else reject(new Error("反馈图片生成失败，请重试。"));
    }, "image/png");
  });
}

function loadImage(dataUrl: string) {
  return new Promise<HTMLImageElement>((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error("反馈表格图片读取失败，请重试。"));
    image.src = dataUrl;
  });
}

function wrapText(
  context: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
) {
  const lines: string[] = [];
  const paragraphs = text.split(/\r?\n/);
  paragraphs.forEach((paragraph) => {
    if (!paragraph) {
      lines.push("");
      return;
    }
    let current = "";
    [...paragraph].forEach((character) => {
      if (current && context.measureText(current + character).width > maxWidth) {
        lines.push(current);
        current = character;
      } else {
        current += character;
      }
    });
    if (current) lines.push(current);
  });
  return lines.length ? lines : [""];
}
