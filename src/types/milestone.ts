export type MilestoneStatus = "Not Started" | "In Progress" | "Completed";

export interface Milestone {
  id: string;
  projectId: string;
  title: string;
  description: string;
  startDate: string;
  dueDate: string;
  status: MilestoneStatus;
  completedAt: string | null;
}
