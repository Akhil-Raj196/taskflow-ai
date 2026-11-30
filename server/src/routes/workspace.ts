import { Router } from "express";
import { database } from "../db.js";
import { requireOrigin, requireUser } from "../middleware/access.js";
import type { User } from "./auth.js";

const router=Router();
router.use(requireOrigin,requireUser);
const visibleProjects=`SELECT p.*, ($2='admin' OR ($2='manager' AND (p.owner_id=$1 OR EXISTS(SELECT 1 FROM project_members m WHERE m.project_id=p.id AND m.user_id=$1 AND m.role='manager')))) AS can_manage FROM projects p WHERE $2='admin' OR ($2='manager' AND p.owner_id=$1) OR EXISTS(SELECT 1 FROM project_members m WHERE m.project_id=p.id AND m.user_id=$1)`;
router.get("/",async(_req,res)=>{
  const user:User=res.locals.user; const client=await database().connect();
  try {
    await client.query("BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY");
    const projects=await client.query(`WITH visible AS (${visibleProjects}) SELECT p.id,p.name,p.description,p.status,p.priority,p.owner_id AS "ownerId",u.name AS "ownerName",p.start_date::text AS "startDate",p.due_date::text AS "dueDate",p.created_at AS "createdAt",p.can_manage AS "canManage" FROM visible p JOIN users u ON u.id=p.owner_id ORDER BY p.created_at DESC,p.id`,[user.id,user.role]);
    const tasks=await client.query(`WITH visible AS (${visibleProjects}) SELECT t.id,t.project_id AS "projectId",t.title,t.description,t.assignee_id AS "assigneeId",assignee.name AS "assigneeName",t.status,t.priority,t.start_date::text AS "startDate",t.due_date::text AS "dueDate",t.created_at AS "createdAt",(t.status<>'Completed' AND EXISTS(SELECT 1 FROM task_dependencies d JOIN tasks prerequisite ON prerequisite.id=d.prerequisite_id WHERE d.task_id=t.id AND prerequisite.status<>'Completed')) AS blocked, ARRAY(SELECT d.prerequisite_id FROM task_dependencies d JOIN tasks prerequisite ON prerequisite.id=d.prerequisite_id WHERE d.task_id=t.id AND (p.can_manage OR prerequisite.assignee_id=$1) ORDER BY d.prerequisite_id) AS dependencies, COALESCE((SELECT jsonb_agg(jsonb_build_object('id',s.id,'title',s.title,'completed',s.completed,'createdAt',s.created_at) ORDER BY s.created_at,s.id) FROM subtasks s WHERE s.task_id=t.id),'[]'::jsonb) AS subtasks FROM tasks t JOIN visible p ON p.id=t.project_id LEFT JOIN users assignee ON assignee.id=t.assignee_id WHERE p.can_manage OR t.assignee_id=$1 ORDER BY t.created_at DESC,t.id`,[user.id,user.role]);
    const members=await client.query(`WITH visible AS (${visibleProjects}) SELECT u.id,u.name,u.email,u.role,u.created_at AS "createdAt",ARRAY(SELECT p.id FROM visible p WHERE p.owner_id=u.id OR EXISTS(SELECT 1 FROM project_members membership WHERE membership.project_id=p.id AND membership.user_id=u.id) ORDER BY p.id) AS "projectIds" FROM users u WHERE $2='admin' OR u.id=$1 OR EXISTS(SELECT 1 FROM visible p WHERE p.owner_id=u.id OR EXISTS(SELECT 1 FROM project_members membership WHERE membership.project_id=p.id AND membership.user_id=u.id)) ORDER BY u.name,u.id`,[user.id,user.role]);
    await client.query("COMMIT");return res.json({success:true,data:{projects:projects.rows,tasks:tasks.rows,members:members.rows}});
  }catch(error){await client.query("ROLLBACK");throw error;}finally{client.release();}
});
export default router;
