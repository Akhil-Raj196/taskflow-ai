
export type TeamRole =
  | "Admin"
  | "Project Manager"
  | "Developer"
  | "Designer"
  | "QA"
  | "Member";

export type MemberStatus = "Active" | "Inactive";

export interface TeamMember {
  id: string;
  name: string;
  email: string;
  role: TeamRole;
  department?: string;
  status?: MemberStatus;
  projectIds: string[];
  createdAt: string;
}

export type TeamFormValues = Omit<
  TeamMember,
  "id" | "createdAt"
>;
