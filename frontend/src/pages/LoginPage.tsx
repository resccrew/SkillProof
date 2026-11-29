import { Link, useNavigate } from "react-router-dom";
import { useAuth } from "../auth";
import { AuthForm, formatApiError } from "../components/AuthForm";
import { useI18n } from "../i18n";

export function LoginPage() {
  const { t } = useI18n();
  const { login } = useAuth();
  const navigate = useNavigate();

  return (
    <AuthForm
      title="auth.login.title"
      submit="auth.submitLogin"
      fields={[
        { name: "email", label: "auth.email", type: "email", required: true },
        { name: "password", label: "auth.password", type: "password", required: true },
      ]}
      onSubmit={async ({ email, password }) => {
        const res = await login(email, password);
        if (!res.ok) return formatApiError(res.error, t("auth.error"));
        navigate("/assessments");
        return null;
      }}
      footer={<Link to="/register">{t("auth.toRegister")}</Link>}
    />
  );
}
