import { useCallback, useEffect, useState } from "react";
import { Badge, Button, Divider, Empty, Modal, Popconfirm, Popover, Select, Space, Spin, Tag, Typography, message } from "antd";
import { BellOutlined, CheckOutlined, DeleteOutlined } from "@ant-design/icons";
import dayjs from "dayjs";
import { apiRequest } from "../../services/api";
import type { NotificationType } from "../../types/notification";

interface Notification { id: string; taskId: string; type: NotificationType; title: string; description: string; createdAt: string; readAt: string | null }
interface NotificationResponse { success: true; data: Notification[]; unread: number; reminderDays: number }
interface TaskDetails { title: string; description: string; status: string; priority: string; dueDate: string | null; blocked: boolean }
interface Props { onOpenTask: (taskId: string) => void }

export default function NotificationCenter({ onOpenTask }: Props) {
  const [state, setState] = useState<NotificationResponse>({ success: true, data: [], unread: 0, reminderDays: 3 });
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(true);
  const [task, setTask] = useState<TaskDetails | null>(null);
  const [taskId, setTaskId] = useState<string | null>(null);
  const [messageApi, contextHolder] = message.useMessage();
  const refresh = useCallback(async () => {
    try { setState(await apiRequest<NotificationResponse>("/notifications")); }
    catch (error) { messageApi.error(error instanceof Error ? error.message : "Unable to load notifications."); }
    finally { setLoading(false); }
  }, [messageApi]);
  useEffect(() => {
    void Promise.resolve().then(refresh);
    const sync = () => { void refresh(); };
    window.addEventListener("focus", sync);
    const timer = window.setInterval(sync, 60_000);
    return () => { window.removeEventListener("focus", sync); window.clearInterval(timer); };
  }, [refresh]);
  const change = async (path: string, method: string, body?: unknown): Promise<boolean> => {
    try { await apiRequest(path, { method, body }); await refresh(); return true; }
    catch (error) { messageApi.error(error instanceof Error ? error.message : "Unable to update notifications."); return false; }
  };
  const openTask = async (item: Notification) => {
    try {
      const result = await apiRequest<{ success: true; data: TaskDetails }>(`/tasks/${encodeURIComponent(item.taskId)}`);
      if (!item.readAt && !await change(`/notifications/${encodeURIComponent(item.id)}/read`, "PATCH")) return;
      setOpen(false); setTaskId(item.taskId); setTask(result.data);
    } catch (error) { messageApi.error(error instanceof Error ? error.message : "Unable to open the task."); }
  };
  const panel = <div className="notification-panel">
    <div className="notification-heading"><Typography.Text strong>Notifications</Typography.Text>
      <Button type="link" size="small" disabled={!state.unread} onClick={() => void change("/notifications/read-all", "PATCH")}>Mark all as read</Button>
    </div>
    <div className="notification-settings"><Typography.Text type="secondary">Remind me before the due date</Typography.Text>
      <Select aria-label="Reminder timing" size="small" value={state.reminderDays} options={[1, 3, 7].map((days) => ({ value: days, label: `${days} ${days === 1 ? "day" : "days"}` }))} onChange={(days: number) => void change("/notifications/settings", "PUT", { reminderDays: days })} />
    </div>
    <Divider style={{ margin: "8px 0" }} />
    <div className="notification-list">
      {loading ? <div style={{ textAlign: "center", padding: 24 }}><Spin /></div> : state.data.length === 0 ? <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="No notifications" /> : state.data.map((item) => <div key={item.id} className={`notification-item ${item.readAt ? "" : "notification-unread"}`}>
        <button className="notification-content" onClick={() => void openTask(item)}>
          <span className="notification-title"><strong>{item.title}</strong><Tag color={item.type === "overdue" ? "error" : item.type === "reminder" ? "warning" : "processing"}>{item.type}</Tag></span>
          <span>{item.description}</span><span className="notification-date">{dayjs(item.createdAt).format("DD MMM YYYY, HH:mm")}</span>
        </button>
        <Space size={0}>
          {!item.readAt && <Button type="text" size="small" aria-label="Mark as read" title="Mark as read" icon={<CheckOutlined />} onClick={() => void change(`/notifications/${encodeURIComponent(item.id)}/read`, "PATCH")} />}
          <Popconfirm title="Delete this notification?" onConfirm={() => change(`/notifications/${encodeURIComponent(item.id)}`, "DELETE")} okText="Delete" cancelText="Cancel"><Button type="text" danger size="small" aria-label="Delete notification" title="Delete notification" icon={<DeleteOutlined />} /></Popconfirm>
        </Space>
      </div>)}
    </div>
  </div>;
  return <>{contextHolder}<Popover trigger="click" placement="bottomRight" open={open} onOpenChange={(next) => { setOpen(next); if (next) void refresh(); }} content={panel}>
    <Badge count={state.unread} size="small" overflowCount={99}><Button type="text" shape="circle" aria-label={`Notifications, ${state.unread} unread`} icon={<BellOutlined />} /></Badge>
  </Popover>
  <Modal title={task?.title} open={!!task} onCancel={() => { setTask(null); setTaskId(null); }} footer={<Button onClick={() => { if (taskId) onOpenTask(taskId); setTask(null); setTaskId(null); }}>View tasks</Button>}>
    {task && <Space orientation="vertical"><Typography.Text>{task.description || "No description"}</Typography.Text><Space wrap><Tag>{task.blocked ? "Blocked" : task.status}</Tag><Tag>{task.priority}</Tag></Space><Typography.Text>Due: {task.dueDate ? dayjs(task.dueDate).format("DD MMM YYYY") : "Not set"}</Typography.Text></Space>}
  </Modal></>;
}
