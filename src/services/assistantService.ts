import type { Project } from "../types/project";
import type { Task } from "../types/task";
import type { TeamMember } from "../types/team";
import { SESSION_EXPIRED } from "./api";

interface WorkspaceData {
  projects: Project[];
  tasks: Task[];
  members: TeamMember[];
}

export async function requestAssistantResponse(question: string, context: WorkspaceData): Promise<string> {
  let response: Response;
  try {
    response = await fetch(`${import.meta.env.VITE_API_URL ?? ""}/api/ai/chat`, {
      method: "POST",
      credentials: "include",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ message: question, context }),
    });
  } catch {
    throw new Error("Unable to reach the AI backend. Check that the server is running.");
  }
  if (response.status === 401) window.dispatchEvent(new Event(SESSION_EXPIRED));
  const data: unknown = await response.json().catch(() => null);
  if (!response.ok || !data || typeof data !== "object" || !("reply" in data) || typeof data.reply !== "string") {
    const error = data && typeof data === "object" && "message" in data && typeof data.message === "string" ? data.message : "Unable to generate an AI response.";
    throw new Error(error);
  }
  return data.reply;
}
