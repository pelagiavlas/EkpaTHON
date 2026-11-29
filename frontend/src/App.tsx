import { useEffect, useState } from "react";
import { Navigate, Route, Routes, useLocation } from "react-router-dom";
import { api } from "./api";
import { DemoFlagListener } from "./demo";
import { Courses, NewCourse } from "./screens/Courses";
import { TodayScreen } from "./screens/Today";
import { CourseScreen, DeleteCourse } from "./screens/Course";
import { UploadScreen } from "./screens/Upload";
import { ChapterScreen } from "./screens/Chapter";
import { StudyScreen } from "./screens/Study";
import { QuestionsScreen } from "./screens/Questions";
import { ExamScreen } from "./screens/Exam";
import { ProgressScreen, SharedProgress } from "./screens/Progress";
import { SettingsColors, SettingsHome, SettingsMotion, SettingsSound, SettingsText } from "./screens/Settings";
import { CommunityScreen, ShareMilestoneScreen } from "./screens/Community";
import { StartGuideScreen } from "./screens/StartGuide";
import { SupporterScreen } from "./screens/Supporter";
import { AccessibilityStatement } from "./screens/Statement";
import { NotFound } from "./screens/NotFound";
import { ReviewScreen } from "./screens/ReviewScreen";
import { WordsScreen } from "./screens/Words";
import { HelpNowScreen } from "./screens/HelpNow";
import { Welcome } from "./screens/Welcome";
import type { StartState } from "./types";

// Pages anyone can open before the first-use questions: the supporter's view, the statement and help.
const OPEN_BEFORE_WELCOME = ["/welcome", "/shared", "/accessibility", "/help-now"];

// First use: questions about reading and listening (Welcome), then «Σήμερα» with
// «Θέλεις κάποιος να σε βοηθήσει να ξεκινήσεις;». No test and no question about level.
export function App() {
  const { pathname } = useLocation();
  const [needsDone, setNeedsDone] = useState<boolean | null>(null);

  useEffect(() => {
    api.get<StartState>("/start")
      .then((s) => setNeedsDone(s.needs_done))
      .catch(() => setNeedsDone(true)); // server unreachable: never block the app
  }, []);

  const toWelcome = needsDone === false && !OPEN_BEFORE_WELCOME.some((p) => pathname.startsWith(p));

  return (
    <>
      <a className="skip-link" href="#main">
        Πήγαινε στο κύριο περιεχόμενο
      </a>
      <DemoFlagListener />
      {toWelcome ? <Navigate to="/welcome" replace /> : (
      <Routes>
        <Route path="/welcome" element={<Welcome onDone={() => setNeedsDone(true)} />} />
        <Route path="/" element={<TodayScreen />} />
        <Route path="/courses" element={<Courses />} />
        <Route path="/courses/new" element={<NewCourse />} />
        <Route path="/courses/:id" element={<CourseScreen />} />
        <Route path="/courses/:id/upload" element={<UploadScreen />} />
        <Route path="/courses/:id/delete" element={<DeleteCourse />} />
        <Route path="/chapters/:id" element={<ChapterScreen />} />
        <Route path="/sections/:id" element={<StudyScreen />} />
        <Route path="/sections/:id/questions" element={<QuestionsScreen />} />
        <Route path="/sections/:id/exam" element={<ExamScreen />} />
        <Route path="/progress" element={<ProgressScreen />} />
        <Route path="/settings" element={<SettingsHome />} />
        <Route path="/settings/text" element={<SettingsText />} />
        <Route path="/settings/colors" element={<SettingsColors />} />
        <Route path="/settings/sound" element={<SettingsSound />} />
        <Route path="/settings/motion" element={<SettingsMotion />} />
        <Route path="/settings/supporter" element={<SupporterScreen />} />
        <Route path="/start" element={<StartGuideScreen />} />
        <Route path="/community" element={<CommunityScreen />} />
        <Route path="/community/milestone" element={<ShareMilestoneScreen />} />
        <Route path="/shared/:token" element={<SharedProgress />} />
        <Route path="/accessibility" element={<AccessibilityStatement />} />
        <Route path="/review" element={<ReviewScreen />} />
        <Route path="/words" element={<WordsScreen />} />
        <Route path="/help-now" element={<HelpNowScreen />} />
        <Route path="*" element={<NotFound />} />
      </Routes>
      )}
    </>
  );
}
