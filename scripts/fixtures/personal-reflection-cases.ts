import { chenYingzhenHalfStory as story } from "../../content/stories/chen-yingzhen-half.ts";
import { firstFork, findFork, linearNext } from "../../lib/journey.ts";
import type { PersonalStory, Reflection } from "../../lib/personal-reflection.ts";

export const testBundle: PersonalStory = {
  story, portrait: "tarot",
  originalQuestion: "如果做更多事能帮助更多人，但让我越来越少接触具体的人，我该怎样判断这种成长还值不值得？",
  explorationTheme: "探索影响力、直接照料与可持续投入之间的关系",
  intention: "通过虚构职业处境，看清在资源有限时愿意守住什么。",
};

function pathAt(index: number) {
  let next = firstFork(story);
  const ids: string[] = [];
  while (next) {
    const choice = next.fork.options[index];
    ids.push(choice.id);
    next = choice.next ? findFork(story, choice.next) : linearNext(story, next);
  }
  return ids;
}

const outward: Reflection = {
  reflectionTitle: "当更多人受益，她还怎样听见眼前的人？",
  narrativeSummary: "陈映真最初走进空诊室，是为了让一个不知道从哪开口的人有机会说话。后来，她用筛查、培训和写作，把同一种关心送到诊室以外。结局里有人更早来看病，基层医生也能继续她的流程。与此同时，那些能听一个人慢慢说完的下午在变少。值得追问的是，她能否在分出去的工作里继续收到真实的声音，借此判断扩大之后仍在服务谁。",
  turningPoints: [
    { choiceId: "ch1a-quiet-ask", meaning: "她先改了谈话条件，让一个沉默的人有了开口的空间。这给后来追求的影响力设了一个具体尺度。" },
    { choiceId: "ch3a-lead", meaning: "她第一次为照顾更多人调整时间分配，同时明确希望保留临床。两种工作开始争用同一段时间。" },
    { choiceId: "ch5b-expand", meaning: "她第二次减少门诊，选择让流程由更多人接着做。最终要守住的质量已经不能只靠本人逐个把关。" },
  ],
  trendInterpretation: {
    dimensions: ["achievement", "self"], chapters: ["chapter-3", "chapter-4", "chapter-5"],
    text: "项目与科普让成就在第三章明显增加，自我维度在这一章持平。第四章她回家、赴约并听导师说起自己的变化，自我维度才出现变化。这段时间差值得留意：工作推进得快的时候，她能通过哪些事重新感受自己的需要？",
  },
  insights: [
    { title: "她保护的是让人更早得到帮助的机会", analysis: "第一章的单独再问让一个人说出犹豫。第三章面对批评仍继续写，也让一些读者知道该去筛查。换了工作尺度，她仍在处理同一个问题：为什么一个人明明需要帮助，却迟迟走不进来？", otherReading: "继续写也可能是她在尝试一种新职业角色。是否愿意根据读者反馈调整，比单次坚持更能区分这两种解释。", evidence: ["ch1a-quiet-ask", "ch3c-keep-writing", "CH-3C:outcome"] },
    { title: "她对质疑有一套选择标准", analysis: "她没回网上的批评，却当面追问导师哪里变了。她似乎愿意把能说清楚行为变化与代价的声音纳入判断。在这个路线里，接受反馈和保持独立可以同时发生。", otherReading: "她也可能只是更信任导师。两种解释可以同时成立，故事没有比较一条同样具体的陌生人意见。", evidence: ["ch3c-keep-writing", "ch4b-ask-how", "CH-4B:outcome"] },
  ],
  valueTensions: [{ firstValue: "覆盖更多人", secondValue: "与具体的人保持接触", tension: "扩项目会扩大触达，也会减少她直接接触患者的时间。能否保留主动听见患者的机制，影响两种价值是否一定要彼此让步。", evidence: ["ch1a-quiet-ask", "ch5b-expand"] }],
  unresolved: {
    context: "项目扩大后的质量需要观察。她对临床的想念也可能随生活变化。",
    constraints: ["门诊排班与项目工作争用同一段工时。"],
    assumptions: ["扩大项目可能意味着她本人必须投入更多时间。"],
    agency: ["她可以保留固定的门诊反馈窗口，明确哪些责任能交给团队。"],
    external: ["项目团队配置与各社区后续落实能力不完全由她决定。"],
    explore: ["重复接触具体患者，还有没有某种形式能让她确认自己仍在做想做的事？"],
  },
  alternativePaths: { choiceId: "ch5b-expand", unchosenId: "ch5b-hold", chosenValue: "让筛查流程由更多人接着走。", unchosenValue: "维持门诊的熟悉感和当时能够承受的节奏。", hypothetical: "试行一个社区的带教交接。她保留一段门诊，用来自患者的反馈调整交给团队的流程。", prerequisite: "有愿意且有时间承担的同事，有可观察的筛查质量指标，也有暂停扩张的约定。" },
  realLifeBridge: "你想看清的那件事，在这条路上有了两个可观察的标准：影响能不能延续，以及人还听不听得见那个最初想帮助的人。你可以留意哪一种反馈最能说明自己的投入有意义。",
  reflectionPrompts: [
    { question: "如果工作扩大之后，只能固定保留一种与你服务的人直接接触的方式，你会选哪一种？你相信它能让你及时看见什么？", evidence: ["ch1a-quiet-ask", "ch5b-expand"] },
    { question: "导师的反馈具体指出了她可能失去什么。现实里，哪种反馈能帮助你验证方向？你会怎样邀请别人给出这种反馈？", evidence: ["ch4b-ask-how", "CH-4B:outcome"] },
  ],
  closingMessage: "当一条路开始被更多人接着走，什么声音还值得留在你耳边？",
};

