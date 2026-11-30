import { randomUUID } from "node:crypto";
import { Router } from "express";
import { z } from "zod";
import { database } from "../db.js";
import { canAccessProject, canAccessTask, requireOrigin, requireUser } from "../middleware/access.js";
import type { User } from "./auth.js";
import { publishTaskEvent } from "../events.js";

async function notifyTaskChange(taskId: string, type: "task.updated" | "comment.changed"): Promise<void> {
  const result = await database().query<{project_id:string; assignee_id:string|null}>("SELECT project_id,assignee_id FROM tasks WHERE id=$1",[taskId]);
  if(result.rowCount) await publishTaskEvent(result.rows[0].project_id,taskId,type,[result.rows[0].assignee_id]);
}

const router=Router(); router.use(requireOrigin,requireUser);
const uuid=z.uuid();
const subtask=z.object({title:z.string().trim().min(1).max(150),completed:z.boolean()});
const milestone=z.object({projectId:uuid,title:z.string().trim().min(1).max(100),description:z.string().trim().max(5000).default(""),startDate:z.iso.date().nullable(),dueDate:z.iso.date().nullable(),status:z.enum(["Not Started","In Progress","Completed"])}).refine((v)=>!v.startDate||!v.dueDate||v.startDate<=v.dueDate);
const comment=z.object({body:z.string().trim().min(1).max(5000)});

