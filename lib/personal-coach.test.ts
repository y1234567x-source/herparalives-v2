import assert from "node:assert/strict";
import test from "node:test";
import { creationSchema, issueSchema, situationGap } from "./personal-creation.ts";
import { officialSampleBundle } from "../content/stories/official-sample.ts";
import { adaptPersonalPremise, demoProfile, redactPlaces, sampleProfile, groundProfile, isStockQuestion, normalizeCoachClarification, respondAsCoach } from "./personal-coach.ts";
import { sampleStory } from "../content/stories/sample.ts";

test("a short note asks for length, and a long empty note names what is missing", () => {
  assert.match(situationGap(["哈哈哈哈"]) ?? "", /还短了一点/);
  assert.match(situationGap(["哈".repeat(20)]) ?? "", /发生了什么/);
  assert.equal(situationGap(["我刚失恋，心里空空的，不知道要不要再联系他一次。"]), undefined);
});

test("legacy creation drafts still parse without the newer fields", () => {
  const parsed = creationSchema.parse({
    category: "其他",
    originalQuestion: "我该如何面对刚结束的感情？",
    explorationTheme: "看清失去之后还能留下什么",
    preferences: [3, 3, 2, 5],
    profile: {
      name: "她", portrait: "moon", age: "三十岁上下", occupation: "生活中的她", stage: "感情刚结束",
      situation: "她刚失恋", relations: "前任还在城里", resources: "朋友还在", constraints: "她还没准备好再开始",
      fixedFacts: "故事从失恋出发",
    },
  });
  assert.equal(parsed.intention, "");
  assert.equal(parsed.sourceSituation, "");
  assert.equal(parsed.dialogue.length, 0);
});

test("the coach echoes her words and steers nonsense back", () => {
  const first = respondAsCoach({ situation: "我刚失恋，心里空空的", answers: [] });
  assert.match(first.question, /失恋/);
  assert.doesNotMatch(first.question, /她/);
  assert.equal(isStockQuestion(first.question), false);
  const noise = respondAsCoach({ situation: "我刚失恋，心里空空的", answers: [{ question: first.question, answer: "哈哈哈哈" }] });
  assert.match(noise.question, /失恋|回到/);
  assert.doesNotMatch(noise.question, /她/);
});

test("the coach asks about the real dilemma and rephrases confusion", () => {
  const situation = "我今年28岁，工作一直比较稳定。公司想让我接管理的位置，可我又想自己创业。我担心失去稳定的收入，不确定这是真的兴趣，还是只想逃避现在的生活。我不想冲动做决定，也不想过一种被别人安排好的生活。";
  const first = respondAsCoach({ situation, answers: [] });
  assert.doesNotMatch(first.question, /28|她/);
  assert.match(first.question, /创业/);
  assert.match(first.question, /收入|稳定/);
  const second = respondAsCoach({ situation, answers: [{ question: first.question, answer: "稳定的收入" }] });
  assert.doesNotMatch(second.question, /没法当作没发生过|她/);
  assert.match(second.question, /你/);
  assert.match(second.question, /稳定的收入/);
  const third = respondAsCoach({ situation, answers: [
    { question: first.question, answer: "稳定的收入" },
    { question: second.question, answer: "什么意思" },
  ] });
  assert.match(third.question, /换个说法|你/);
  assert.match(third.question, /创业/);
  assert.match(third.question, /收入/);
  assert.doesNotMatch(third.question, /她|没法当作/);
});

test("a fixture about work adopts a heartbroken premise", () => {
  const adapted = adaptPersonalPremise({
    story: sampleStory,
    originalQuestion: "旧问题",
    explorationTheme: "旧主题",
    intention: "未设置体验意图",
    portrait: "moon",
  }, {
    sourceSituation: "我刚失恋，心里还空着，不知道要不要联系他。",
    intention: "看清失去之后我还想留下什么",
    originalQuestion: "失恋之后，我要怎样过接下来的日子？",
    explorationTheme: "故事从感情结束的那一夜出发。",
    lifeNotes: { lifeStage: "", crossroads: "要不要再联系他", bonds: "", longing: "害怕自己回不去", unlived: "" },
    dialogue: [],
  });
  assert.equal(adapted.story.card.name, sampleStory.card.name);
  assert.equal(adapted.story.chapters[0].title, sampleStory.chapters[0].title);
  assert.match(adapted.story.chapters[0].forks[0].scenes[0], /失恋/);
  assert.match(adapted.story.chapters[0].forks[0].scenes[0], /不是按这段处境新写的/);
  assert.doesNotMatch(adapted.explorationTheme, /深圳|武汉/);
});

