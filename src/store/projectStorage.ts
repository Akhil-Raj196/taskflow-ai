
import type { Project } from "../types/project";

const STORAGE_KEY = "taskflow-projects";

const initialProjects: Project[] = [
  {
    id: "project-1",
    name: "Website Redesign",
    description: "Redesign the company website.",
    owner: "Alex Morgan",
    status: "In Progress",
    priority: "High",
    progress: 75,
    startDate: "2026-11-01",
    dueDate: "2026-11-29",
    createdAt: "2026-11-01",
  },
  {
    id: "project-2",
    name: "Mobile Application",
    description: "Build a cross-platform mobile app.",
    owner: "Sarah Wilson",
    status: "Planning",
    priority: "Medium",
    progress: 10,
    startDate: "2026-11-15",
    dueDate: "2026-12-15",
    createdAt: "2026-11-15",
  },
  {
    id: "project-3",
    name: "Marketing Campaign",
    description: "Launch the new marketing campaign.",
    owner: "John Smith",
    status: "Completed",
    priority: "Low",
    progress: 100,
    startDate: "2026-10-01",
    dueDate: "2026-11-20",
    createdAt: "2026-10-01",
  },
];

export function getProjects(): Project[] {
  try {
    const stored = localStorage.getItem(STORAGE_KEY);

    if (stored === null) {
      localStorage.setItem(
        STORAGE_KEY,
        JSON.stringify(initialProjects)
      );
      return initialProjects;
    }

    const parsed: unknown = JSON.parse(stored);
    return Array.isArray(parsed) ? parsed as Project[] : initialProjects;
  } catch {
    return initialProjects;
  }
}

export function saveProjects(projects: Project[]): void {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(projects));
}
