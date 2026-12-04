import type { Metadata } from "next";
import PersonalLibrary from "../personal-library";
import "../personal-life.css";

export const metadata: Metadata = {
  title: "示例旅程｜我的平行人生",
  robots: { index: false, follow: false },
};

export default function PersonalLifeDemoPage() {
  return <PersonalLibrary forceGuest />;
}
