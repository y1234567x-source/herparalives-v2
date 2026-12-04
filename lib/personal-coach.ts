import type { CoachClarification, Issue, LifeNotes, Profile } from "./personal-creation.ts";
import type { PersonalStory } from "./personal-reflection.ts";
import { THEMES } from "./personal-creation.ts";

export type CoachTurn = { question: string; answer: string };
export type CreationNotes = {
  sourceSituation: string;
  intention: string;
  originalQuestion: string;
  explorationTheme: string;
  lifeNotes: LifeNotes;
  dialogue: CoachTurn[];
};

const stockQuestion = /^(?:你)?(?:最在意什么|想探索什么|希望看清什么|有什么想说的)[？?。]?$|没法当作没发生过/;

export function contentTokens(text: string) {
  const chunks = text.split(/[，。！？、；\s,.!?;：:""「」『』]/u).map((item) => item.trim()).filter((item) => item.length >= 2);
  const picked = chunks.length ? chunks : [];
  if (!picked.length) {
    const compact = text.replace(/[^\p{L}\p{N}]/gu, "");
    for (let index = 0; index < compact.length - 1; index += 2) picked.push(compact.slice(index, index + 2));
  }
  return [...new Set(picked.map((item) => item.slice(0, 12)))].slice(0, 6);
}

export function isThin(text: string) {
  const characters = [...text.replace(/[^\p{L}\p{N}]/gu, "")];
  return characters.length < 2 || new Set(characters).size <= 2 || /^(.{1,3})\1+$/u.test(characters.join(""));
}

export function isStockQuestion(question: string) {
  return stockQuestion.test(question.trim());
}

export function normalizeCoachClarification(value: CoachClarification, issue: Issue, answers: CoachTurn[]): CoachClarification {
  const question = value.question.trim();
  if (answers.length >= 3 || answers.filter(({ answer }) => substantiveAnswer(answer)).length >= 2)
    return { ...value, question: "" };
  const repeated = answers.some((turn) => turn.question.trim() === question);
  const multiple = (question.match(/[？?]/g)?.length ?? 0) > 1;
  if (question.length > 65 || multiple || repeated || isStockQuestion(question))
    return { ...value, question: respondAsCoach({ ...issue, answers }).question };
  return value;
}

export function keywords(text: string) {
  return contentTokens(text).filter((token) => token.length >= 2);
}

export function reflects(source: string, text: string) {
  const keys = keywords(source);
  if (!keys.length || !text.trim()) return !keys.length;
  return keys.some((key) => text.includes(key.slice(0, Math.min(4, key.length))));
}

export function composeSituation(parts: {
  situation?: string; lifeStage?: string; crossroads?: string; bonds?: string; longing?: string; unlived?: string;
}) {
  return [
    parts.lifeStage && `这阵子的生活：${parts.lifeStage}`,
    parts.crossroads && `眼前的路口：${parts.crossroads}`,
    parts.bonds && `身边的人与限制：${parts.bonds}`,
    parts.longing && `渴望或害怕：${parts.longing}`,
    parts.unlived && `还没走的路：${parts.unlived}`,
    parts.situation,
  ].filter(Boolean).join("\n");
}

export function inferCategory(text: string): (typeof THEMES)[number] {
  if (/恋|分手|喜欢的人|伴侣|婚姻|爱人|复合/.test(text)) return "亲密关系";
  if (/父母|孩子|家人|照顾/.test(text)) return "家庭与责任";
  if (/辞职|工作|上班|职业|同事|升职/.test(text)) return "职业与发展";
  if (/自由|独处/.test(text)) return "自由与自我";
  if (/离开|搬家|转折|重新开始/.test(text)) return "人生转折";
  return "其他";
}

function firstClause(text: string) {
  return text.split(/[。！？\n]/u).map((item) => item.trim()).find(Boolean) ?? "";
}

function clip(text: string, max: number) {
  const value = text.trim();
  return value.length > max ? value.slice(0, max - 1) + "…" : value;
}

const PLACE = "深圳|北京|上海|广州|武汉|杭州|成都|南京|重庆|天津|西安|苏州|郑州|长沙|青岛|合肥|福州|厦门|昆明|大连|沈阳|哈尔滨|济南|宁波|无锡|香港|澳门|台北|[\\u4e00-\\u9fff]{2,6}(?:省|市|区|县)";

