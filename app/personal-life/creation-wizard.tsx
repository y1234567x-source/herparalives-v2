"use client";

import { useEffect, useRef, useState } from "react";
import {
  creationSchema, emptyProfile, PORTRAITS, PREFERENCES, PRESETS, situationCharacters, situationFeedback,
  type CoachClarification, type Creation, type Issue, type Profile,
} from "@/lib/personal-creation";
import {
  composeSituation, demoProfile, groundProfile, inferCategory, redactPlaces, respondAsCoach, sampleProfile, type CreationNotes,
} from "@/lib/personal-coach";
import type { GenerationSummary } from "@/server/personal-generation-store";
import { launchRequest } from "./launch-request";
import CreationDialog from "./creation-dialog";
import { portraits } from "./reflection";
import SpeechInput from "./speech-input";

const NOTES_KEY = "herpara-demo-notes";
const WIZARD_DRAFT_KEY = "herpara-wizard-draft";

function readWizardDraft() {
  if (typeof window === "undefined") return null;
  try {
    const raw = sessionStorage.getItem(WIZARD_DRAFT_KEY);
    if (!raw) return null;
    const data = JSON.parse(raw) as { situation?: string; step?: number; intention?: string };
    if (!data.situation?.trim()) return null;
    return data;
  } catch { return null; }
}
const illustrations = {
  tarot: "盘发穿深蓝衬衫的她",
  silhouette: "短发背帆布包的她",
  vortex: "短发穿锈红毛衣的她",
  moon: "齐肩短发穿大衣的她",
  dawn: "花白短发拿书的她",
} as const;
const titles = ["你正在犹豫什么？", "顺着你的话，找到岔路", "认识故事里的人", "选一种故事气质"];
const steps = ["写下处境", "找到方向", "认识角色", "故事气质"];
const moodNotes: Record<keyof typeof PRESETS, string> = {
  温柔探索: "留一点喘息的空间，慢慢看清在意的事。",
  真实人生: "在生活的限制里，做一些说得通却不容易的选择。",
  未知旅程: "让意料之外的变化走到陌生的地方。",
  深度探索: "靠近两难，看看愿意为重要的事付出什么。",
};
const mainFields = { name: "虚构姓名", occupation: "职业", situation: "故事起点" } as const;
const backgroundFields = { age: "年龄段", stage: "人生阶段", relations: "主要人物关系", resources: "已有的资源",
  constraints: "现实约束", fixedFacts: "沿用的事实" } as const;
const writingCues = [
  "你现在过着怎样的日子？",
  "有什么放不下，或正在两件事之间？",
  "你希望看清什么？",
];
const defaultIssue: Issue = {
  category: "其他", situation: "", question: "", lifeStage: "", crossroads: "", bonds: "",
  longing: "", unlived: "", intention: "",
};
const initialClarification: CoachClarification = { question: "", originalQuestion: "", explorationTheme: "" };

function remember(notes: CreationNotes) {
  sessionStorage.setItem(NOTES_KEY, JSON.stringify(notes));
}

