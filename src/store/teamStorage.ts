
import type { TeamMember } from "../types/team";

const STORAGE_KEY = "taskflow-team";

const initialMembers: TeamMember[] = [
  {
    id: "member-1",
    name: "Alex Morgan",
    email: "alex@taskflow.com",
    role: "Project Manager",
    department: "Management",
    status: "Active",
    projectIds: ["project-1"],
    createdAt: "2026-11-01",
  },
  {
    id: "member-2",
    name: "Sarah Wilson",
    email: "sarah@taskflow.com",
    role: "Developer",
    department: "Engineering",
    status: "Active",
    projectIds: ["project-2"],
    createdAt: "2026-11-05",
  },
  {
    id: "member-3",
    name: "John Smith",
    email: "john@taskflow.com",
    role: "Designer",
    department: "Design",
    status: "Active",
    projectIds: ["project-3"],
    createdAt: "2026-11-10",
  },
  {
    id: "member-4",
    name: "Emily Davis",
    email: "emily@taskflow.com",
    role: "QA",
    department: "Quality Assurance",
    status: "Inactive",
    projectIds: [],
    createdAt: "2026-11-12",
  },
];

export function getTeamMembers(): TeamMember[] {
  try {
    const stored = localStorage.getItem(STORAGE_KEY);

    if (stored === null) {
      localStorage.setItem(
        STORAGE_KEY,
        JSON.stringify(initialMembers)
      );
      return initialMembers;
    }

    const parsed: unknown = JSON.parse(stored);

    return Array.isArray(parsed)
      ? parsed as TeamMember[]
      : initialMembers;
  } catch {
    return initialMembers;
  }
}

export function saveTeamMembers(members: TeamMember[]): void {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(members));
}
