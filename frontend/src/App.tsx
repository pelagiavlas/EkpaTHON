import { Announcer } from "./announce";
import { SectionPlace } from "./place";
import { Navigate, Route, Routes, useLocation } from "react-router-dom";
import { useSettings } from "./settings";
import { DemoFlagListener } from "./demo";
import { Courses, NewCourse, RemoveCourse } from "./screens/Courses";
import { TodayScreen } from "./screens/Today";
import { CourseScreen, DeleteCourse } from "./screens/Course";
import { UploadScreen } from "./screens/Upload";
import { ChapterScreen } from "./screens/Chapter";
import { ChangeLevel, StudyScreen } from "./screens/Study";
import { QuestionsScreen } from "./screens/Questions";
import { ExamScreen } from "./screens/Exam";
import { CourseProgressScreen, ProgressScreen, SharedCourseProgress, SharedProgress } from "./screens/Progress";
import { SettingsColors, SettingsHome, SettingsMotion, SettingsSound, SettingsText, SettingsVoice } from "./screens/Settings";
import { SupporterScreen } from "./screens/Supporter";
import { AccessibilityStatement } from "./screens/Statement";
import { NotFound } from "./screens/NotFound";
import { HelpScreen, ReportScreen, WordScreen } from "./screens/Feedback";
import { ReviewQueueScreen } from "./screens/Review";
import { SetupTogether } from "./screens/SetupTogether";
import { NotificationsScreen } from "./screens/Notifications";
import { CommunityScreen, ShareMilestoneScreen } from "./screens/Community";
import { CommunityModerationScreen } from "./screens/CommunityModeration";
import { Welcome } from "./screens/Welcome";
import { WordsScreen } from "./screens/Words";
import { ForumScreen, NewThreadScreen, SupporterForumScreen, SupporterThreadScreen, ThreadScreen } from "./screens/Forum";

// First use: a few questions about reading and listening (Welcome), never about level, knowledge
// or diagnosis. These open without them: the supporter's link, the statement, help, set-up together.
const OPEN_BEFORE_WELCOME = ["/welcome", "/shared", "/accessibility", "/help", "/setup-together"];

export function App() {
  const { settings, loaded } = useSettings();
  const { pathname } = useLocation();
  const gated = !settings.onboarded && !OPEN_BEFORE_WELCOME.some((p) => pathname.startsWith(p));
  if (gated && !loaded) return null; // wait for the saved settings, so nothing flashes first
  if (gated) return <Navigate to="/welcome" replace />;
  return (
    <>
      <Announcer />
      <a className="skip-link" href="#main">
        Πήγαινε στο κύριο περιεχόμενο
      </a>
      <DemoFlagListener />
      <Routes>
        <Route path="/welcome" element={<Welcome />} />
        <Route path="/" element={<TodayScreen />} />
        <Route path="/courses" element={<Courses />} />
        <Route path="/courses/new" element={<NewCourse />} />
        <Route path="/courses/remove" element={<RemoveCourse />} />
        <Route path="/courses/:id" element={<CourseScreen />} />
        <Route path="/courses/:id/upload" element={<UploadScreen />} />
        <Route path="/courses/:id/delete" element={<DeleteCourse />} />
        <Route path="/chapters/:id" element={<ChapterScreen />} />
        <Route path="/sections/:id" element={<StudyScreen />} />
        <Route path="/sections/:id/level" element={<ChangeLevel />} />
        <Route path="/sections/:id/questions" element={<SectionPlace><QuestionsScreen /></SectionPlace>} />
        <Route path="/sections/:id/exam" element={<SectionPlace><ExamScreen /></SectionPlace>} />
        <Route path="/sections/:id/report" element={<SectionPlace><ReportScreen /></SectionPlace>} />
        <Route path="/sections/:id/word" element={<SectionPlace><WordScreen /></SectionPlace>} />
        <Route path="/help" element={<HelpScreen />} />
        <Route path="/setup-together" element={<SetupTogether />} />
        <Route path="/notifications" element={<NotificationsScreen />} />
        <Route path="/forum" element={<ForumScreen />} />
        <Route path="/forum/new" element={<NewThreadScreen />} />
        <Route path="/forum/:id" element={<ThreadScreen />} />
        <Route path="/community" element={<CommunityScreen />} />
        <Route path="/community/milestone" element={<ShareMilestoneScreen />} />
        <Route path="/community/moderate" element={<CommunityModerationScreen />} />
        <Route path="/shared/:token/forum" element={<SupporterForumScreen />} />
        <Route path="/shared/:token/forum/:id" element={<SupporterThreadScreen />} />
        <Route path="/progress" element={<ProgressScreen />} />
        <Route path="/words" element={<WordsScreen />} />
        <Route path="/progress/:id" element={<CourseProgressScreen />} />
        <Route path="/settings" element={<SettingsHome />} />
        <Route path="/settings/text" element={<SettingsText />} />
        <Route path="/settings/colors" element={<SettingsColors />} />
        <Route path="/settings/sound" element={<SettingsSound />} />
        <Route path="/settings/voice" element={<SettingsVoice />} />
        <Route path="/settings/motion" element={<SettingsMotion />} />
        <Route path="/settings/supporter" element={<SupporterScreen />} />
        <Route path="/shared/:token" element={<SharedProgress />} />
        <Route path="/shared/:token/progress/:id" element={<SharedCourseProgress />} />
        <Route path="/shared/:token/review" element={<ReviewQueueScreen />} />
        <Route path="/accessibility" element={<AccessibilityStatement />} />
        <Route path="*" element={<NotFound />} />
      </Routes>
    </>
  );
}
