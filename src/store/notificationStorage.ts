import dayjs from "dayjs";
import type { Task } from "../types/task";
import type { NotificationState, TaskNotification } from "../types/notification";

const STORAGE_KEY = "taskflow-notifications-v1";
export const NOTIFICATIONS_CHANGED = "taskflow-notifications-changed";
const DEFAULT_DAYS = 3;

const emptyState = (): NotificationState => ({
  notifications: [], generated: [], taskDates: {}, reminderDays: DEFAULT_DAYS,
});

export function getNotificationState(): NotificationState {
  const stored = localStorage.getItem(STORAGE_KEY);
  if (!stored) return emptyState();
  try {
    const data = JSON.parse(stored) as Partial<NotificationState>;
    return {
      notifications: Array.isArray(data.notifications) ? data.notifications : [],
      generated: Array.isArray(data.generated) ? data.generated : [],
      taskDates: data.taskDates && typeof data.taskDates === "object" ? data.taskDates : {},
      reminderDays: [1, 3, 7].includes(data.reminderDays ?? 0) ? data.reminderDays! : DEFAULT_DAYS,
    };
  } catch (error) {
    throw new Error("Unable to read saved notifications", { cause: error });
  }
}

function saveState(state: NotificationState): void {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  window.dispatchEvent(new Event(NOTIFICATIONS_CHANGED));
}

function deadlineKey(task: Task, type: "reminder" | "overdue", days: number): string {
  return JSON.stringify([task.id, task.dueDate, type, type === "reminder" ? days : 0]);
}

function belongsToTask(key: string, taskId: string): boolean {
  try { return (JSON.parse(key) as unknown[])[0] === taskId; } catch { return false; }
}

export function reconcileNotifications(tasks: Task[], now = dayjs()): void {
  const state = getNotificationState();
  const before = JSON.stringify(state);
  const byId = new Map(tasks.map((task) => [task.id, task]));

  for (const [id, previousDate] of Object.entries(state.taskDates)) {
    const task = byId.get(id);
    if (!task || task.status === "Completed" || task.dueDate !== previousDate) {
      state.generated = state.generated.filter((key) => !belongsToTask(key, id));
      state.notifications = state.notifications.filter((notification) =>
        notification.taskId !== id || (task && notification.type === "assignment")
      );
      delete state.taskDates[id];
    }
  }
  // Remove notifications for deleted tasks, including assignment notifications.
  state.notifications = state.notifications.filter((item) => byId.has(item.taskId));

  for (const task of tasks) {
    if (task.status === "Completed" || !dayjs(task.dueDate).isValid()) continue;
    state.taskDates[task.id] = task.dueDate;
    const due = dayjs(task.dueDate).startOf("day");
    const today = now.startOf("day");
    const overdue = due.isBefore(today);
    const dueSoon = !overdue && !due.isAfter(today.add(state.reminderDays, "day"));
    if (overdue) {
      // A due-soon notice is no longer current once the task is overdue.
      state.notifications = state.notifications.filter((item) => !(item.taskId === task.id && item.type === "reminder"));
    }
    if (!overdue && !dueSoon) continue;
    const type = overdue ? "overdue" : "reminder";
    const key = deadlineKey(task, type, state.reminderDays);
    const title = overdue ? "Task overdue" : "Task due soon";
    const description = overdue
      ? `“${task.title}” was due ${due.format("DD MMM YYYY")}. Assigned to ${task.assignee}.`
      : `“${task.title}” is due ${due.format("DD MMM YYYY")}. Assigned to ${task.assignee}.`;
    const existing = state.notifications.find((item) => item.id === key);
    if (existing) {
      existing.description = description;
      existing.recipient = task.assignee;
    } else if (!state.generated.includes(key)) {
      state.generated.push(key);
      state.notifications.unshift({ id: key, type, taskId: task.id, title, description, recipient: task.assignee, createdAt: now.toISOString(), read: false });
    }
  }
  if (JSON.stringify(state) !== before) saveState(state);
}

export function recordTaskAssignments(previous: Task[], current: Task[]): void {
  const oldTasks = new Map(previous.map((task) => [task.id, task]));
  const state = getNotificationState();
  let changed = false;
  for (const task of current) {
    const old = oldTasks.get(task.id);
    if (!task.assignee.trim() || old?.assignee.trim().toLocaleLowerCase() === task.assignee.trim().toLocaleLowerCase()) continue;
    const notification: TaskNotification = {
      id: crypto.randomUUID(), type: "assignment", taskId: task.id,
      title: old ? "Task reassigned" : "Task assigned",
      description: old
        ? `“${task.title}” was reassigned from ${old.assignee} to ${task.assignee}.`
        : `“${task.title}” was assigned to ${task.assignee}.`,
      recipient: task.assignee, createdAt: new Date().toISOString(), read: false,
    };
    state.notifications.unshift(notification);
    changed = true;
  }
  if (changed) saveState(state);
}

export function updateNotifications(update: (state: NotificationState) => void): void {
  const state = getNotificationState();
  update(state);
  saveState(state);
}
