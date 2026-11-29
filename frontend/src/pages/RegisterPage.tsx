import { Link, useNavigate } from "react-router-dom";
import { useAuth } from "../auth";
import { AuthForm, formatApiError } from "../components/AuthForm";
import { useI18n } from "../i18n";

export function RegisterPage() {
  const { t } = useI18n();
  const { register } = useAuth();
  const navigate = useNavigate();

  return (
    <AuthForm
      title="auth.register.title"
      submit="auth.submitRegister"
      fields={[
        { name: "first_name", label: "auth.firstName" },
        { name: "last_name", label: "auth.lastName" },
        { name: "company", label: "auth.company" },
        { name: "email", label: "auth.email", type: "email", required: true },
        { name: "password", label: "auth.password", type: "password", required: true },
      ]}
      onSubmit={async (values) => {
        const res = await register({ email: values.email, password: values.password, ...values });
        if (!res.ok) return formatApiError(res.error, t("auth.error"));
        navigate("/assessments");
        return null;
      }}
      footer={<Link to="/login">{t("auth.toLogin")}</Link>}
    />
  );
}
