import { randomUUID } from "node:crypto";
import { Router } from "express";
import { z } from "zod";
import { database } from "../db.js";
import type { PoolClient } from "pg";
import { canAccessProject, canAccessTask, requireOrigin, requireUser } from "../middleware/access.js";
import type { User } from "./auth.js";
import { publishTaskEvent } from "../events.js";

const router = Router();
router.use(requireOrigin, requireUser);
const uuid = z.uuid();
const taskSchema = z.object({
  projectId: uuid, title: z.string().trim().min(1).max(100), description: z.string().trim().max(5000).default(""),
  assigneeId: uuid.nullable(), status: z.enum(["To Do", "In Progress", "In Review", "Completed"]),
  priority: z.enum(["Low", "Medium", "High"]), startDate: z.iso.date().nullable(), dueDate: z.iso.date().nullable(),
  dependencies: z.array(uuid).max(100).refine((items)=>new Set(items).size===items.length).optional(),
}).refine((v) => !v.startDate || !v.dueDate || v.startDate <= v.dueDate);
const pagination = z.object({ projectId: uuid, limit: z.coerce.number().int().min(1).max(100).default(50), offset: z.coerce.number().int().min(0).default(0) });
const fields = `t.id,t.project_id AS "projectId",t.title,t.description,t.assignee_id AS "assigneeId",t.status,t.priority,t.start_date AS "startDate",t.due_date AS "dueDate",t.created_at AS "createdAt",t.updated_at AS "updatedAt"`;

