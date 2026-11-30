import { createContext, useContext } from "react";
import type { AuthUser } from "../services/authService";
import type { Project } from "../types/project";
import type { Task } from "../types/task";
import type { TeamMember } from "../types/team";

export interface WorkspaceValue { user:AuthUser; projects:Project[]; tasks:Task[]; members:TeamMember[]; loading:boolean; error:string|null; refresh:()=>Promise<void> }
export const WORKSPACE_EVENT = "taskflow-workspace-event";
export const WorkspaceContext=createContext<WorkspaceValue | null>(null);
export function useWorkspace():WorkspaceValue {const value=useContext(WorkspaceContext);if(!value)throw new Error("WorkspaceProvider missing");return value;}