const boundary: Reflection = {
  reflectionTitle: "她给责任留了一条做得长久的线",
  narrativeSummary: "陈映真希望认真看完诊室里的人。她把临床放在主要位置，把需要系统筛查的人转介出去，并说明遇到困难还能回来，结局依旧把问题一个个问完。她得到的是可重复的一天，也让一些人等不到预期中的扩张。她留下的疑问很具体：今天守住的节奏，是感到踏实，还是以后会希望曾经试着迈出去？",
  turningPoints: [
    { choiceId: "ch2b-book-tomorrow", meaning: "第一次当面承认当天已经排满。患者的失望发生了，她也感受到了对方的理解。" },
    { choiceId: "ch3b-clinic-refer", meaning: "她写下筛查门诊的路线和时间，并说明约不上可以回来找她。女人带着纸条离开，后来的结果仍不确定。" },
    { choiceId: "ch5b-hold", meaning: "即使别人可能接手项目，她仍承认自己的容量。她愿意为持续做好承担错失机会的可能。" },
  ],
  trendInterpretation: {
    dimensions: ["stability", "self"], chapters: ["chapter-4", "chapter-5"],
    text: "安稳每章都在增加，自我在第四章持平，到第五章才有明显变化。她明确说自己能做好多少，这是她从安排工作走到表达自己容量的一个时刻。",
  },
  insights: [
    { title: "界限有两种功能", analysis: "把加号安排到第二天，保护的是她当时能提供的照料质量。把路线、时间和回来的办法留给病人，让对方还有决定下一步的空间。相似的拒绝背后是两种不同的责任。", otherReading: "她也可能是在根据现有服务条件做安排。两次选择里，她都留下了一个可执行的后续。", evidence: ["ch2b-book-tomorrow", "ch3b-clinic-refer", "CH-3B-clinic:outcome"] },
    { title: "把控制交出去，并没有结束关系", analysis: "第三章她交出一张写着路线和时间的纸，允许病人遇到困难时回来。第四章她承认没有余力立即修复，朋友说仍然在。她在两次对话里都没有把下一步包揽下来，只有朋友的回应在故事里得到确认。", otherReading: "也可能是已有信任在起作用。没有这些关系条件，相同表达未必得到同样回应。", evidence: ["ch3b-clinic-refer", "CH-3B-clinic:outcome", "ch4c-admit", "CH-4C:outcome"] },
  ],
  valueTensions: [{ firstValue: "长期可承担的照料", secondValue: "接住眼下的机会", tension: "把当天的工作量守住，保全了长期的认真，也意味着有人要晚一天得到服务。它的代价要结合是否有替代安排来理解。", evidence: ["ch2b-book-tomorrow", "ch5b-hold"] }],
  unresolved: {
    context: "守住一种节奏也保留了一份好奇，她还没有机会知道走出去是什么样。",
    constraints: ["门诊已有固定排班，新增项目需要有人承担。"],
    assumptions: ["如果她不牵头，项目的质量一定会下降。"],
    agency: ["她可以明确一段时间内仍愿意负责的部分。"],
    external: ["接手人的做法和评价者的期待各有自己的逻辑。"],
    explore: ["她怀念的是更大发挥空间，还是想知道自己是否有能力做到？"],
  },
  alternativePaths: { choiceId: "ch5b-hold", unchosenId: "ch5b-expand", chosenValue: "保持她能长久认真接诊的容量。", unchosenValue: "给可扩大的人群覆盖分配时间。", hypothetical: "与接手人约定只参与关键节点的质量复盘，跑过一轮后再看看要不要改变门诊安排。", prerequisite: "双方认可责任边界，复盘有可观察的案例，反馈不默认变成额外长期工作。" },
  realLifeBridge: "如果把「做更多」分成亲自承担与帮助别人接手，判断是否值得时，就能同时比较照料质量和可持续性。",
  reflectionPrompts: [
    { question: "你决定再承担一些工作时，会用什么具体信号判断自己已经不能把它做好？", evidence: ["ch2b-book-tomorrow", "ch5b-hold"] },
    { question: "你想保护对方的决定空间时，哪些支持仍愿意留下，哪些可以请对方主动选？", evidence: ["ch3b-clinic-refer", "CH-3B-clinic:outcome"] },
  ],
  closingMessage: "事情能够长久做下去，有时始于把能承担的那一部分说清楚。",
};