async function assigneeInProject(projectId: string, assigneeId: string | null): Promise<boolean> {
  if (!assigneeId) return true;
  const result = await database().query("SELECT 1 FROM projects p WHERE p.id=$1 AND (p.owner_id=$2 OR EXISTS (SELECT 1 FROM project_members pm WHERE pm.project_id=p.id AND pm.user_id=$2))", [projectId, assigneeId]);
  return !!result.rowCount;
}
class InvalidDependencies extends Error {}
async function replaceDependencies(client: PoolClient, taskId: string, projectId: string, dependencies: string[]): Promise<void> {
  await client.query("SELECT pg_advisory_xact_lock(hashtextextended($1,0))",[projectId]);
  const valid=await client.query<{count:string}>("SELECT count(*) FROM tasks WHERE project_id=$1 AND id=ANY($2::uuid[])",[projectId,dependencies]);
  if(Number(valid.rows[0].count)!==dependencies.length) throw new InvalidDependencies("Dependencies must belong to the same project.");
  const cycle=await client.query("WITH RECURSIVE reach(id) AS (SELECT unnest($2::uuid[]) UNION SELECT d.prerequisite_id FROM task_dependencies d JOIN reach r ON d.task_id=r.id) SELECT 1 FROM reach WHERE id=$1 LIMIT 1",[taskId,dependencies]);
  if(cycle.rowCount)throw new InvalidDependencies("This would create a circular dependency.");
  await client.query("DELETE FROM task_dependencies WHERE task_id=$1",[taskId]);
  await client.query("INSERT INTO task_dependencies(task_id,prerequisite_id) SELECT $1,unnest($2::uuid[])",[taskId,dependencies]);
}
router.get("/", async (req, res) => {
  const parsed = pagination.safeParse(req.query); if (!parsed.success) return res.status(400).json({success:false,message:"Invalid query."});
  const user: User = res.locals.user; const {projectId,limit,offset} = parsed.data;
  if (!await canAccessProject(user, projectId)) return res.status(404).json({success:false,message:"Project not found."});
  const manage = await canAccessProject(user, projectId, true);
  const result=await database().query(`SELECT ${fields},
    (SELECT u.name FROM users u WHERE u.id=t.assignee_id) AS "assigneeName",
    (t.status<>'Completed' AND EXISTS(SELECT 1 FROM task_dependencies d JOIN tasks pre ON pre.id=d.prerequisite_id WHERE d.task_id=t.id AND pre.status<>'Completed')) AS blocked,
    ARRAY(SELECT d.prerequisite_id FROM task_dependencies d JOIN tasks pre ON pre.id=d.prerequisite_id WHERE d.task_id=t.id AND ($2::boolean OR pre.assignee_id=$3) ORDER BY d.prerequisite_id) AS dependencies,
    COALESCE((SELECT jsonb_agg(jsonb_build_object('id',s.id,'title',s.title,'completed',s.completed,'createdAt',s.created_at) ORDER BY s.created_at,s.id) FROM subtasks s WHERE s.task_id=t.id),'[]'::jsonb) AS subtasks
    FROM tasks t WHERE t.project_id=$1 AND ($2::boolean OR t.assignee_id=$3) ORDER BY t.created_at DESC,t.id LIMIT $4 OFFSET $5`,[projectId,manage,user.id,limit,offset]);
  return res.json({success:true,data:result.rows,pagination:{limit,offset}});
});
router.get("/:taskId", async (req, res) => {
  const id=uuid.safeParse(req.params.taskId); if(!id.success) return res.status(400).json({success:false,message:"Invalid task ID."});
  if (!await canAccessTask(res.locals.user,id.data)) return res.status(404).json({success:false,message:"Task not found."});
  const user:User=res.locals.user; const manager=await canAccessTask(user,id.data,true);
  const result=await database().query(`SELECT ${fields} FROM tasks t WHERE t.id=$1`,[id.data]);
  const subtasks=await database().query('SELECT id,title,completed,created_at AS "createdAt" FROM subtasks WHERE task_id=$1 ORDER BY created_at,id',[id.data]);
  const dependencies=await database().query('SELECT d.prerequisite_id FROM task_dependencies d JOIN tasks prerequisite ON prerequisite.id=d.prerequisite_id WHERE d.task_id=$1 AND ($2::boolean OR prerequisite.assignee_id=$3) ORDER BY d.prerequisite_id',[id.data,manager,user.id]);
  const blocked=await database().query<{blocked:boolean}>("SELECT status<>'Completed' AND EXISTS(SELECT 1 FROM task_dependencies d JOIN tasks p ON p.id=d.prerequisite_id WHERE d.task_id=t.id AND p.status<>'Completed') AS blocked FROM tasks t WHERE id=$1",[id.data]);
  return res.json({success:true,data:{...result.rows[0],blocked:blocked.rows[0].blocked,subtasks:subtasks.rows,dependencies:dependencies.rows.map((row)=>row.prerequisite_id)}});
});
router.post("/", async (req, res) => {
  const parsed=taskSchema.safeParse(req.body); if(!parsed.success) return res.status(400).json({success:false,message:"Invalid task details."});
  const v=parsed.data; const user:User=res.locals.user;
  if (!await canAccessProject(user,v.projectId,true)) return res.status(404).json({success:false,message:"Project not found."});
  if (!await assigneeInProject(v.projectId,v.assigneeId)) return res.status(400).json({success:false,message:"Assignee must belong to this project."});
  const id=randomUUID(); const client=await database().connect();
  try {
    await client.query("BEGIN");
    await client.query("INSERT INTO tasks(id,project_id,created_by,title,description,assignee_id,status,priority,start_date,due_date) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)",[id,v.projectId,user.id,v.title,v.description,v.assigneeId,v.status,v.priority,v.startDate,v.dueDate]);
    if(v.dependencies)await replaceDependencies(client,id,v.projectId,v.dependencies);
    await client.query("INSERT INTO activity_records(id,project_id,actor_id,action,target_type,target_id) VALUES($1,$2,$3,'task created','task',$4)",[randomUUID(),v.projectId,user.id,id]);
    if(v.assigneeId) await client.query("INSERT INTO notifications(id,recipient_id,task_id,type,title,description) VALUES($1,$2,$3,'assignment','Task assigned',$4)",[randomUUID(),v.assigneeId,id,`You were assigned “${v.title}”.`]);
    await client.query("COMMIT");
  } catch(error) {await client.query("ROLLBACK");if(error instanceof InvalidDependencies)return res.status(400).json({success:false,message:error.message});throw error;} finally {client.release();}
  await publishTaskEvent(v.projectId,id,"task.created",[v.assigneeId]);
  return res.status(201).json({success:true,data:{id}});
});
router.put("/:taskId", async (req,res)=>{
  const id=uuid.safeParse(req.params.taskId); const parsed=taskSchema.safeParse(req.body);
  if(!id.success||!parsed.success) return res.status(400).json({success:false,message:"Invalid task details."});
  const user:User=res.locals.user; const v=parsed.data;
  if(!await canAccessTask(user,id.data,true)) return res.status(404).json({success:false,message:"Task not found."});
  const client=await database().connect();
  let previousAssignee: string | null = null;
  try {
    await client.query("BEGIN");
    const old=await client.query<{project_id:string; assignee_id:string|null; status:string; due_date:string|null}>("SELECT project_id,assignee_id,status,due_date::text FROM tasks WHERE id=$1 FOR UPDATE",[id.data]);
    if(old.rowCount) previousAssignee=old.rows[0].assignee_id;
    if(!old.rowCount || old.rows[0].project_id!==v.projectId) { await client.query("ROLLBACK"); return res.status(400).json({success:false,message:"A task cannot be moved to another project here."}); }
    if(!await assigneeInProject(v.projectId,v.assigneeId)) {await client.query("ROLLBACK");return res.status(400).json({success:false,message:"Assignee must belong to this project."});}
    await client.query("UPDATE tasks SET title=$2,description=$3,assignee_id=$4,status=$5,priority=$6,start_date=$7,due_date=$8,updated_at=now() WHERE id=$1",[id.data,v.title,v.description,v.assigneeId,v.status,v.priority,v.startDate,v.dueDate]);
    if(v.dependencies)await replaceDependencies(client,id.data,v.projectId,v.dependencies);
    const action=old.rows[0].status!=="Completed"&&v.status==="Completed"?"task completed":old.rows[0].assignee_id!==v.assigneeId?(old.rows[0].assignee_id?"task reassigned":"task assigned"):"task updated";
    await client.query("INSERT INTO activity_records(id,project_id,actor_id,action,target_type,target_id) VALUES($1,$2,$3,$4,'task',$5)",[randomUUID(),v.projectId,user.id,action,id.data]);
    if(v.assigneeId && old.rows[0].assignee_id!==v.assigneeId) await client.query("INSERT INTO notifications(id,recipient_id,task_id,type,title,description) VALUES($1,$2,$3,'assignment','Task assigned',$4)",[randomUUID(),v.assigneeId,id.data,`You were assigned “${v.title}”.`]);
    if(v.status === "Completed" || old.rows[0].due_date!==v.dueDate || old.rows[0].assignee_id!==v.assigneeId) {
      await client.query("DELETE FROM notifications WHERE task_id=$1 AND type IN ('reminder','overdue')",[id.data]);
      await client.query("DELETE FROM notification_dedup WHERE task_id=$1",[id.data]);
    }
    await client.query("COMMIT");
  } catch(error) {await client.query("ROLLBACK");if(error instanceof InvalidDependencies)return res.status(400).json({success:false,message:error.message});throw error;} finally {client.release();}
  await publishTaskEvent(v.projectId,id.data,"task.updated",[previousAssignee,v.assigneeId]);
  return res.json({success:true});
});
router.delete("/:taskId",async(req,res)=>{
  const id=uuid.safeParse(req.params.taskId); if(!id.success) return res.status(400).json({success:false,message:"Invalid task ID."});
  if(!await canAccessTask(res.locals.user,id.data,true)) return res.status(404).json({success:false,message:"Task not found."});
  const result=await database().query<{project_id:string;assignee_id:string|null}>("DELETE FROM tasks WHERE id=$1 RETURNING project_id,assignee_id",[id.data]);
  if(!result.rowCount)return res.status(404).json({success:false,message:"Task not found."});
  await publishTaskEvent(result.rows[0].project_id,id.data,"task.deleted",[result.rows[0].assignee_id]);
  return res.json({success:true});
});
router.put("/:taskId/dependencies",async(req,res)=>{
  const id=uuid.safeParse(req.params.taskId); const parsed=z.object({dependencies:z.array(uuid).max(100).refine((values)=>new Set(values).size===values.length)}).safeParse(req.body);
  if(!id.success||!parsed.success) return res.status(400).json({success:false,message:"Invalid dependencies."});
  if(!await canAccessTask(res.locals.user,id.data,true)) return res.status(404).json({success:false,message:"Task not found."});
  const client=await database().connect();
  try {
    await client.query("BEGIN");
    const task=await client.query<{project_id:string}>("SELECT project_id FROM tasks WHERE id=$1",[id.data]);
    if(!task.rowCount) {await client.query("ROLLBACK");return res.status(404).json({success:false,message:"Task not found."});}
    await client.query("SELECT pg_advisory_xact_lock(hashtextextended($1,0))",[task.rows[0].project_id]);
    const valid=await client.query<{count:string}>("SELECT count(*) FROM tasks WHERE project_id=$1 AND id=ANY($2::uuid[])",[task.rows[0].project_id,parsed.data.dependencies]);
    if(Number(valid.rows[0].count)!==parsed.data.dependencies.length) {await client.query("ROLLBACK");return res.status(400).json({success:false,message:"Dependencies must belong to the same project."});}
    const cycle=await client.query(`WITH RECURSIVE reach(id) AS (SELECT unnest($2::uuid[]) UNION SELECT d.prerequisite_id FROM task_dependencies d JOIN reach r ON d.task_id=r.id) SELECT 1 FROM reach WHERE id=$1 LIMIT 1`,[id.data,parsed.data.dependencies]);
    if(cycle.rowCount) {await client.query("ROLLBACK");return res.status(400).json({success:false,message:"This would create a circular dependency."});}
    await client.query("DELETE FROM task_dependencies WHERE task_id=$1",[id.data]);
    await client.query("INSERT INTO task_dependencies(task_id,prerequisite_id) SELECT $1,unnest($2::uuid[])",[id.data,parsed.data.dependencies]);
    await client.query("COMMIT");
  } catch(error) {await client.query("ROLLBACK");throw error;} finally {client.release();}
  const affected=await database().query<{project_id:string;assignee_id:string|null}>("SELECT project_id,assignee_id FROM tasks WHERE id=$1",[id.data]);
  if(affected.rowCount)await publishTaskEvent(affected.rows[0].project_id,id.data,"task.updated",[affected.rows[0].assignee_id]);
  return res.json({success:true});
});
export default router;
