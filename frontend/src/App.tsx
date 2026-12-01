import { Navigate, Route, Routes } from "react-router-dom";
import { useAuth } from "./auth";
import { AppLayout } from "./components/AppLayout";
import { useI18n } from "./i18n";
import { AssessmentBuilderPage } from "./pages/AssessmentBuilderPage";
import { AssessmentInvitationsPage } from "./pages/AssessmentInvitationsPage";
import { AssessmentListPage } from "./pages/AssessmentListPage";
import { CandidateIntroPage } from "./pages/CandidateIntroPage";
import { CandidateReportPage } from "./pages/CandidateReportPage";
import { InvitationsPage } from "./pages/InvitationsPage";
import { LoginPage } from "./pages/LoginPage";
import { RegisterPage } from "./pages/RegisterPage";
import { SessionDetailPage } from "./pages/SessionDetailPage";

function RequireAuth({ children }: { children: JSX.Element }) {
  const { user, loading } = useAuth();
  if (loading) return null;
  if (!user) return <Navigate to="/login" replace />;
  return children;
}

function NotFound() {
  const { t } = useI18n();
  return <div className="candidate-wrap"><h1>{t("notFound")}</h1></div>;
}

export default function App() {
  return (
    <Routes>
      <Route path="/login" element={<LoginPage />} />
      <Route path="/register" element={<RegisterPage />} />
      <Route path="/t/:token" element={<CandidateIntroPage />} />
      <Route
        element={
          <RequireAuth>
            <AppLayout />
          </RequireAuth>
        }
      >
        <Route path="/" element={<Navigate to="/assessments" replace />} />
        <Route path="/assessments" element={<AssessmentListPage />} />
        <Route path="/assessments/new" element={<AssessmentBuilderPage key="new" />} />
        <Route path="/assessments/:id/edit" element={<AssessmentBuilderPage />} />
        <Route path="/assessments/:id/invitations" element={<AssessmentInvitationsPage />} />
        <Route path="/invitations" element={<InvitationsPage />} />
        <Route path="/sessions/:id" element={<SessionDetailPage />} />
        <Route path="/reports/:id" element={<CandidateReportPage />} />
      </Route>
      <Route path="*" element={<NotFound />} />
    </Routes>
  );
}
