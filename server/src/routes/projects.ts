import { randomUUID } from "node:crypto";
import { Router } from "express";
import { z } from "zod";
import { database } from "../db.js";
import { canAccessProject, requireOrigin, requireUser } from "../middleware/access.js";
import type { User } from "./auth.js";
import { subscribe } from "../events.js";

const router = Router();
router.use(requireOrigin, requireUser);
const projectSchema = z.object({
  name: z.string().trim().min(1).max(80), description: z.string().trim().max(5000).default(""),
  status: z.enum(["Planning", "In Progress", "On Hold", "Completed"]),
  priority: z.enum(["Low", "Medium", "High"]),
  startDate: z.iso.date().nullable(), dueDate: z.iso.date().nullable(),
}).refine((v) => !v.startDate || !v.dueDate || v.startDate <= v.dueDate, { message: "Due date must not be earlier than start date." });
const uuid = z.uuid();
const pageSchema = z.object({ limit: z.coerce.number().int().min(1).max(100).default(50), offset: z.coerce.number().int().min(0).default(0) });

router.get("/", async (req, res) => {
  const paging = pageSchema.safeParse(req.query);
  if (!paging.success) return res.status(400).json({ success: false, message: "Invalid pagination." });
  const user: User = res.locals.user;
  const result = await database().query(`SELECT p.id,p.name,p.description,p.status,p.priority,p.owner_id AS "ownerId", owner.name AS "ownerName",p.start_date AS "startDate",p.due_date AS "dueDate",p.created_at AS "createdAt",
    ($2='admin' OR ($2='manager' AND (p.owner_id=$1 OR EXISTS (SELECT 1 FROM project_members manager WHERE manager.project_id=p.id AND manager.user_id=$1 AND manager.role='manager')))) AS "canManage"
    FROM projects p JOIN users owner ON owner.id=p.owner_id WHERE $2='admin' OR ($2='manager' AND p.owner_id=$1) OR EXISTS (SELECT 1 FROM project_members pm WHERE pm.project_id=p.id AND pm.user_id=$1)
    ORDER BY p.created_at DESC,p.id LIMIT $3 OFFSET $4`, [user.id, user.role, paging.data.limit, paging.data.offset]);
  return res.json({ success: true, data: result.rows, pagination: paging.data });
});
router.post("/", async (req, res) => {
  const user: User = res.locals.user;
  if (user.role !== "admin") return res.status(403).json({ success: false, message: "Only administrators can create projects." });
  const parsed = projectSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ success: false, message: "Invalid project details." });
  const v = parsed.data; const id = randomUUID();
  const client = await database().connect();
  try {
    await client.query("BEGIN");
    await client.query("INSERT INTO projects(id,owner_id,name,description,status,priority,start_date,due_date) VALUES ($1,$2,$3,$4,$5,$6,$7,$8)", [id,user.id,v.name,v.description,v.status,v.priority,v.startDate,v.dueDate]);
    await client.query("INSERT INTO activity_records(id,project_id,actor_id,action,target_type,target_id) VALUES ($1,$2,$3,'project created','project',$2)", [randomUUID(),id,user.id]);
    await client.query("COMMIT");
  } catch (error) { await client.query("ROLLBACK"); throw error; } finally { client.release(); }
  return res.status(201).json({ success: true, data: { id } });
});
router.get("/:projectId/events", async (req, res) => {
  const id=uuid.safeParse(req.params.projectId);
  if(!id.success) return res.status(400).json({success:false,message:"Invalid project ID."});
  if(!await canAccessProject(res.locals.user,id.data)) return res.status(404).json({success:false,message:"Project not found."});
  subscribe(req,res,id.data);
});
router.get("/:projectId/progress", async(req,res)=>{
  const id=uuid.safeParse(req.params.projectId);if(!id.success)return res.status(400).json({success:false,message:"Invalid project ID."});
  const user:User=res.locals.user;if(!await canAccessProject(user,id.data))return res.status(404).json({success:false,message:"Project not found."});
  const manage=await canAccessProject(user,id.data,true);
  const tasks=await database().query<{total:string;completed:string;pending:string;in_progress:string;blocked:string}>(`WITH visible AS (SELECT t.*, (t.status<>'Completed' AND EXISTS(SELECT 1 FROM task_dependencies d JOIN tasks prerequisite ON prerequisite.id=d.prerequisite_id WHERE d.task_id=t.id AND prerequisite.status<>'Completed')) AS blocked FROM tasks t WHERE t.project_id=$1 AND ($2::boolean OR t.assignee_id=$3)) SELECT count(*) AS total,count(*) FILTER(WHERE status='Completed') AS completed,count(*) FILTER(WHERE status='To Do' AND NOT blocked) AS pending,count(*) FILTER(WHERE status IN ('In Progress','In Review') AND NOT blocked) AS in_progress,count(*) FILTER(WHERE blocked) AS blocked FROM visible`,[id.data,manage,user.id]);
  const milestones=await database().query<{total:string;completed:string}>("SELECT count(*) AS total,count(*) FILTER(WHERE status='Completed') AS completed FROM milestones WHERE project_id=$1",[id.data]);
  const r=tasks.rows[0],total=Number(r.total),completed=Number(r.completed);
  return res.json({success:true,data:{total,completed,pending:Number(r.pending),inProgress:Number(r.in_progress),blocked:Number(r.blocked),percent:total?Math.round(completed*100/total):0,milestones:{total:Number(milestones.rows[0].total),completed:Number(milestones.rows[0].completed)}}});
});
router.get("/:projectId", async (req, res) => {
  const id = uuid.safeParse(req.params.projectId);
  if (!id.success) return res.status(400).json({ success: false, message: "Invalid project ID." });
  if (!await canAccessProject(res.locals.user, id.data)) return res.status(404).json({ success: false, message: "Project not found." });
  const result = await database().query('SELECT id,name,description,status,priority,owner_id AS "ownerId",start_date AS "startDate",due_date AS "dueDate",created_at AS "createdAt" FROM projects WHERE id=$1', [id.data]);
  return res.json({ success: true, data: result.rows[0] });
});
router.put("/:projectId", async (req, res) => {
  const id = uuid.safeParse(req.params.projectId); const values = projectSchema.safeParse(req.body);
  if (!id.success || !values.success) return res.status(400).json({ success: false, message: "Invalid project details." });
  if (!await canAccessProject(res.locals.user, id.data, true)) return res.status(404).json({ success: false, message: "Project not found." });
  const v=values.data;
  await database().query("UPDATE projects SET name=$2,description=$3,status=$4,priority=$5,start_date=$6,due_date=$7 WHERE id=$1", [id.data,v.name,v.description,v.status,v.priority,v.startDate,v.dueDate]);
  return res.json({ success: true });
});
router.delete("/:projectId", async (req, res) => {
  const id=uuid.safeParse(req.params.projectId); const user: User = res.locals.user;
  if (!id.success) return res.status(400).json({ success: false, message: "Invalid project ID." });
  if (user.role !== "admin") return res.status(403).json({ success: false, message: "Only administrators can delete projects." });
  const result=await database().query("DELETE FROM projects WHERE id=$1",[id.data]);
  return result.rowCount ? res.json({success:true}) : res.status(404).json({success:false,message:"Project not found."});
});
router.get("/:projectId/members", async (req,res) => {
  const project=uuid.safeParse(req.params.projectId);if(!project.success)return res.status(400).json({success:false,message:"Invalid project ID."});
  if(!await canAccessProject(res.locals.user,project.data))return res.status(404).json({success:false,message:"Project not found."});
  const result=await database().query(`SELECT u.id,u.name,u.email,u.role,COALESCE(pm.role,'manager') AS "projectRole" FROM projects p JOIN users u ON u.id=p.owner_id OR EXISTS (SELECT 1 FROM project_members membership WHERE membership.project_id=p.id AND membership.user_id=u.id) LEFT JOIN project_members pm ON pm.project_id=p.id AND pm.user_id=u.id WHERE p.id=$1 ORDER BY u.name,u.id`,[project.data]);
  return res.json({success:true,data:result.rows});
});
router.delete("/:projectId/members/:userId",async(req,res)=>{
  const actor:User=res.locals.user;const project=uuid.safeParse(req.params.projectId),target=uuid.safeParse(req.params.userId);
  if(!project.success||!target.success)return res.status(400).json({success:false,message:"Invalid membership."});
  if(actor.role!=="admin")return res.status(403).json({success:false,message:"Only administrators can manage project members."});
  const result=await database().query("DELETE FROM project_members WHERE project_id=$1 AND user_id=$2",[project.data,target.data]);
  return result.rowCount?res.json({success:true}):res.status(404).json({success:false,message:"Membership not found."});
});
router.put("/:projectId/members/:userId", async (req, res) => {
  const user: User = res.locals.user; const project = uuid.safeParse(req.params.projectId); const target = uuid.safeParse(req.params.userId);
  const role = z.object({ role: z.enum(["manager", "member"]) }).safeParse(req.body);
  if (!project.success || !target.success || !role.success) return res.status(400).json({success:false,message:"Invalid membership."});
  if (user.role !== "admin") return res.status(403).json({success:false,message:"Only administrators can manage project members."});
  const existing = await database().query("SELECT role FROM users WHERE id=$1", [target.data]);
  if (!existing.rowCount || !await canAccessProject(user, project.data)) return res.status(404).json({success:false,message:"Project or user not found."});
  if (role.data.role === "manager" && existing.rows[0].role !== "manager") return res.status(400).json({success:false,message:"The user must have the manager role."});
  await database().query("INSERT INTO project_members(project_id,user_id,role) VALUES($1,$2,$3) ON CONFLICT(project_id,user_id) DO UPDATE SET role=excluded.role",[project.data,target.data,role.data.role]);
  return res.json({success:true});
});
export default router;
