import type { Milestone } from "../types/milestone";

const KEY = "taskflow-milestones";

export function getMilestones(): Milestone[] {
  const data = localStorage.getItem(KEY);
  if (!data) return [];
  const parsed: unknown = JSON.parse(data);
  if (!Array.isArray(parsed)) throw new Error("Invalid milestone data");
  return parsed as Milestone[];
}

export function saveMilestones(milestones: Milestone[]): void {
  localStorage.setItem(KEY, JSON.stringify(milestones));
}
