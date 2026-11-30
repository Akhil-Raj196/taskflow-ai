
export type TaskStatus =
  | "To Do"
  | "In Progress"
  | "In Review"
  | "Completed";

export type TaskPriority = "Low" | "Medium" | "High";

export interface Subtask {
  id: string;
  title: string;
  completed: boolean;
  createdAt: string;
}

export interface Task {
  id: string;
  title: string;
  description: string;
  projectId: string;
  assignee: string;
  assigneeId?: string | null;
  blocked?: boolean;
  status: TaskStatus;
  priority: TaskPriority;
  dueDate: string;
  startDate?: string | null;
  createdAt: string;
  subtasks?: Subtask[];
  dependencies?: string[];
}

export type TaskFormValues = Omit<
  Task,
  "id" | "createdAt" | "assigneeId" | "blocked"
>;