export default function CreationWizard({ id, draft, remaining, modelAvailable, demo = false, onExit, onJob, request = launchRequest }: {
  id: string; draft?: Creation; remaining: number; modelAvailable: boolean; demo?: boolean;
  onExit: () => void; onJob: (job: GenerationSummary) => void;
  request?: typeof launchRequest;
}) {
  const savedDraft = draft ? null : readWizardDraft();
  const [step, setStep] = useState(draft ? 2 : 0);
  const [issue, setIssue] = useState<Issue>(draft ? {
    ...defaultIssue, category: draft.category, intention: draft.intention, ...draft.lifeNotes,
  } : { ...defaultIssue, situation: savedDraft?.situation ?? "", intention: savedDraft?.intention ?? "" });
  const [consent, setConsent] = useState(Boolean(draft) || demo);
  const [clarification, setClarification] = useState<CoachClarification>(draft
    ? { originalQuestion: draft.originalQuestion, explorationTheme: draft.explorationTheme, question: "" } : initialClarification);
  const [answers, setAnswers] = useState<{ question: string; answer: string }[]>(draft?.dialogue ?? []);
  const [summaryOpen, setSummaryOpen] = useState(false);
  const [unlockOpen, setUnlockOpen] = useState(false);
  const [selectedPortrait, setSelectedPortrait] = useState<Profile["portrait"] | undefined>(draft?.profile.portrait);
  const [answer, setAnswer] = useState("");
  const [profile, setProfile] = useState<Profile>(draft?.profile ?? emptyProfile);
  const [suggestedProfile, setSuggestedProfile] = useState<Profile>(draft?.profile ?? emptyProfile);
  const [editingBackground, setEditingBackground] = useState(false);
  const [profileDirection, setProfileDirection] = useState(draft ? JSON.stringify([draft.originalQuestion, draft.explorationTheme, draft.intention]) : "");
  const [stale, setStale] = useState(false);
  const [preferences, setPreferences] = useState<Creation["preferences"]>(draft?.preferences ?? [...PRESETS["真实人生"]]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [hint, setHint] = useState("");
  const [saved, setSaved] = useState(false);
  const hintRef = useRef<HTMLParagraphElement>(null);
  const asked = useRef(false);
  useEffect(() => {
    if (draft) return;
    sessionStorage.setItem(WIZARD_DRAFT_KEY, JSON.stringify({ situation: issue.situation, intention: issue.intention }));
  }, [draft, issue.situation, issue.intention]);

  function notes(input = clarification): CreationNotes {
    return {
      sourceSituation: composeSituation(issue),
      intention: issue.intention,
      originalQuestion: input.originalQuestion,
      explorationTheme: input.explorationTheme,
      lifeNotes: { lifeStage: issue.lifeStage, crossroads: issue.crossroads, bonds: issue.bonds, longing: issue.longing, unlived: issue.unlived },
      dialogue: answers,
    };
  }
  function updateIssue(next: Issue) {
    setIssue(next);
    setHint("");
    asked.current = false;
    setClarification(initialClarification);
    setAnswers([]);
    setAnswer("");
    if (profile.name) setStale(true);
  }
  async function perform(action: () => Promise<void>) {
    setBusy(true); setError(""); setSaved(false);
    try { await action(); }
    catch (cause) { setError(cause instanceof Error ? cause.message : "暂时无法继续。"); }
    finally { setBusy(false); }
  }
  function applyCoach(nextAnswers: { question: string; answer: string }[], value: CoachClarification) {
    setClarification(value);
    setAnswers(nextAnswers);
    setAnswer("");
    if (profile.name && nextAnswers !== answers) setStale(true);
    if (!value.question) setSummaryOpen(true);
  }
  function clarify(nextAnswers = answers) {
    const local = respondAsCoach({ ...issue, answers: nextAnswers });
    if (demo || !consent || !modelAvailable) { applyCoach(nextAnswers, local); return; }
    return perform(async () => {
      let value = local;
      try {
        const response = await request<{ value: CoachClarification }>({ action: "coach", consent, issue, answers: nextAnswers });
        value = response.value;
      } catch { value = local; }
      applyCoach(nextAnswers, value);
    });
  }
  function generateProfile(input = clarification) {
    const source = composeSituation(issue);
    const direction = JSON.stringify([input.originalQuestion, input.explorationTheme, issue.intention]);
    const portrait = selectedPortrait ?? profile.portrait;
    const profileContext = { ...notes(input).lifeNotes, dialogue: answers };
    function useProfile(value: Profile) {
      setProfile(value);
      setSuggestedProfile(value);
      setProfileDirection(direction);
      setStale(false);
    }
    if (demo || !consent || !modelAvailable) {
      useProfile(demo ? sampleProfile(source, profileContext, portrait) : demoProfile(source, profileContext, portrait));
      if (demo) remember(notes(input));
      return;
    }
    return perform(async () => {
      try {
        const { value } = await request<{ value: Profile }>({
          action: "profile", consent, category: issue.category, clarification: { ...input, question: "" }, portrait,
          intention: issue.intention, sourceSituation: source, lifeNotes: notes(input).lifeNotes, dialogue: answers,
        });
        useProfile(groundProfile({ ...value, portrait }, source, profileContext));
      } catch {
        useProfile(demoProfile(source, profileContext, portrait));
        setHint("暂时无法生成角色，已按你的输入整理了一份可编辑的设定。");
      }
    });
  }

  async function send(action: "draft" | "enqueue") {
    const packet = notes();
    const data = creationSchema.safeParse({
      category: issue.category, originalQuestion: clarification.originalQuestion,
      explorationTheme: clarification.explorationTheme, profile, preferences,
      intention: packet.intention,
      ...(demo && { sourceSituation: packet.sourceSituation, lifeNotes: packet.lifeNotes, dialogue: packet.dialogue }),
    });
    if (!data.success) { setError("角色和想看清的方向还没写全。"); return; }
    if (!demo && !consent) { setError("若愿意，勾上那一句：用这些话来写这段故事。"); return; }
    if (demo) remember(packet);
    await perform(async () => {
      const { job } = await request<{ job: GenerationSummary }>({ action, id, consent: true, creation: data.data });
      if (action === "enqueue") {
        sessionStorage.removeItem(WIZARD_DRAFT_KEY);
        onJob(job);
      } else setSaved(true);
    });
  }
  async function judgeSituation(text: string) {
    const local = situationFeedback(text);
    if (local?.kind === "short") return local.message;
    if (!demo && modelAvailable && consent) {
      try {
        const response = await request<{ value: { ok: boolean; missing: string } }>({
          action: "assess", consent: true, situation: text,
        });
        if (!response.value.ok) return response.value.missing || local?.message || "还可以写清楚：发生了什么、谁参与、你在哪两件事之间犹豫。";
        return;
      } catch {
        return local?.message;
      }
    }
    return local?.message;
  }
  async function next() {
    setError("");
    if (step === 0) {
      setBusy(true);
      setHint("");
      let message: string | undefined;
      try { message = await judgeSituation(issue.situation.trim()); }
      finally { setBusy(false); }
      if (message) {
        setHint(message);
        requestAnimationFrame(() => hintRef.current?.scrollIntoView({ block: "nearest" }));
        return;
      }
      setIssue({ ...issue, category: inferCategory(issue.situation) });
      if (demo) setConsent(true);
    }
    if (step === 1) { openSummary(); return; }
    if (step === 2 && !selectedPortrait) { setError("请先选择一张角色形象。"); return; }
    if (step === 2) {
      const completed = { ...profile };
      for (const key of Object.keys({ ...mainFields, ...backgroundFields }) as (keyof typeof mainFields | keyof typeof backgroundFields)[]) {
        if (!completed[key].trim()) completed[key] = suggestedProfile[key];
      }
      if (!creationSchema.shape.profile.safeParse(completed).success) {
        setError("人物设定还没准备好，请重试。"); return;
      }
      setProfile(completed);
    }
    setStep(step + 1);
    window.scrollTo(0, 0);
  }

  useEffect(() => {
    if (step !== 1 || asked.current || clarification.question || clarification.explorationTheme || answers.length) return;
    asked.current = true;
    clarify();
  }, [step]);

  function openSummary() {
    const local = respondAsCoach({ ...issue, answers });
    setClarification((current) => ({
      question: "",
      originalQuestion: current.originalQuestion || local.originalQuestion,
      explorationTheme: current.explorationTheme || local.explorationTheme,
    }));
    setSummaryOpen(true);
  }

  function profileField(key: Exclude<keyof Profile, "portrait">, label: string) {
    const props = {
      value: profile[key],
      maxLength: key === "name" ? 24 : 240,
      onChange: (event: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) =>
        setProfile({ ...profile, [key]: event.target.value }),
    };
    return <label key={key} className={key === "situation" ? "pl-profile-premise" : undefined}>{label}
      {key === "name" || key === "age" || key === "occupation"
        ? <input {...props} readOnly={demo} />
        : <textarea {...props} rows={3} readOnly={demo} />}
    </label>;
  }

  const privacy = demo
    ? "试玩使用模拟故事，请填写虚构内容。"
    : "同意后，处境会先过滤常见联系方式，再用于 AI 检查和追问。保存草稿或开始生成时，仅保存你确认的方向、心意和虚构角色设定。请省略真实姓名和地点。";

  return <section className="reader pl-create" aria-labelledby="creation-title">
    <ol className="pl-stepper" aria-label="创建进度">
      {steps.map((name, i) => <li key={name} aria-current={step === i ? "step" : undefined} data-complete={step > i || undefined}>
        <span aria-hidden="true">{step > i ? "✓" : i + 1}</span>{name}
      </li>)}
    </ol>
    <div className="pl-create-main">
    <h1 id="creation-title">{titles[step]}</h1>
    <fieldset disabled={busy}>
      {step === 0 && <>
        <p className="pl-create-lead">写一件你还在犹豫的事。不用一次写完。</p>
        <ul className="pl-writing-cues" id="pl-writing-cues">
          {writingCues.map((cue) => <li key={cue}>{cue}</li>)}
        </ul>
        <label htmlFor="pl-situation">写下这件事</label>
        <div className="pl-jelly-input">
          <div className="pl-jelly-field">
            <textarea id="pl-situation" rows={5} maxLength={500} aria-invalid={Boolean(hint)}
              aria-describedby={hint ? "pl-writing-cues pl-writing-privacy pl-writing-hint" : "pl-writing-cues pl-writing-privacy"}
              placeholder="可以从上面任意一句写起。" value={issue.situation}
              onChange={(event) => updateIssue({ ...issue, situation: event.target.value })} />
            <SpeechInput embedded onText={(text) => updateIssue({ ...issue, situation: [issue.situation.trim(), text].filter(Boolean).join("\n").slice(0, 500) })} />
          </div>
          <span className="pl-count">{situationCharacters([issue.situation]).length} 字 · {issue.situation.length}/500</span>
        </div>
        {hint && <p className="pl-hint" id="pl-writing-hint" role="alert" ref={hintRef}>{hint}</p>}
        <p className="pl-quiet-note" id="pl-writing-privacy">{privacy}</p>
        {!demo && <label className="pl-consent"><input type="checkbox" checked={consent} onChange={(event) => setConsent(event.target.checked)} />
          我同意按上述方式处理我的内容。
        </label>}
      </>}
      {step === 1 && <>
        <p className="pl-create-lead">补一两个会影响故事走向的细节。已经想清楚了，也可以直接确认方向。</p>
        <div className="pl-chat" aria-label="顺着你的话">
          {composeSituation(issue) && <p className="pl-chat-you">{composeSituation(issue)}</p>}
          {answers.map((turn, index) => <div className="pl-chat-turn" key={index}>
            <p className="pl-chat-coach">{turn.question}</p><p className="pl-chat-you">{turn.answer}</p>
          </div>)}
          {clarification.question && <p className="pl-chat-coach">{clarification.question}</p>}
          {!clarification.question && clarification.explorationTheme && <p className="pl-chat-coach">我把你写下的细节整理成了一个故事起点。你可以再改一改。</p>}
        </div>
        {!demo && !consent && <label className="pl-consent"><input type="checkbox" checked={consent} onChange={(event) => setConsent(event.target.checked)} />
          我同意按上述方式处理我的内容。
        </label>}
        {issue.situation && !clarification.question && !clarification.explorationTheme &&
          <button type="button" className="secondary" onClick={() => clarify()}>顺着这句话问下去</button>}
        {clarification.question && <div className="pl-chat-compose">
          <div className="pl-jelly-input">
            <label className="sr-only" htmlFor="pl-coach-answer">回复</label>
            <textarea id="pl-coach-answer" value={answer} maxLength={240} rows={2} placeholder="接着说…"
              onChange={(event) => setAnswer(event.target.value)} />
            <SpeechInput embedded onText={(text) => setAnswer((previous) => [previous.trim(), text].filter(Boolean).join(" ").slice(0, 240))} />
          </div>
          <button type="button" className="primary" disabled={!answer.trim()} onClick={() =>
            clarify([...answers, { question: clarification.question, answer }])}>发送</button>
        </div>}
      </>}
      {step === 2 && <>
        <p className="pl-create-lead">{demo
          ? "你要走进的是官方示例人物周晚，书店选书人。立绘只在这一页展示，不会改写她的职业和后文。"
          : "角色设定已经写好。选一张立绘，再看看有没有想改的地方。"}</p>
        {hint && <p className="pl-quiet-note" role="status">{hint}</p>}
        <div className="pl-character">
          <div className={"pl-portrait" + (selectedPortrait ? " has-preview" : "")}>{selectedPortrait ? <img className="pl-portrait-preview" src={portraits[selectedPortrait]} alt="虚构人物牌面预览" width={624} height={936} decoding="async" /> : <span aria-hidden="true">✧</span>}</div>
          <div><h2>选一张角色立绘</h2>
            <div className="pl-portrait-picker" aria-label="选择角色形象">
              {PORTRAITS.map((portrait) => <button type="button" key={portrait} aria-label={illustrations[portrait]}
                aria-pressed={selectedPortrait === portrait} onClick={() => { setSelectedPortrait(portrait); setProfile({ ...profile, portrait }); }}>
                <img src={portraits[portrait]} alt="" width={624} height={936} decoding="async" />
              </button>)}
            </div>
          </div>
        </div>
        <div className="pl-profile-heading">
          <h2>人物设定</h2>
        </div>
        <div className="pl-fields">{Object.entries(mainFields).map(([key, label]) => profileField(key as keyof typeof mainFields, label))}</div>
        <div className="pl-profile-heading pl-profile-background-heading">
          <h2>她的背景</h2>
          {!demo && <button type="button" className="pl-link" aria-expanded={editingBackground} aria-controls="pl-profile-background"
            onClick={() => setEditingBackground(!editingBackground)}>{editingBackground ? "完成修改" : "微调背景"}</button>}
        </div>
        <p className="pl-quiet-note">{demo
          ? "姓名、职业、故事起点和背景都固定为周晚的。这里不能改，后文也不会按你的职业重写。"
          : "已沿用你写明的事实，其余是为角色补上的虚构设定。请把真实姓名和地点改成虚构信息。"}</p>
        <div id="pl-profile-background">
          {editingBackground ? <div className="pl-fields">{Object.entries(backgroundFields).map(([key, label]) =>
            profileField(key as keyof typeof backgroundFields, label))}</div>
          : <dl className="pl-profile-background">{Object.entries(backgroundFields).map(([key, label]) => <div key={key}>
            <dt>{label}</dt><dd>{profile[key as keyof typeof backgroundFields] || suggestedProfile[key as keyof typeof backgroundFields]}</dd>
          </div>)}</dl>}
        </div>
      </>}
      {step === 3 && <>
        {demo && <p className="pl-quiet-note">这些气质和后面的细调只在这一页展示，示例后文不会按它们重写。</p>}
        <div className="pl-moods">{(Object.entries(PRESETS) as [keyof typeof PRESETS, readonly number[]][]).map(([name, values]) =>
          <button type="button" className="secondary" key={name}
            aria-pressed={values.every((value, index) => value === preferences[index])}
            onClick={() => setPreferences([...PRESETS[name]])}><strong>{name}</strong><small>{moodNotes[name]}</small></button>
        )}</div>
        <details><summary>细调故事气质</summary>{PREFERENCES.map((label, index) => <label key={label}>{label} · {preferences[index]}
          <input type="range" min={1} max={5} value={preferences[index]} onChange={(event) => setPreferences(
            preferences.map((value, item) => index === item ? Number(event.target.value) : value) as Creation["preferences"])} /></label>)}</details>
        {!demo && !consent && <label className="pl-consent"><input type="checkbox" checked={consent} onChange={(event) => setConsent(event.target.checked)} />
          我同意按上述方式处理我的内容。
        </label>}
      </>}
      <div className="pl-actions pl-create-actions">
        <button type="button" className="pl-link" onClick={step === 0 ? onExit : () => { setStep(step - 1); setError(""); setHint(""); window.scrollTo(0, 0); }}>返回</button>
        {step < 3 ? <button type="button" className="primary" onClick={next}>{step === 1 ? (clarification.explorationTheme && !clarification.question ? "确认故事方向" : "自己定故事方向") : step === 2 ? "确认角色设定" : "继续"}</button>
          : <><button type="button" className="secondary" onClick={() => send("draft")}>保存草稿</button>
            <button type="button" className="primary" onClick={() => setUnlockOpen(true)}>{demo ? "进入示例旅程" : "开启这段人生"}</button></>}
      </div>
    </fieldset>
    {busy && <p role="status">请稍候…</p>}{saved && <p role="status">草稿已收好。</p>}
    {error && <p className="pl-error" role="alert">{error}</p>}
    {summaryOpen && <CreationDialog title="这段故事，先写成这样" onClose={() => setSummaryOpen(false)}>
      <p className="pl-quiet-note pl-direction-note">{demo
        ? "方向已去掉地名。后文仍是周晚的四周，不会按这句话改写。"
        : "你可以修改这段故事的方向。请去掉真实姓名、地点和其他可识别信息。"}</p>
      <label>方向<textarea rows={4} maxLength={240} value={clarification.explorationTheme}
        onChange={(event) => setClarification({
          ...clarification,
          explorationTheme: event.target.value,
          originalQuestion: clarification.originalQuestion || event.target.value,
        })} /></label>
      <label>这次想把哪个问题带进故事？（选填）
        <textarea rows={2} maxLength={240} value={issue.intention}
          placeholder="比如：我能不能先试一次，同时保住自己的周末？"
          onChange={(event) => setIssue({ ...issue, intention: event.target.value })} />
      </label>
      <div className="pl-actions pl-summary-actions">
        <button type="button" className="secondary" onClick={() => setSummaryOpen(false)}>返回修改</button>
        <button type="button" className="primary" disabled={!clarification.explorationTheme.trim()} onClick={() => {
          const theme = (demo ? redactPlaces(clarification.explorationTheme) : clarification.explorationTheme).trim();
          const nextClarification = { ...clarification, originalQuestion: clarification.originalQuestion.trim() || theme, explorationTheme: theme };
          setClarification(nextClarification);
          const direction = JSON.stringify([nextClarification.originalQuestion, theme, issue.intention]);
          setSummaryOpen(false); setStep(2); window.scrollTo(0, 0);
          if (demo) remember(notes(nextClarification));
          if (stale || direction !== profileDirection) void generateProfile(nextClarification);
        }}>{demo ? "就用这个方向看示例" : "开始写这个故事"}</button>
      </div>
    </CreationDialog>}
    {unlockOpen && <CreationDialog title={demo ? "开启这段示例旅程" : "开启一段属于你的故事"} onClose={() => setUnlockOpen(false)}>
      {demo ? <p>示例旅程不消耗开启次数，也不会调用模型。你将走完周晚的四周。你写下的话只留在开场和回望里。</p>
        : <p>付费开启，或用五种人生碎片各一枚兑换一次。</p>}
      {demo ? <p className="pl-muted">登录与生成开放后，才会按你的处境写成新故事并保存到账号。五种碎片兑换的入口尚未接通。</p> :
        (!modelAvailable || remaining < 1) && <p className="pl-muted">{!modelAvailable ? "故事这会儿还不能写成。可以先走示例旅程。" : "当前没有可用的开启次数。付费和碎片兑换入口尚未接通。"}</p>}
      <div className="pl-actions"><button type="button" className="pl-link" onClick={() => setUnlockOpen(false)}>返回</button>
        {(demo || (modelAvailable && remaining > 0)) && <button type="button" className="primary" onClick={() => { setUnlockOpen(false); void send("enqueue"); }}>
          {demo ? "开始体验" : "使用一次开启次数"}
        </button>}</div>
    </CreationDialog>}
    </div>
  </section>;
}