/** 去掉地名，并丢掉因此变得不完整的分句，留下还能读通的句子。 */
export function redactPlaces(text: string) {
  const clauses = text.split(/[，。！？；\n]/u).map((item) => item.trim()).filter(Boolean);
  const kept = clauses.flatMap((clause) => {
    let sentence = clause
      .replace(new RegExp(`在(?:${PLACE})(?=做|当|从事)`, "g"), "")
      .replace(new RegExp(`留在(?:${PLACE})`, "g"), "")
      .replace(new RegExp(`(?:都在|人在|住在|回到|来到|去到|到了?)(?:${PLACE})`, "g"), "")
      .replace(new RegExp(`(?:${PLACE})的`, "g"), "")
      .replace(new RegExp(PLACE, "g"), "")
      .replace(/^在(?=做|当|从事)/, "")
      .replace(/(?:在|去|到|回|从|向|的)+$/u, "")
      .replace(/^(?:的|地|得)/, "")
      .trim();
    if (sentence.length < 6 && !/想|做|需要|照顾|律师|父母|犹豫|工作/.test(sentence)) return [];
    if (sentence.length < 4) return [];
    if (/^(?:两人都|大家都|人都|都|在|和|与)/.test(sentence)) return [];
    if (/(?:在|的|和|与|留)$/.test(sentence)) return [];
    return [sentence];
  });
  if (!kept.length) return "看清这件事里，哪一步先走得动。";
  return kept.join("，") + (/[。！？]$/.test(kept.at(-1) ?? "") ? "" : "。");
}

function clausesOf(text: string) {
  return text.split(/[，。！？；\n]/u).map((item) => item.trim()).filter(Boolean);
}

function isIntroClause(clause: string) {
  return /今年?\s*\d+\s*岁|\d+\s*岁|我今年|工作一直|工作稳定/.test(clause) && !/但|却|担心|不确定|不想|想|怕/.test(clause);
}

function dilemma(text: string) {
  const want = (text.match(/(?:又想|也想|想要)([^，。；\n]{2,12})/) ?? text.match(/想([^，。；\n]{2,12})/))?.[1]?.trim();
  const worry = text.match(/(?:担心|害怕|怕)(?:失去|丢掉)?([^，。；\n]{2,12})/)?.[1]?.trim();
  if (want && worry) return { want, worry };
}

function topicOf(text: string) {
  const clauses = clausesOf(text).filter((clause) => !isIntroClause(clause));
  const dilemmaClause = clauses.find((clause) => /不确定|犹豫|不知道|要不要|舍不得|又想|还是/.test(clause));
  return clip(dilemmaClause ?? clauses[0] ?? "", 35);
}

function confused(text: string) {
  return /什么意思|没看懂|不明白|听不懂|没懂|啥意思/.test(text.trim());
}

export function substantiveAnswer(text: string) {
  return !isThin(text) && !confused(text) && !/^(?:不知道|没想好|不确定|不清楚|随便)[。！…]*$/.test(text.trim());
}

export function respondAsCoach(input: {
  situation: string;
  lifeStage?: string;
  crossroads?: string;
  bonds?: string;
  longing?: string;
  unlived?: string;
  intention?: string;
  answers: CoachTurn[];
}) {
  const source = composeSituation(input);
  const last = input.answers.at(-1)?.answer ?? "";
  const useful = input.answers.map(({ answer }) => answer.trim()).filter(substantiveAnswer);
  const sides = dilemma(source);
  const topic = topicOf(source);
  const turn = input.answers.length;
  const originalQuestion = sides
    ? `如果想${sides.want}，还能保住${sides.worry}吗？`
    : `面对「${clip(topic || source, 60)}」，下一步可以怎么选？`;
  const premise = sides ? `想${sides.want}，又担心失去${sides.worry}。` : clip(source, 146).replace(/[。！？]+$/, "") + "。";
  const explorationTheme = useful.length
    ? `${premise} 你在对话中补充了「${useful.map((answer) => clip(answer.replace(/[。！？]+$/, ""), 42)).join("」「")}」。故事会从这些细节展开。`
    : premise;
  const pack = (question: string) => ({
    question,
    originalQuestion: clip(redactPlaces(originalQuestion) || "下一步可以怎么选？", 240),
    explorationTheme: clip(redactPlaces(explorationTheme) || "看清这件事里，哪一步先走得动。", 240),
  });
  if (turn >= 3 || useful.length >= 2) return pack("");
  if (turn > 0 && confused(last)) {
    return pack(sides
      ? `我换个说法：如果你真的去${sides.want}，${sides.worry}会在哪一步受影响？`
      : "我换个说法：如果明天就要做个决定，你会先做哪件小事？");
  }
  if (turn > 0 && !substantiveAnswer(last)) {
    return pack("我们先回到刚才这件事。最近发生了什么，让你又开始考虑这个选择？");
  }
  if (turn === 0) {
    return pack(sides
      ? `你想${sides.want}，也担心失去${sides.worry}。如果只迈出第一步，你打算怎么做？`
      : topic
        ? `你提到「${topic}」。如果明天要为这件事做点什么，你会先做哪一步？`
        : "如果你明天要为这件事做点什么，会先做哪一步？");
  }
  return pack(`你刚才写了「${clip(last.replace(/[。！？]+$/, ""), 30)}」。这一步最可能被什么卡住？`);
}

type ProfileContext = {
  lifeStage?: string;
  bonds?: string;
  dialogue?: CoachTurn[];
};

