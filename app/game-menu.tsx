import { useEffect, useRef, useState } from "react";

type Props = {
  onEnter: () => void;
  onPersonal: () => void;
  onContinue?: () => void;
  share?: React.ReactNode;
};

export default function GameMenu({ onEnter, onPersonal, onContinue, share }: Props) {
  const [entering, setEntering] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current);
    },
    [],
  );
  const enter = () => {
    if (entering) return;
    setEntering(true);
    timer.current = setTimeout(
      onEnter,
      window.matchMedia("(prefers-reduced-motion: reduce)").matches ? 0 : 650,
    );
  };
  return (
    <section
      className={"game-menu" + (entering ? " is-entering" : "")}
      aria-label="游戏主界面"
    >
      <div className="menu-content">
        <p className="eyebrow">
          <span />
          万千人生 · 一次相遇
          <span />
        </p>
        <h1>
          <small>她的</small>平行人生
        </h1>
        <p className="menu-subtitle">
          在她们的人生岔路里，看见自己会如何选择。
        </p>
        <div className="menu-actions">
          <button
            className="primary menu-start entry-capsule"
            onClick={enter}
            disabled={entering}
          >
            <i aria-hidden="true">✧</i>
            <span>{entering ? "正在走近她…" : "体验她的平行人生"}</span>
            <span aria-hidden="true">→</span>
          </button>
          <button className="menu-personal entry-capsule" onClick={onPersonal}>
            <i aria-hidden="true">✧</i>
            <span>也想走进自己的平行人生？</span>
            <span aria-hidden="true">→</span>
          </button>
          <p className="menu-note">现在就可以在这台设备上走完一段示例。登录开放后，才会按你的处境生成并保存。</p>
          {onContinue && (
            <button className="menu-resume" onClick={onContinue}>
              继续这一段人生
            </button>
          )}
        </div>
        {share}
        <p className="menu-whisper">每个未曾选择的岔路，都有一个她在继续。</p>
        <p className="menu-promise">
          不替你选择人生，陪你把每种人生多走一段。<span>人物与未来均为虚构</span>
        </p>
      </div>
    </section>
  );
}
