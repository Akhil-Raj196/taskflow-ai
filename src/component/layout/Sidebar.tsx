
import { Layout, Menu, Typography } from "antd";
import {
  AppstoreOutlined,
  ProjectOutlined,
  CheckSquareOutlined,
  TeamOutlined,
  BarChartOutlined,
  RobotOutlined,
  SettingOutlined,
} from "@ant-design/icons";

const { Sider } = Layout;

const menuItems = [
  { key: "dashboard", icon: <AppstoreOutlined />, label: "Dashboard" },
  { key: "projects", icon: <ProjectOutlined />, label: "Projects" },
  { key: "tasks", icon: <CheckSquareOutlined />, label: "My Tasks" },
  { key: "team", icon: <TeamOutlined />, label: "Team" },
  { key: "analytics", icon: <BarChartOutlined />, label: "Analytics" },
  { key: "ai", icon: <RobotOutlined />, label: "AI Assistant" },
  { key: "board", icon: <AppstoreOutlined />, label: "Kanban Board"},
];

interface SidebarProps {
  selectedKey: string;
  onSelect: (key: string) => void;
}

export default function Sidebar({ selectedKey, onSelect }: SidebarProps) {
  return (
    <Sider
      breakpoint="md"
      collapsedWidth={0}
      width={240}
      className="app-sidebar"
    >
      <div className="sidebar-brand">
        <div className="brand-icon">T</div>
        <Typography.Title level={4}>TaskFlow AI</Typography.Title>
      </div>

      <div className="workspace-label">WORKSPACE</div>

      <Menu
        mode="inline"
        selectedKeys={[selectedKey]}
        items={menuItems}
        onClick={({ key }) => onSelect(key)}
      />

      <div className="sidebar-bottom">
        <Menu
          mode="inline"
          selectable={false}
          items={[
            {
              key: "settings",
              icon: <SettingOutlined />,
              label: "Settings",
            },
          ]}
          onClick={({ key }) => onSelect(key)}
        />
      </div>
    </Sider>
  );
}