function groundedDetails(source: string, context: ProfileContext) {
  const original = clausesOf(source);
  const answers = context.dialogue?.flatMap(({ answer }) => clausesOf(answer)) ?? [];
  const clauses = [...original, ...answers];
  const constraint = /每月|每周|一个月|第.{1,4}天|还贷|房贷|学费|排班|工时|通勤|照顾|不能|没办法|不够|只剩|有限|需要.{0,7}同意|预算|时间紧|先保住|担心|害怕/;
  const resource = /积蓄|存款|储蓄|有人愿意|愿意帮|愿意借|支持|手头还有|手里有|可以借|可调用|可以动用|空余|空闲|可用|留出|能帮|有.{0,10}(?:缓冲|预算|时间|经验)/;
  const people = /邀请|老板|同事|主管|领导|朋友|合伙人|邻居|父母|妈妈|爸爸|伴侣|对象|爱人|前任|妹妹|姐姐|孩子|家人/;
  function collect(pattern: RegExp, items = clauses) {
    return clip([...new Set(items.filter((clause) => pattern.test(clause)))].slice(0, 3).join("。"), 240);
  }
  return {
    relations: clip(context.bonds || collect(people), 240),
    resources: collect(resource, clauses.filter((clause) => !/没有|用完了|不够|不能借|不愿意帮|不支持/.test(clause))),
    constraints: collect(constraint),
    fixedFacts: collect(/已经|最近|那天|收到|邀请|提出|刚刚|刚分手|分手了|辞职了|离职了|正在|目前|我在.{1,18}工作/, original),
  };
}

export function groundProfile(profile: Profile, source: string, context: ProfileContext): Profile {
  const details = groundedDetails(source, context);
  const supportingText = [source, ...(context.dialogue?.map(({ answer }) => answer) ?? [])].join("。");
  return {
    ...profile,
    situation: reflects(source, profile.situation) ? profile.situation : clip(source, 240) || profile.situation,
    relations: details.relations || profile.relations,
    resources: details.resources || profile.resources,
    constraints: details.constraints || profile.constraints,
    fixedFacts: details.fixedFacts || (reflects(supportingText, profile.fixedFacts) && supportingText.includes(profile.fixedFacts)
      ? profile.fixedFacts : clip(firstClause(source), 240) || "沿用已确认的故事起点。"),
  };
}

const occupations = /律师|医生|教师|老师|护士|设计师|工程师|会计|记者|编辑|顾问|程序员|产品经理|学生|公务员|研究员/;

/** 未登录示例的确认页：人物固定为陈映真，职业若她写明了就照写，不显示「暂不设限」。 */
export function sampleProfile(source: string, context: ProfileContext, portrait: Profile["portrait"]): Profile {
  const text = source.trim() || "她正站在自己的生活里。";
  const occupation = text.match(occupations)?.[0]
    ?? text.match(/我在([^，。；]{1,16})工作/u)?.[1]
    ?? "见示例正文";
  return {
    name: "陈映真",
    portrait,
    age: text.match(/\d{2}\s*岁/u)?.[0] ?? "成年",
    occupation,
    stage: "官方示例",
    situation: clip(`官方示例人物是陈映真。你的处境只接在开头：${text}`, 240),
    relations: "后文里的人属于《陈映真》，不是按你写下的家人重写的。",
    resources: "临床训练、导师和病人是示例正文里的条件。",
    constraints: "门诊、家庭和身体的限制来自示例，不会改成你的职业。",
    fixedFacts: "人物姓名保持陈映真。",
  };
}

export function demoProfile(source: string, context: ProfileContext, portrait: Profile["portrait"]): Profile {
  const text = source.trim() || "她正站在自己的生活里。";
  return groundProfile({
    name: "周宁",
    portrait,
    age: text.match(/\d{2}\s*岁/u)?.[0] ?? "成年",
    occupation: clip(text.match(/我在([^，。；]{1,16})工作/u)?.[1] ?? "职业暂不设限", 240),
    stage: clip(context.lifeStage || firstClause(text), 240),
    situation: clip(text, 240),
    relations: "先围绕处境中已经出现的人展开。",
    resources: "可以先用一次小尝试收集信息。",
    constraints: "还需要知道尝试之后会发生什么。",
    fixedFacts: clip(firstClause(text), 240),
  }, text, context);
}

export function adaptPersonalPremise(bundle: PersonalStory, notes: CreationNotes): PersonalStory {
  const source = notes.sourceSituation.trim();
  if (!source) return bundle;
  const story = structuredClone(bundle.story);
  const fork = story.chapters[0]?.forks[0];
  const bridge = `${clip(firstClause(source), 80)}。这是你写下的处境。下面仍是官方示例《${story.card.name}》，不是按这段处境新写的。`;
  if (fork && !fork.scenes.some((scene) => scene.startsWith(clip(firstClause(source), 40)))) {
    fork.scenes = [bridge, ...fork.scenes];
  }
  return {
    ...bundle,
    intention: notes.intention.trim() || bundle.intention,
    originalQuestion: redactPlaces(notes.originalQuestion.trim()) || notes.originalQuestion.trim() || bundle.originalQuestion,
    explorationTheme: redactPlaces(notes.explorationTheme.trim()) || notes.explorationTheme.trim() || bundle.explorationTheme,
    story,
  };
}
