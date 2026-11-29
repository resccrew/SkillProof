import { useEffect, useState } from "react";
import { NavLink, Outlet } from "react-router-dom";
import { useAuth } from "../auth";
import { useI18n } from "../i18n";
import { LangSwitch } from "./LangSwitch";

const THEME_KEY = "skillproof.theme";

export function AppLayout() {
  const { t } = useI18n();
  const { user, logout } = useAuth();
  const [theme, setTheme] = useState(() => localStorage.getItem(THEME_KEY) ?? "light");

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    localStorage.setItem(THEME_KEY, theme);
  }, [theme]);

  const navClass = ({ isActive }: { isActive: boolean }) =>
    isActive ? "nav-item is-active" : "nav-item";

  return (
    <div className="shell">
      <aside className="sidebar">
        <div className="brand-row">
          <div className="logo-row">
            <span className="dot-mint" />
            <span className="logo-text">{t("app.name")}</span>
          </div>
        </div>
        <NavLink to="/assessments" end className={navClass}>
          <span className="nav-label">{t("nav.assessments")}</span>
        </NavLink>
        <NavLink to="/assessments/new" className={navClass}>
          <span className="nav-label">{t("nav.builder")}</span>
        </NavLink>
        <NavLink to="/invitations" className={navClass}>
          <span className="nav-label">{t("nav.candidates")}</span>
        </NavLink>
        <NavLink to="/reports/demo" className={navClass}>
          <span className="nav-label">{t("nav.report")}</span>
        </NavLink>
        <div className="sidebar-spacer" />
        <div className="row gap-8" style={{ padding: "0 8px 12px" }}>
          <LangSwitch />
          <button
            className="theme-btn"
            aria-label="theme"
            onClick={() => setTheme(theme === "dark" ? "light" : "dark")}
          >
            {theme === "dark" ? "☀" : "☾"}
          </button>
        </div>
        <div className="sidebar-user">
          <div className="who">
            <span className="name">{user?.company || user?.email}</span>
            {user?.organization && <span className="org">{user.organization.name}</span>}
            <span className="email">{user?.email}</span>
          </div>
          <button className="btn btn-ghost btn-sm" onClick={logout}>
            {t("nav.logout")}
          </button>
        </div>
      </aside>
      <main className="main">
        <div className="main-inner">
          <Outlet />
        </div>
      </main>
    </div>
  );
}
