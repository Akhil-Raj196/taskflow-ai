import { useState } from "react";
import { Alert, Button, Card, Form, Input, Typography } from "antd";
import { LockOutlined } from "@ant-design/icons";
import { resetPassword } from "../../services/authService";

type Values = { newPassword: string; confirm: string };

export default function ResetPasswordPage({ token, onDone }: { token: string; onDone: (updated: boolean) => void }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const validToken = /^[a-f0-9]{64}$/.test(token);
  const submit = async (values: Values) => {
    setBusy(true); setError(null);
    try {
      await resetPassword(token, values.newPassword);
      onDone(true);
    } catch (err) { setError(err instanceof Error ? err.message : "Unable to reset your password."); }
    finally { setBusy(false); }
  };
  return <div className="account-page auth-compact">
    <Typography.Title level={2}>Set a new password</Typography.Title>
    <Typography.Paragraph type="secondary">Choose a password for your TaskFlow AI account.</Typography.Paragraph>
    <Card className="account-card">
      {!validToken ? <Alert type="error" showIcon title="Invalid reset link" description="Request a new password reset link from the sign-in page." /> : <>
        {error && <Alert type="error" showIcon className="account-notice" title={error} />}
        <Form layout="vertical" onFinish={submit} autoComplete="on">
          <Form.Item name="newPassword" label="New password" rules={[{ required: true, message: "Enter a new password." }, { min: 12, max: 72, message: "Use 12–72 characters." }, { validator: (_, value: string) => !value || new TextEncoder().encode(value).length <= 72 ? Promise.resolve() : Promise.reject(new Error("Password must be at most 72 UTF-8 bytes.")) }]}><Input.Password prefix={<LockOutlined />} autoComplete="new-password" /></Form.Item>
          <Form.Item name="confirm" label="Confirm new password" dependencies={["newPassword"]} rules={[{ required: true, message: "Confirm your new password." }, ({ getFieldValue }) => ({ validator(_, value) { return !value || getFieldValue("newPassword") === value ? Promise.resolve() : Promise.reject(new Error("Passwords do not match.")); } })]}><Input.Password prefix={<LockOutlined />} autoComplete="new-password" /></Form.Item>
          <Button className="auth-submit" type="primary" htmlType="submit" block loading={busy}>Update password</Button>
        </Form>
      </>}
      <Button type="link" block disabled={busy} onClick={() => onDone(false)}>Back to sign in</Button>
    </Card>
  </div>;
}
