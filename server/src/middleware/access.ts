import type { NextFunction, Request, Response } from "express";
import { currentUser, type User } from "../routes/auth.js";
import { database } from "../db.js";

export async function requireUser(req: Request, res: Response, next: NextFunction): Promise<void> {
  const user = await currentUser(req);
  if (!user) { res.status(401).json({ success: false, message: "Session expired or not signed in." }); return; }
  res.locals.user = user;
  next();
}

export function requireOrigin(req: Request, res: Response, next: NextFunction): void {
  if (["GET", "HEAD", "OPTIONS"].includes(req.method)) { next(); return; }
  if (req.get("origin") !== (process.env.CLIENT_URL || "http://localhost:5173")) {
    res.status(403).json({ success: false, message: "Invalid request origin." }); return;
  }
  next();
}

export async function canAccessProject(user: User, projectId: string, manage = false): Promise<boolean> {
  const result = await database().query<{ allowed: boolean }>(`SELECT EXISTS (
    SELECT 1 FROM projects p
    WHERE p.id = $1 AND (
      $3 = 'admin' OR (
        $3 = 'manager' AND (p.owner_id = $2 OR EXISTS (SELECT 1 FROM project_members pm WHERE pm.project_id=p.id AND pm.user_id=$2 AND pm.role='manager'))
      ) OR (NOT $4::boolean AND EXISTS (SELECT 1 FROM project_members pm WHERE pm.project_id=p.id AND pm.user_id=$2))
    )
  ) AS allowed`, [projectId, user.id, user.role, manage]);
  return result.rows[0].allowed;
}

export async function canAccessTask(user: User, taskId: string, manage = false): Promise<boolean> {
  const result = await database().query<{ allowed: boolean }>(`SELECT EXISTS (
    SELECT 1 FROM tasks t JOIN projects p ON p.id=t.project_id
    WHERE t.id=$1 AND (
      $3='admin' OR ($3='manager' AND (p.owner_id=$2 OR EXISTS (SELECT 1 FROM project_members pm WHERE pm.project_id=p.id AND pm.user_id=$2 AND pm.role='manager'))) OR
      (NOT $4::boolean AND t.assignee_id=$2 AND EXISTS (SELECT 1 FROM project_members pm WHERE pm.project_id=p.id AND pm.user_id=$2))
    )
  ) AS allowed`, [taskId, user.id, user.role, manage]);
  return result.rows[0].allowed;
}
