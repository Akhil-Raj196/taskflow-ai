import type { Task } from "../types/task";

export function isBlocked(task: Task, allTasks: Task[]): boolean {
  if (task.status === "Completed") return false;
  if (typeof task.blocked === "boolean") return task.blocked;
  const lookup = new Map(allTasks.map((item) => [item.id, item]));
  return (task.dependencies ?? []).some((id) => lookup.get(id)?.status !== "Completed");
}

export function projectProgress(projectId: string, allTasks: Task[]) {
  const tasks = allTasks.filter((task) => task.projectId === projectId);
  const completed = tasks.filter((task) => task.status === "Completed").length;
  const blocked = tasks.filter((task) => isBlocked(task, allTasks)).length;
  const pending = tasks.filter((task) => task.status === "To Do" && !isBlocked(task, allTasks)).length;
  const inProgress = tasks.filter((task) => (task.status === "In Progress" || task.status === "In Review") && !isBlocked(task, allTasks)).length;
  return { total: tasks.length, completed, blocked, pending, inProgress, percent: tasks.length ? Math.round(completed * 100 / tasks.length) : 0 };
}
