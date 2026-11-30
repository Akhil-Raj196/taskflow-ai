
export type ProjectStatus =
  | "Planning"
  | "In Progress"
  | "On Hold"
  | "Completed";

export type ProjectPriority = "Low" | "Medium" | "High";

export interface Project {
  id: string;
  name: string;
  description: string;
  owner: string;
  ownerId?: string;
  canManage?: boolean;
  status: ProjectStatus;
  priority: ProjectPriority;
  progress: number;
  startDate: string;
  dueDate: string;
  createdAt: string;
}

export type ProjectFormValues = Omit<
  Project,
  "id" | "createdAt"
>;
