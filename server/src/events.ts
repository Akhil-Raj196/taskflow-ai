import type { Request, Response } from "express";
import { currentUser } from "./routes/auth.js";
import { canAccessProject } from "./middleware/access.js";

type EventType = "task.created" | "task.updated" | "task.deleted" | "comment.changed";
type Subscriber = { req: Request; res: Response; projectId: string | null };
const subscribers = new Set<Subscriber>();

export function subscribe(req: Request, res: Response, projectId: string | null): void {
  res.status(200).set({ "Content-Type": "text/event-stream", "Cache-Control": "no-cache, no-transform", Connection: "keep-alive", "X-Accel-Buffering": "no" });
  res.flushHeaders();
  res.write(": connected\n\n");
  const sub = { req, res, projectId };
  subscribers.add(sub);
  const timer = setInterval(() => {
    void (async () => {
      const user = await currentUser(req);
      if (!user || (projectId && !await canAccessProject(user, projectId))) { res.end(); return; }
      res.write(": heartbeat\n\n");
    })().catch(() => res.end());
  }, 30000);
  req.on("close", () => { clearInterval(timer); subscribers.delete(sub); });
}

export async function publishTaskEvent(projectId: string, taskId: string, type: EventType, recipients: Array<string | null>): Promise<void> {
  await Promise.all([...subscribers].filter((sub) => !sub.projectId || sub.projectId === projectId).map(async (sub) => {
    try {
      const user = await currentUser(sub.req);
      if (!user) { sub.res.end(); return; }
      if (!await canAccessProject(user, projectId)) { if (sub.projectId) sub.res.end(); return; }
      const manager = await canAccessProject(user, projectId, true);
      if (!manager && !recipients.includes(user.id)) return;
      sub.res.write(`event: ${type}\ndata: ${JSON.stringify({ taskId, projectId })}\n\n`);
    } catch { sub.res.end(); }
  }));
}
