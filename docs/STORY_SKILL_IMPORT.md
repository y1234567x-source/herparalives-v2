# Story-skill 故事接入记录

来源：`https://github.com/higracelei2026/story-skill-herparalives/tree/main/stories`（2026-12-07 读取）
接入分支：`feat/story-skill-import`

## 接入范围

三篇 RC 故事均已转换为 v2 `Story` 格式，并登记到故事馆：

| 故事 | 文件 | id | 状态 |
|---|---|---|---|
| 半径 | `content/stories/radius.ts` | `radius` | reviewed |
| 万物生长 | `content/stories/all-things-grow.ts` | `all-things-grow` | reviewed |
| 隔着一个太平洋 | `content/stories/across-the-pacific.ts` | `across-the-pacific` | reviewed |

每篇均为 **5 章 × 3 次选择 = 15 次选择**，3A 后分为 R1/R2/R3 三条路线，每路线独立结局 + fallback。

## 引擎适配

Story-skill 的 Interaction-Spec 使用「按前序选择切换整段正文/选项 + 条件插入段」；v2 引擎原生支持 `flags / echoes / option.next / endings`。本次采用 v2 适配版：

- **路线变体**：3A 的 A/B/C 设置 `route_r1/r2/r3`，`next` 进入 R1/R2/R3 的 3B；第 4 章每条路线各保留 4A/4B/4C 三个 fork；5C 结束后按 route flag 选择结局。
- **同章变体 fork**：`chapter.forks` 的 schema 上限从 4 放宽到 **16**，用于把同章的路线/条件变体放在一起；`traverse` 按 `option.next` 只走玩家实际路线。`maxPathLength()` 用于真实 15 次选择的进度/还原判断，避免把变体 fork 全部计入。
- **条件插入**：Interaction-Spec / Story.md 的条件段落放入目标 fork 的 `echoes`（`ifFlag` 为来源选择 flag）。
- **选项**：`text/outcome` 取原文；`dimension/direction/deltas` 按 spec 的五维候选映射到 v2 五维（事业进展→achievement、行动意愿→freedom、判断清晰度→stability、关系支持→relationship、当下感受→self）；`gain/cost/unknown` 从反馈/正文提炼。
- **结局**：R1/R2/R3 结局分别 `requires route_r1/r2/r3`；另设 fallback。`losses/unresolved` 从原文提取。
- **Coach**：三篇源稿没有 ending mirror；v2 结局页的 Coach 会回落到 `story.closingQuestion`。章节 `coachDefault` 为转换时按本章内容补写。

## 已知压缩点（详见各文件末尾注释）

- **半径**：2B 的 1A 变体合并为共享 fork + echoes；第 4 章 R2/R3 的子变体（车辆 owned/pending、活动 10 变体）有合并；第 5 章 R1/R2/R3 的三套 5A/5B/5C 正文以 route echoes 保留，选项组压缩为共享表述。
- **万物生长**：共享 3C 复制为 3C-R1/R2/R3 以按路线进入 4A；5A/5B 按源文保留为路线变体；R2-4C 使用 private 版本。
- **隔着一个太平洋**：3C 复制三份；H13–H19 结局/END 条件段因 ending schema 无 echoes，放入共享 5C 的 echoes；H20 依赖 5C 自身选择，并入 5C 选项 outcome。

这些压缩点是引擎适配结果，不代表原文全部条件分支已逐条实现；上线前仍需按源故事 Interaction-Spec/QA 做逐路径核对。

## 验证

- `npx tsc --noEmit`：通过
- `npm test`：51 个测试通过（新增 `lib/imported-stories.test.ts`：每篇 5 章、maxPath=15、三条路线各走到对应结局）
- `npm run build`：通过
- 浏览器 E2E（Playwright，本地 3002）：
  - 三篇均从故事馆进入，完成 15 次选择，累积回望出现，结局页可进入 Life Coach；
  - 截图：`docs/story-skill-import/e2e-v2-radius-coach.png`、`docs/story-skill-import/e2e-v2-all-things-grow-coach.png`、`docs/story-skill-import/e2e-v2-across-the-pacific-coach.png`
  - 运行日志：`docs/story-skill-import/e2e.log`
  - 三篇均无页面 JS 错误（个别首次加载的静态资源 404 为开发服务器瞬时问题，不影响流程）。

## 注意

- `status: "reviewed"`，不是 `published`；正式上线前需要产品/内容验收。
- 三篇源稿本身为 RC，Interaction-Spec 也注明部分状态/分支待补；本次没有发明源稿之外的重大剧情。
- 结局 Coach 的深度依赖源稿的 `closingQuestion`；如果产品希望三篇也有《陈映真》那种四块 mirror，需要单独补写 ending `analysis.mirror`。