router.post("/tasks/:taskId/subtasks",async(req,res)=>{
  const task=uuid.safeParse(req.params.taskId);const data=subtask.safeParse(req.body);
  if(!task.success||!data.success)return res.status(400).json({success:false,message:"Invalid subtask."});
  if(!await canAccessTask(res.locals.user,task.data,true))return res.status(404).json({success:false,message:"Task not found."});
  const id=randomUUID();await database().query("INSERT INTO subtasks(id,task_id,title,completed) VALUES($1,$2,$3,$4)",[id,task.data,data.data.title,data.data.completed]);
  await notifyTaskChange(task.data,"task.updated");
  return res.status(201).json({success:true,data:{id}});
});
router.put("/tasks/:taskId/subtasks/:subtaskId",async(req,res)=>{
  const task=uuid.safeParse(req.params.taskId);const id=uuid.safeParse(req.params.subtaskId);const data=subtask.safeParse(req.body);
  if(!task.success||!id.success||!data.success)return res.status(400).json({success:false,message:"Invalid subtask."});
  if(!await canAccessTask(res.locals.user,task.data,true))return res.status(404).json({success:false,message:"Task not found."});
  const result=await database().query("UPDATE subtasks SET title=$3,completed=$4 WHERE task_id=$1 AND id=$2",[task.data,id.data,data.data.title,data.data.completed]);
  if(result.rowCount)await notifyTaskChange(task.data,"task.updated");
  return result.rowCount?res.json({success:true}):res.status(404).json({success:false,message:"Subtask not found."});
});
router.delete("/tasks/:taskId/subtasks/:subtaskId",async(req,res)=>{
  const task=uuid.safeParse(req.params.taskId);const id=uuid.safeParse(req.params.subtaskId);
  if(!task.success||!id.success)return res.status(400).json({success:false,message:"Invalid subtask ID."});
  if(!await canAccessTask(res.locals.user,task.data,true))return res.status(404).json({success:false,message:"Task not found."});
  const result=await database().query("DELETE FROM subtasks WHERE task_id=$1 AND id=$2",[task.data,id.data]);
  if(result.rowCount)await notifyTaskChange(task.data,"task.updated");
  return result.rowCount?res.json({success:true}):res.status(404).json({success:false,message:"Subtask not found."});
});
router.get("/projects/:projectId/milestones",async(req,res)=>{
  const project=uuid.safeParse(req.params.projectId);if(!project.success)return res.status(400).json({success:false,message:"Invalid project ID."});
  if(!await canAccessProject(res.locals.user,project.data))return res.status(404).json({success:false,message:"Project not found."});
  const result=await database().query('SELECT id,project_id AS "projectId",title,description,start_date AS "startDate",due_date AS "dueDate",status,completed_at AS "completedAt" FROM milestones WHERE project_id=$1 ORDER BY due_date NULLS LAST,id',[project.data]);
  return res.json({success:true,data:result.rows});
});
router.post("/milestones",async(req,res)=>{
  const data=milestone.safeParse(req.body);if(!data.success)return res.status(400).json({success:false,message:"Invalid milestone."});
  const user:User=res.locals.user;const v=data.data;if(!await canAccessProject(user,v.projectId,true))return res.status(404).json({success:false,message:"Project not found."});
  const id=randomUUID();const client=await database().connect();try{
    await client.query("BEGIN");await client.query("INSERT INTO milestones(id,project_id,title,description,start_date,due_date,status,completed_at) VALUES($1,$2,$3,$4,$5,$6,$7,CASE WHEN $7='Completed' THEN now() ELSE NULL END)",[id,v.projectId,v.title,v.description,v.startDate,v.dueDate,v.status]);
    if(v.status==="Completed")await client.query("INSERT INTO activity_records(id,project_id,actor_id,action,target_type,target_id) VALUES($1,$2,$3,'milestone completed','milestone',$4)",[randomUUID(),v.projectId,user.id,id]);
    await client.query("COMMIT");
  }catch(error){await client.query("ROLLBACK");throw error;}finally{client.release();}
  return res.status(201).json({success:true,data:{id}});
});
router.put("/milestones/:milestoneId",async(req,res)=>{
  const id=uuid.safeParse(req.params.milestoneId);const data=milestone.safeParse(req.body);
  if(!id.success||!data.success)return res.status(400).json({success:false,message:"Invalid milestone."});
  const v=data.data;const user:User=res.locals.user;if(!await canAccessProject(user,v.projectId,true))return res.status(404).json({success:false,message:"Project not found."});
  const client=await database().connect();try{
    await client.query("BEGIN");const old=await client.query<{status:string}>("SELECT status FROM milestones WHERE id=$1 AND project_id=$2 FOR UPDATE",[id.data,v.projectId]);
    if(!old.rowCount){await client.query("ROLLBACK");return res.status(404).json({success:false,message:"Milestone not found."});}
    await client.query("UPDATE milestones SET title=$3,description=$4,start_date=$5,due_date=$6,status=$7,completed_at=CASE WHEN $7='Completed' THEN COALESCE(completed_at,now()) ELSE NULL END WHERE id=$1 AND project_id=$2",[id.data,v.projectId,v.title,v.description,v.startDate,v.dueDate,v.status]);
    if(old.rows[0].status!=="Completed"&&v.status==="Completed")await client.query("INSERT INTO activity_records(id,project_id,actor_id,action,target_type,target_id) VALUES($1,$2,$3,'milestone completed','milestone',$4)",[randomUUID(),v.projectId,user.id,id.data]);
    await client.query("COMMIT");
  }catch(error){await client.query("ROLLBACK");throw error;}finally{client.release();}return res.json({success:true});
});
router.delete("/projects/:projectId/milestones/:milestoneId",async(req,res)=>{
  const project=uuid.safeParse(req.params.projectId),id=uuid.safeParse(req.params.milestoneId);if(!project.success||!id.success)return res.status(400).json({success:false,message:"Invalid ID."});
  if(!await canAccessProject(res.locals.user,project.data,true))return res.status(404).json({success:false,message:"Project not found."});
  const result=await database().query("DELETE FROM milestones WHERE project_id=$1 AND id=$2",[project.data,id.data]);return result.rowCount?res.json({success:true}):res.status(404).json({success:false,message:"Milestone not found."});
});
router.get("/tasks/:taskId/comments",async(req,res)=>{
  const task=uuid.safeParse(req.params.taskId);if(!task.success)return res.status(400).json({success:false,message:"Invalid task ID."});
  if(!await canAccessTask(res.locals.user,task.data))return res.status(404).json({success:false,message:"Task not found."});
  const result=await database().query('SELECT c.id,c.body,c.author_id AS "authorId",u.name AS "authorName",c.created_at AS "createdAt",c.updated_at AS "updatedAt" FROM comments c JOIN users u ON u.id=c.author_id WHERE c.task_id=$1 ORDER BY c.created_at,c.id LIMIT 200',[task.data]);return res.json({success:true,data:result.rows});
});
router.post("/tasks/:taskId/comments",async(req,res)=>{
  const task=uuid.safeParse(req.params.taskId),data=comment.safeParse(req.body);if(!task.success||!data.success)return res.status(400).json({success:false,message:"Invalid comment."});
  const user:User=res.locals.user;if(!await canAccessTask(user,task.data))return res.status(404).json({success:false,message:"Task not found."});
  const id=randomUUID();await database().query("INSERT INTO comments(id,task_id,author_id,body) VALUES($1,$2,$3,$4)",[id,task.data,user.id,data.data.body]);await notifyTaskChange(task.data,"comment.changed");return res.status(201).json({success:true,data:{id}});
});
router.put("/tasks/:taskId/comments/:commentId",async(req,res)=>{
  const task=uuid.safeParse(req.params.taskId),id=uuid.safeParse(req.params.commentId),data=comment.safeParse(req.body);if(!task.success||!id.success||!data.success)return res.status(400).json({success:false,message:"Invalid comment."});
  const user:User=res.locals.user;if(!await canAccessTask(user,task.data))return res.status(404).json({success:false,message:"Task not found."});
  const result=await database().query("UPDATE comments SET body=$4,updated_at=now() WHERE task_id=$1 AND id=$2 AND author_id=$3",[task.data,id.data,user.id,data.data.body]);if(result.rowCount) await notifyTaskChange(task.data,"comment.changed");return result.rowCount?res.json({success:true}):res.status(404).json({success:false,message:"Comment not found."});
});
router.delete("/tasks/:taskId/comments/:commentId",async(req,res)=>{
  const task=uuid.safeParse(req.params.taskId),id=uuid.safeParse(req.params.commentId);if(!task.success||!id.success)return res.status(400).json({success:false,message:"Invalid comment ID."});
  const user:User=res.locals.user;if(!await canAccessTask(user,task.data))return res.status(404).json({success:false,message:"Task not found."});
  const result=await database().query("DELETE FROM comments WHERE task_id=$1 AND id=$2 AND author_id=$3",[task.data,id.data,user.id]);if(result.rowCount) await notifyTaskChange(task.data,"comment.changed");return result.rowCount?res.json({success:true}):res.status(404).json({success:false,message:"Comment not found."});
});
router.get("/projects/:projectId/activity",async(req,res)=>{
  const project=uuid.safeParse(req.params.projectId);if(!project.success)return res.status(400).json({success:false,message:"Invalid project ID."});
  const user:User=res.locals.user;if(!await canAccessProject(user,project.data))return res.status(404).json({success:false,message:"Project not found."});
  const manage=await canAccessProject(user,project.data,true);
  const result=await database().query(`SELECT a.id,a.action,a.target_type AS "targetType",a.target_id AS "targetId",a.created_at AS "createdAt",u.name AS "actorName" FROM activity_records a LEFT JOIN users u ON u.id=a.actor_id WHERE a.project_id=$1 AND ($2::boolean OR a.target_type<>'task' OR EXISTS(SELECT 1 FROM tasks t WHERE t.id=a.target_id AND t.assignee_id=$3)) ORDER BY a.created_at DESC LIMIT 100`,[project.data,manage,user.id]);return res.json({success:true,data:result.rows});
});
export default router;
