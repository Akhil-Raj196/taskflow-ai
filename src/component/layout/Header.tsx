import { Avatar, Button, Input, Space } from "antd";
import { SearchOutlined, UserOutlined } from "@ant-design/icons";
import NotificationCenter from "../notifications/NotificationCenter";
import type { AuthUser } from "../../services/authService";

interface HeaderProps {
  onOpenTask: (taskId: string) => void;
  user: AuthUser | null;
  onOpenAccount: () => void;
}

export default function Header({ onOpenTask, user, onOpenAccount }: HeaderProps) {
  return (
    <header className="app-header">
      <Input className="header-search" prefix={<SearchOutlined />} placeholder="Search anything..." />
      <Space size={20}>
        <NotificationCenter onOpenTask={onOpenTask} />
        <Button type="text" className="header-account" onClick={onOpenAccount} aria-label={user ? `Account: ${user.name}` : "Sign in"}>
          <Avatar src={user?.avatarUrl || undefined} style={{ backgroundColor: "var(--tf-primary)" }} icon={<UserOutlined />} />
          <span>{user?.name || "Sign in"}</span>
        </Button>
      </Space>
    </header>
  );
}
