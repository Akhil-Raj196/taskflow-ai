import { useState } from "react";
import { Alert, Avatar, Button, Card, Form, Input, Space, Tag, Typography, message } from "antd";
import { LockOutlined, MailOutlined, UserOutlined } from "@ant-design/icons";
import { AuthError, changePassword, logIn, logOut, register, updateProfile } from "../../services/authService";
import type { AuthUser } from "../../services/authService";

type Credentials = { name?: string; email: string; password: string; confirm?: string };
type ProfileValues = { name: string; email: string; avatarUrl?: string };
type PasswordValues = { currentPassword: string; newPassword: string; confirm: string };
interface Props {
  user: AuthUser | null;
  initialMode: "login" | "register";
  sessionError: string | null;
  onUserChange: (user: AuthUser | null) => void;
  onAuthenticated: (user: AuthUser) => void;
  onModeChange: (mode: "login" | "register") => void;
}
const passwordRules = [
  { required: true, message: "Enter a password." },
  { min: 12, max: 72, message: "Use 12–72 characters." },
  { validator: (_: unknown, value: string) => !value || new TextEncoder().encode(value).length <= 72 ? Promise.resolve() : Promise.reject(new Error("Password must be at most 72 UTF-8 bytes.")) },
];
const errorMessage = (error: unknown) => error instanceof Error ? error.message : "Unable to complete the request.";

