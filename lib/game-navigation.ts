export const GAME_SCREENS = [
  "home",
  "hall",
  "situation",
  "read",
  "chapter",
  "ending",
  "coach",
  "collection",
  "personal",
] as const;
export type GameScreen = (typeof GAME_SCREENS)[number];

/** 旧版固定 5 章 × 3 岔路的章末位置；真实故事用 traverse().boundaries 传入。 */
export const DEFAULT_CHAPTER_BOUNDARIES = [3, 6, 9, 12, 15];

// 浏览器返回只切换屏幕，不撤销已经做出的选择。历史屏幕必须匹配当前体验进度。
/** 刷新或续读时该落在哪一屏。故事走完时，最后一选也会刚好结束本章，应留在结局。 */
export function screenForRestoredPath(choiceCount: number, finished: boolean, chapterJustCompleted: boolean): GameScreen {
  if (choiceCount === 0) return "situation";
  if (finished) return "ending";
  if (chapterJustCompleted) return "chapter";
  return "read";
}

export function resolveGameScreen(
  value: string,
  choices: number,
  total: number,
  boundaries: number[] = DEFAULT_CHAPTER_BOUNDARIES,
  finished?: boolean,
): GameScreen {
  if (!GAME_SCREENS.includes(value as GameScreen)) return "home";
  const screen = value as GameScreen;
  if (["read", "chapter", "ending"].includes(screen)) {
    if (choices === 0) return "situation";
    // total 是岔路节点数，分叉故事的一条路径可能更短。走完与否以 traverse().finished 为准。
    const done = finished ?? (choices > 0 && choices >= total);
    if (done) return screen === "read" ? "ending" : screen;
    const atChapterEnd = boundaries.includes(choices);
    if (screen === "chapter" && !atChapterEnd) return "read";
    if (screen === "ending") return atChapterEnd ? "chapter" : "read";
  }
  return screen;
}
