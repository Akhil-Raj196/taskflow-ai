import { useEffect, useRef, useState } from "react";
import { Alert, Button, Layout, Spin, Typography } from "antd";
import Sidebar from "./component/layout/Sidebar";
import Header from "./component/layout/Header";
import Dashboard from "./pages/Dashboard";
import Projects from "./pages/Projects";
import KanbanBoard from "./pages/KanbanBoard";
import Tasks from "./pages/Tasks";
import Team from "./pages/Team";
import Analytics from "./pages/Analytics";
import Assistant from "./pages/Assistant";
import Settings from "./pages/Settings";
import AccountPage from "./component/account/AccountPage";
import ResetPasswordPage from "./component/account/ResetPasswordPage";
import { getCurrentUser } from "./services/authService";
import { SESSION_EXPIRED } from "./services/api";
import type { AuthUser } from "./services/authService";
import { WorkspaceProvider } from "./workspace/WorkspaceProvider";
import { useWorkspace } from "./workspace/context";
import "./App.css";

const { Content } = Layout;
type AccountMode = "login" | "register";

export default function App() {
  const [activePage, setActivePage] = useState(() => window.location.pathname === "/account" ? "account" : "dashboard");
  const [accountMode, setAccountMode] = useState<AccountMode>(() => window.location.pathname === "/register" ? "register" : "login");
  const [resetPage, setResetPage] = useState(() => window.location.pathname === "/reset-password");
  const [resetComplete, setResetComplete] = useState(false);
  const [user, setUser] = useState<AuthUser | null>(null);
  const [checkingSession, setCheckingSession] = useState(true);
  const [sessionError, setSessionError] = useState<string | null>(null);
  const [notificationTaskId, setNotificationTaskId] = useState<string | null>(null);
  const sessionVersion = useRef(0);

  useEffect(() => {
    let mounted = true;
    const refresh = () => {
      const version = ++sessionVersion.current;
      void getCurrentUser().then((result) => {
        if (!mounted || version !== sessionVersion.current) return;
        setUser(result);
        setSessionError(null);
        setCheckingSession(false);
        if (!result && !["/login", "/register", "/reset-password"].includes(window.location.pathname)) {
          window.history.replaceState({}, "", "/login");
          setAccountMode("login");
        } else if (result && ["/login", "/register"].includes(window.location.pathname)) {
          window.history.replaceState({}, "", "/");
          setActivePage("dashboard");
        }
      }).catch((error: unknown) => {
        if (!mounted || version !== sessionVersion.current) return;
        setUser(null);
        setCheckingSession(false);
        setSessionError(error instanceof Error ? error.message : "Unable to check your session.");
        if (!["/login", "/register", "/reset-password"].includes(window.location.pathname)) window.history.replaceState({}, "", "/login");
      });
    };
    const onNavigation = () => {
      const path = window.location.pathname;
      setResetPage(path === "/reset-password");
      if (path === "/login" || path === "/register") setAccountMode(path === "/register" ? "register" : "login");
      else setActivePage(path === "/account" ? "account" : "dashboard");
    };
    const onExpired = () => { sessionVersion.current++; setUser(null); setAccountMode("login"); window.history.replaceState({}, "", "/login"); };
    refresh();
    window.addEventListener(SESSION_EXPIRED, onExpired);
    window.addEventListener("focus", refresh);
    window.addEventListener("popstate", onNavigation);
    return () => { mounted = false; window.removeEventListener(SESSION_EXPIRED, onExpired); window.removeEventListener("focus", refresh); window.removeEventListener("popstate", onNavigation); };
  }, []);

  const openAuth = (mode: AccountMode) => {
    setAccountMode(mode);
    const path = mode === "login" ? "/login" : "/register";
    if (window.location.pathname !== path) window.history.pushState({}, "", path);
  };
  const navigate = (page: string) => {
    setNotificationTaskId(null);
    setActivePage(page);
    const path = page === "account" ? "/account" : "/";
    if (window.location.pathname !== path) window.history.pushState({}, "", path);
  };
  const onUserChange = (nextUser: AuthUser | null) => {
    sessionVersion.current++;
    setUser(nextUser);
    setSessionError(null);
    if (!nextUser) openAuth("login");
  };
  const onAuthenticated = (nextUser: AuthUser) => {
    onUserChange(nextUser);
    navigate("dashboard");
  };

  if (checkingSession) return <div className="auth-loading"><Spin size="large" description="Loading TaskFlow AI"><div className="auth-loading-space" /></Spin></div>;
  if (resetPage) return <div className="auth-layout">
    <div className="auth-topbar"><div className="auth-brand"><div className="brand-icon">T</div><span>TaskFlow AI</span></div></div>
    <main className="auth-main"><ResetPasswordPage token={new URLSearchParams(window.location.hash.slice(1)).get("token") ?? ""} onDone={(updated) => { if (updated) setUser(null); setResetComplete(updated); setResetPage(false); setAccountMode("login"); window.history.replaceState({}, "", "/login"); }} /></main>
  </div>;
  if (!user) return <div className="auth-layout">
    <div className="auth-topbar"><div className="auth-brand"><div className="brand-icon">T</div><span>TaskFlow AI</span></div></div>
    <main className="auth-main"><div className="auth-content">{resetComplete && <Alert type="success" showIcon className="account-notice" title="Password updated. Sign in with your new password." closable onClose={() => setResetComplete(false)} />}<AccountPage user={null} initialMode={accountMode} sessionError={sessionError} onUserChange={onUserChange} onAuthenticated={onAuthenticated} onModeChange={openAuth} /></div></main>
  </div>;

  return <WorkspaceProvider key={user.id} user={user}><Layout className="app-layout">
    <Sidebar selectedKey={activePage} onSelect={navigate} />
    <Layout className="app-main">
      <Header user={user} onOpenAccount={() => navigate("account")} onOpenTask={(taskId) => { navigate("tasks"); setNotificationTaskId(taskId); }} />
      <Content className="app-content">
        {activePage === "account" ? <AccountPage user={user} initialMode={accountMode} sessionError={sessionError} onUserChange={onUserChange} onAuthenticated={onAuthenticated} onModeChange={openAuth} />
          : activePage === "settings" ? <Settings />
          : <WorkspaceContent activePage={activePage} notificationTaskId={notificationTaskId} onClearNotificationTask={() => setNotificationTaskId(null)} onNavigate={navigate} />}
      </Content>
    </Layout>
  </Layout></WorkspaceProvider>;
}

function WorkspaceContent({activePage,notificationTaskId,onClearNotificationTask,onNavigate}:{activePage:string;notificationTaskId:string|null;onClearNotificationTask:()=>void;onNavigate:(page:string)=>void}) {
  const {loading,error,refresh}=useWorkspace();
  if(loading)return <Spin size="large" />;
  if(error)return <Alert type="error" showIcon title="Unable to load workspace" description={error} action={<Button onClick={() => void refresh()}>Retry</Button>} />;
  return <>
        {activePage === "dashboard" ? <Dashboard />
          : activePage === "projects" ? <Projects />
          : activePage === "board" ? <KanbanBoard />
          : activePage === "tasks" ? <Tasks notificationTaskId={notificationTaskId} onClearNotificationTask={onClearNotificationTask} onOpenProjects={() => onNavigate("projects")} />
          : activePage === "team" ? <Team />
          : activePage === "analytics" ? <Analytics />
          : activePage === "ai" ? <Assistant />
          : <div className="page-heading"><Typography.Title level={2}>Dashboard</Typography.Title></div>}
  </>;
}
