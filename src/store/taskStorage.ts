
import type { Task } from "../types/task";
import { recordTaskAssignments, reconcileNotifications } from "./notificationStorage";

const STORAGE_KEY = "taskflow-tasks";

const initialTasks: Task[] = [
  {
    id: "task-1",
    title: "Design homepage layout",
    description: "Create the new website homepage design.",
    projectId: "project-1",
    assignee: "Alex Morgan",
    status: "In Progress",
    priority: "High",
    dueDate: "2026-11-29",
    createdAt: "2026-11-20",
  },
  {
    id: "task-2",
    title: "Create authentication API",
    description: "Implement login and registration APIs.",
    projectId: "project-2",
    assignee: "Sarah Wilson",
    status: "To Do",
    priority: "Medium",
    dueDate: "2026-12-02",
    createdAt: "2026-11-21",
  },
  {
    id: "task-3",
    title: "Review campaign content",
    description: "Review and approve marketing content.",
    projectId: "project-3",
    assignee: "John Smith",
    status: "Completed",
    priority: "Low",
    dueDate: "2026-11-20",
    createdAt: "2026-11-18",
  },
  {
    id: "task-4",
    title: "Prepare project documentation",
    description: "Document project requirements and workflow.",
    projectId: "project-1",
    assignee: "Alex Morgan",
    status: "In Review",
    priority: "Medium",
    dueDate: "2026-12-01",
    createdAt: "2026-11-22",
  },
];

export function getTasks(): Task[] {
  try {
    const stored = localStorage.getItem(STORAGE_KEY);

    if (stored === null) {
      localStorage.setItem(
        STORAGE_KEY,
        JSON.stringify(initialTasks)
      );
      return initialTasks;
    }

    const parsed: unknown = JSON.parse(stored);

    return Array.isArray(parsed)
      ? parsed as Task[]
      : initialTasks;
  } catch {
    return initialTasks;
  }
}

export function saveTasks(tasks: Task[]): void {
  const previous = getTasks();
  localStorage.setItem(STORAGE_KEY, JSON.stringify(tasks));
  recordTaskAssignments(previous, tasks);
  reconcileNotifications(tasks);
}