export default function AccountPage({ user, initialMode, sessionError, onUserChange, onAuthenticated, onModeChange }: Props) {
  const [busy, setBusy] = useState(false);
  const [showPasswordChange, setShowPasswordChange] = useState(false);
  const [credentialsForm] = Form.useForm<Credentials>();
  const [passwordForm] = Form.useForm<PasswordValues>();
  const [messageApi, holder] = message.useMessage();
  const handleFailure = (error: unknown) => {
    if (error instanceof AuthError && error.status === 401 && user) onUserChange(null);
    messageApi.error(errorMessage(error));
  };
  const submitCredentials = async (values: Credentials) => {
    setBusy(true);
    try {
      const nextUser = initialMode === "login" ? await logIn(values.email, values.password) : await register(values.name ?? "", values.email, values.password);
      credentialsForm.resetFields(); onAuthenticated(nextUser);
    } catch (error) { handleFailure(error); } finally { setBusy(false); }
  };
  const submitProfile = async (values: ProfileValues) => {
    setBusy(true);
    try { onUserChange(await updateProfile(values.name, values.email, values.avatarUrl?.trim() || null)); messageApi.success("Profile updated."); }
    catch (error) { handleFailure(error); } finally { setBusy(false); }
  };
  const submitPassword = async (values: PasswordValues) => {
    setBusy(true);
    try { await changePassword(values.currentPassword, values.newPassword); passwordForm.resetFields(); onUserChange(null); onModeChange("login"); messageApi.success("Password changed. Please sign in again."); }
    catch (error) { handleFailure(error); } finally { setBusy(false); }
  };
  const handleLogout = async () => {
    setBusy(true);
    try { await logOut(); onUserChange(null); onModeChange("login"); messageApi.success("Signed out."); }
    catch (error) { handleFailure(error); } finally { setBusy(false); }
  };
  return <div className={`account-page${!user && (initialMode === "register" || showPasswordChange) ? " auth-compact" : ""}`}>
    {holder}
    <Typography.Title level={2}>{user ? "Account" : showPasswordChange ? "Reset your password" : initialMode === "login" ? "Welcome back" : "Create your account"}</Typography.Title>
    {!user && <Typography.Paragraph type="secondary">{showPasswordChange ? "Create a secure reset link from your server." : initialMode === "login" ? "Sign in to your TaskFlow AI workspace." : "Get started with TaskFlow AI."}</Typography.Paragraph>}
    {sessionError && <Alert type="error" showIcon className="account-notice" title={sessionError} />}
    {!user ? <Card className="account-card">
      {showPasswordChange ? <>
        <Typography.Paragraph>Ask the server administrator to run this command in the <Typography.Text code>server</Typography.Text> folder, using your registered email:</Typography.Paragraph>
        <Typography.Paragraph><Typography.Text code copyable>npm run password-reset -- your-email@example.com</Typography.Text></Typography.Paragraph>
        <Typography.Paragraph type="secondary">Open the private link printed in the terminal. It expires after 20 minutes and can be used once.</Typography.Paragraph>
        <Button type="link" block onClick={() => setShowPasswordChange(false)}>Back to sign in</Button>
      </> : <>
      <Form form={credentialsForm} key={initialMode} layout="vertical" onFinish={submitCredentials} autoComplete="on">
        {initialMode === "register" && <Form.Item name="name" label="Name" rules={[{ required: true, whitespace: true, message: "Enter your name." }, { max: 100 }]}><Input prefix={<UserOutlined />} autoComplete="name" /></Form.Item>}
        <Form.Item name="email" label="Email" rules={[{ required: true, message: "Enter your email." }, { type: "email", message: "Enter a valid email." }]}><Input prefix={<MailOutlined />} autoComplete="email" /></Form.Item>
        <Form.Item name="password" label="Password" rules={initialMode === "register" ? passwordRules : [{ required: true, message: "Enter your password." }]}><Input.Password prefix={<LockOutlined />} autoComplete={initialMode === "login" ? "current-password" : "new-password"} /></Form.Item>
        {initialMode === "register" && <Form.Item name="confirm" label="Confirm password" dependencies={["password"]} rules={[{ required: true, message: "Confirm your password." }, ({ getFieldValue }) => ({ validator(_, value) { return !value || getFieldValue("password") === value ? Promise.resolve() : Promise.reject(new Error("Passwords do not match.")); } })]}><Input.Password autoComplete="new-password" /></Form.Item>}
        {initialMode === "login" && <div className="auth-forgot"><Button type="link" disabled={busy} onClick={() => setShowPasswordChange(true)}>Forgot password?</Button></div>}
        <Button className="auth-submit" type="primary" htmlType="submit" block loading={busy}>{initialMode === "login" ? "Sign in" : "Create account"}</Button>
      </Form>
      <Button type="link" block disabled={busy} onClick={() => { credentialsForm.resetFields(); onModeChange(initialMode === "login" ? "register" : "login"); }}>{initialMode === "login" ? "Create an account" : "Already have an account? Sign in"}</Button>
      </>}
    </Card> : <Space orientation="vertical" size="middle" className="account-stack">
      <Card className="account-card" title={<Space><Avatar src={user.avatarUrl || undefined} icon={<UserOutlined />} style={{ backgroundColor: "var(--tf-primary)" }} /><span>{user.name}</span><Tag>{user.role}</Tag></Space>} extra={<Button onClick={handleLogout} loading={busy}>Sign out</Button>}>
        <Form key={`${user.id}-${user.name}-${user.email}-${user.avatarUrl}`} layout="vertical" onFinish={submitProfile} initialValues={{ name: user.name, email: user.email, avatarUrl: user.avatarUrl ?? "" }}>
          <Form.Item name="name" label="Name" rules={[{ required: true, whitespace: true }, { max: 100 }]}><Input maxLength={100} autoComplete="name" /></Form.Item>
          <Form.Item name="email" label="Email" rules={[{ required: true }, { type: "email" }]}><Input autoComplete="email" /></Form.Item>
          <Form.Item name="avatarUrl" label="Avatar image URL" rules={[{ type: "url", message: "Enter a valid URL." }, { max: 2048 }]}><Input /></Form.Item>
          <Button type="primary" htmlType="submit" loading={busy}>Save profile</Button>
        </Form>
      </Card>
      <Card className="account-card" title="Change password">
        <Form form={passwordForm} layout="vertical" onFinish={submitPassword}>
          <Form.Item name="currentPassword" label="Current password" rules={[{ required: true }]}><Input.Password autoComplete="current-password" /></Form.Item>
          <Form.Item name="newPassword" label="New password" rules={passwordRules}><Input.Password autoComplete="new-password" /></Form.Item>
          <Form.Item name="confirm" label="Confirm new password" dependencies={["newPassword"]} rules={[{ required: true }, ({ getFieldValue }) => ({ validator(_, value) { return !value || getFieldValue("newPassword") === value ? Promise.resolve() : Promise.reject(new Error("Passwords do not match.")); } })]}><Input.Password autoComplete="new-password" /></Form.Item>
          <Button htmlType="submit" loading={busy}>Change password</Button>
        </Form>
      </Card>
    </Space>}
  </div>;
}