const holding: Reflection = {
  reflectionTitle: "当她把两条路都握紧，谁能看见代价？",
  narrativeSummary: "她最初通过转介给犹豫的人多一个选择，也借同事接诊为自己分担。第三章她提议把筛查做成科室的固定流程，让工作能由更多人接着做。到最后，她同时接项目和完整的门诊。项目扩大之后，休息和节奏成为可见的代价。这条路的变化在于，她早期愿意改变分工，后来却把增加投入当作需要靠自己履行的承诺。",
  turningPoints: [
    { choiceId: "ch2b-ask-colleague", meaning: "同事先接诊而她继续跟进，照料得以持续，责任没有集中在一人身上。" },
    { choiceId: "ch3a-partial", meaning: "她没争取牵头，提议把随访写成科室的固定流程，把责任从个人转向一套大家可以接着走的安排。" },
    { choiceId: "ch5b-push", meaning: "她选择两个方向都保留，后来工作确实扩大。这个判断将短期尚有精力与长期可持续放在了同一个假设里。" },
  ],
  trendInterpretation: {
    dimensions: ["freedom", "self"], chapters: ["chapter-3", "chapter-4", "chapter-5"],
    text: "第三章试着改变分工时，自由维度增加得比自我更快。第五章她同时接下两份工作，两个维度都记录了新的变化。图上的增加和剧情里的休息被占用可以同时发生，值得分开看。",
  },
  insights: [
    { title: "她曾经试过把照顾拆给几个人", analysis: "第二章请同事先看，自己随后跟进。第三章找社区护士后，有家属愿意承担照顾孩子的实际工作。两处都有不同的人接住不同任务，支持的形式因此超出了陈映真亲自多做一点。", otherReading: "两次分工也可能是临时应急。故事没有说明这些接力已经成为可长期复制的机制。", evidence: ["ch2b-ask-colleague", "ch3b-collaborate", "CH-3B-screening:outcome"] },
    { title: "她评估病人的可行性，比评估自己的容量更具体", analysis: "她早期请团队把筛查写进固定流程，还联系社区护士协调支持。最后对可持续投入的承诺主要来自「我现在还能撑住」。处境变了，判断是否可承担的证据却可能少了。", otherReading: "她最后也可能是在回应短期窗口，并愿意事后收缩。文本只显示当时没有底。", evidence: ["ch3a-partial", "ch5b-push", "CH-5B:outcome"] },
  ],
  valueTensions: [{ firstValue: "把机会留在手中", secondValue: "保留恢复与求助的余地", tension: "她把门诊与项目都留住，影响范围得以扩大。但当工作挤进休息时，其他人不一定看得出她的容量正在改变。", evidence: ["ch3a-partial", "ch5b-push"] }],
  unresolved: {
    context: "她尚未区分自己所求与外界期待，选择仍在持续产生后果。",
    constraints: ["同时维持门诊与项目会占用休息日。"],
    assumptions: ["眼下有余力就足以说明长期可以承担。"],
    agency: ["她可以商量何时重新评估并让别人看见工作量。"],
    external: ["排班与项目周期并非完全由她决定。"],
    explore: ["同样的选择在有分工和复盘机制时，还会让她感到身不由己吗？"],
  },
  alternativePaths: { choiceId: "ch5b-push", unchosenId: "ch5b-hold", chosenValue: "眼下仍可以做时，把两个工作机会都留下。", unchosenValue: "保护既有服务质量和可预测的边界。", hypothetical: "在一个有截止日期的试行期接两条线，同时约定某些指标出现就撤回一部分投入。", prerequisite: "团队愿意记录负荷，有人能接手，撤回条件在试行前写明。" },
  realLifeBridge: "回到原问题，可以先问自己对「我能承担」的判断是基于眼下的精力，还是基于了解持续工作之后的生活成本。",
  reflectionPrompts: [
    { question: "你会看哪些可观察的迹象，来区分一时还能撑住和真的做得长久？", evidence: ["ch3a-partial", "ch5b-push"] },
    { question: "如果有人像护士和家属那样接住实际任务，你最想请他们分担哪一部分？这会改变你对责任的理解吗？", evidence: ["ch3b-collaborate", "CH-3B-screening:outcome"] },
  ],
  closingMessage: "下一次把两条路都握住时，你希望谁也能看见你手上的力气？",
};

export const reflectionCases = [
  { label: "拓宽影响", ids: pathAt(0), report: outward },
  { label: "保全节奏", ids: pathAt(1), report: boundary },
  { label: "两线并进", ids: pathAt(2), report: holding },
];
