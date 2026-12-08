# 陈映真故事线更新（V2.3）

来源文本：`/Users/haru/Downloads/陈映真-她接住的那一半.txt`（内容同学 V2.3 增量重构，O 模块专项）
更新文件：`content/stories/chen-yingzhen-half.ts`
版本：`2.3.0`，状态保持 `published`

## 结构

- 5 章 × 3 个决策节点 = 15 次选择，每个节点 3 个选项。
- 第 3 章 CH-3B 保留 `CH-3B-screening` / `CH-3B-clinic` 两个互斥 fork，是为了兼容既有分支测试；两者是同一个决策节点，任一路径仍为 15 次选择、章末边界 `3/6/9/12/15`。
- 每章末尾“非选择场景”追加到本章第三个选择的三个 `option.reason` 末尾，做完第三次选择后能看到，再进入章末回望。

## 跨章回响（O 模块）

每个选项设置 `c<章><节点>_<选项>` flag；目标 fork 用 `echoes` 读取：

- `c1a_*` → 场景 2-1 复诊患者的三种文本
- `c1b_*` → 场景 2-B 的精力基线
- `c1c_b` → 小本子在 2-C、3-C、5-C/结尾出现
- `c2b_a` → 家庭饭桌条件句（2-C echo）+ 3-A 林慧芳“精力账”提醒
- `c2c_a` / `c2c_c` → 明信片 / 搪瓷杯与薄荷在 3-C、5-C/结尾出现
- `project_lead` / `clinic_first` / `project_partial` → 3-B、3-C、4-B、5-A 的角色差异
- `c4a_*` → 4-C 与沈嘉对话
- `c4b_a` → 5-B 的“已下放常规环节”交接基础

## 结局

- `longer-reach`：`project_lead` + `expand_scope`
- `handoff`（新增）：`handoff`
- `held-the-line`：`clinic_first` + `hold_line`
- `smaller-and-kept`：`project_partial` + `hold_line`
- `still-inside`：fallback
- 旧 `push-harder` 结局已移除（新 V2.3 没有对应选项）。

结局的 `analysis.mirror` / `protected` / `givenUp` / `turningPoints` 已按 V2.3 剧情重写，不再引用旧稿的“会议室举手”等情节。

## 测试与验收

- `npx tsc --noEmit` 通过
- `npm test`：48/48 通过
- `npm run build` 通过
- 浏览器 E2E：从故事馆进入陈映真，走完 15 次选择，验证：
  - CH-1A A → 2-A 复诊患者文本
  - CH-1B A → 2-B 低精力基线
  - CH-2B A → 2-C/3-A 家庭饭桌与“精力账”回响
  - CH-3A A → 3-B 统筹人、3-C/4-B/5-A 路线文本
  - CH-2C A → 3-C/5-C 明信片
  - CH-4A A → 4-C 沈嘉对话
  - CH-4B A → 5-B 交接基础
  - 结局：`longer-reach`，分析/损失/Coach 正常
- 截图与日志：`docs/chen-v2.3/`

## 测试 fixture 说明

`scripts/fixtures/chen-yingzhen-legacy.ts` 是**冻结的旧版故事 fixture**，只供 `personal-reflection` 测试使用；线上故事以 `content/stories/chen-yingzhen-half.ts` 为准。这样编辑内容更新不会破坏回望引擎的回归测试。

## 注意

- 版本从 `1.0.0` 升到 `2.3.0`。`restoreJourney` 按选项 id 还原旧存档；旧版陈映真存档中的部分选项 id 已不存在，可能无法继续，这是内容重构的预期代价。
- 有少数 3A 路线 + 5B 去向组合没有专属结局，会落到 `still-inside` fallback；如需每个组合都有专属结尾，可以后续补 ending。
- CH-3B 的双 fork 是测试兼容层；玩家只会看到自己路线对应的一个。