test("the official sample never splices her words into Zhou Wan's chapters", () => {
  const before = officialSampleBundle.story.chapters[0].forks[0].scenes.join("\n");
  const adapted = adaptPersonalPremise(officialSampleBundle, {
    sourceSituation: "我在深圳做律师，周末要回武汉照顾父母。",
    intention: "看清先试一次会失去什么",
    originalQuestion: "我能不能先试一次，同时保住周末？",
    explorationTheme: "在深圳和武汉之间做选择。",
    lifeNotes: { lifeStage: "", crossroads: "", bonds: "", longing: "", unlived: "" },
    dialogue: [],
  });
  assert.equal(adapted.story.chapters[0].forks[0].scenes.join("\n"), before);
  assert.doesNotMatch(JSON.stringify(adapted.story.chapters), /律师|深圳|武汉/);
  assert.match(adapted.originalQuestion, /周末/);
  assert.doesNotMatch(adapted.explorationTheme, /深圳|武汉/);
});

test("the sample confirmation stays 周晚 even if she wrote another job", () => {
  const profile = sampleProfile("我今年34岁，在深圳做律师，武汉的父母需要长期照护，我和合伙人之间还在犹豫。", {}, "moon");
  assert.equal(profile.name, "周晚");
  assert.equal(profile.occupation, "书店选书人");
  assert.doesNotMatch(profile.situation + profile.occupation, /律师|陈映真/);
  assert.match(profile.situation, /官方示例人物周晚/);
  assert.equal(
    redactPlaces("在深圳做律师已经六年，两人都在武汉。留在深圳冲这一年，武汉的父母需要长期照护"),
    "做律师已经六年，父母需要长期照护。",
  );
  assert.doesNotMatch(redactPlaces("在深圳做律师已经六年，两人都在武汉。"), /在做|两人都在|留在冲/);
});


test("personal role details reflect her situation and Coach answers", () => {
  const situation = "我在社区图书馆工作，最近同事邀请我周末参与流动阅读项目，馆里排班很紧。";
  const context = { dialogue: [{ question: "你手里有什么？", answer: "朋友愿意帮我顶一次班。" }] };
  const draft = demoProfile(situation, context, "moon");
  assert.match(draft.relations, /同事邀请/);
  assert.match(draft.resources, /顶一次班/);
  assert.match(draft.constraints, /排班很紧/);
  assert.match(draft.fixedFacts, /社区图书馆|流动阅读/);
  const ai = groundProfile({ ...draft, relations: "受到邻居反对", constraints: "需要还信用卡" }, situation, context);
  assert.doesNotMatch(ai.relations + ai.constraints, /邻居|信用卡/);
  assert.match(ai.constraints, /排班很紧/);
  const unrelated = demoProfile("我想过一种不一样的生活。", {}, "moon");
  assert.ok(unrelated.name && unrelated.age && unrelated.occupation && unrelated.relations && unrelated.resources);
  const inferred = groundProfile({ ...unrelated, resources: "手里有一段可用的空余时间。", fixedFacts: "她已经签了三年租约。" },
    "我想过一种不一样的生活。", {});
  assert.match(inferred.resources, /空余时间/);
  assert.doesNotMatch(inferred.fixedFacts, /租约/);
});

test("the local Coach carries the replies into the confirmed direction and stops after two useful answers", () => {
  const situation = "我在社区图书馆工作，最近有人邀请我参与流动阅读项目，我不确定该答应还是先试一场。";
  const opening = respondAsCoach({ situation, answers: [] });
  const first = { question: opening.question, answer: "同事愿意帮我顶一次班。" };
  const next = respondAsCoach({ situation, answers: [first] });
  assert.match(next.question, /顶一次班/);
  const summary = respondAsCoach({ situation, answers: [first, { question: next.question, answer: "周日半天要留给写作。" }] });
  assert.equal(summary.question, "");
  assert.match(summary.explorationTheme, /顶一次班/);
  assert.match(summary.explorationTheme, /半天要留给写作/);
});

test("the AI Coach replaces a long hypothetical question and wraps up after two useful replies", () => {
  const issue = issueSchema.parse({ category: "职业与发展", situation: "印刷店邀请我接新店管理工作，但我也想继续周三晚上的版画课，不知道能不能试一个月。" });
  const model = { question: "她会误会你吗？如果你留下，那些没刻完的木板会让你想起什么？",
    originalQuestion: "我想试一个月，同时保住版画课。", explorationTheme: "先确定周三能否轮班。" };
  const first = normalizeCoachClarification(model, issue, []);
  assert.notEqual(first.question, model.question);
  const final = normalizeCoachClarification(model, issue, [
    { question: first.question, answer: "同事只愿意轮一次周三。" },
    { question: "哪一晚最需要换班？", answer: "开学第一周不能缺席。" },
  ]);
  assert.equal(final.question, "");
  assert.equal(final.explorationTheme, model.explorationTheme);
});
