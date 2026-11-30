import { createHash, randomUUID } from "node:crypto";
import { Router } from "express";
import { z } from "zod";
import { database } from "../db.js";
import { requireOrigin, requireUser } from "../middleware/access.js";
import type { User } from "./auth.js";

const router=Router();router.use(requireOrigin,requireUser);
const id=z.string().min(1).max(128);
const date=z.iso.date();
const project=z.object({id,name:z.string().trim().min(1).max(80),description:z.string().max(5000).default(""),status:z.enum(["Planning","In Progress","On Hold","Completed"]),priority:z.enum(["Low","Medium","High"]),startDate:date,dueDate:date,createdAt:date}).refine((p)=>p.startDate<=p.dueDate);
const subtask=z.object({id,title:z.string().trim().min(1).max(150),completed:z.boolean(),createdAt:date});
const task=z.object({id,projectId:id,title:z.string().trim().min(1).max(100),description:z.string().max(5000).default(""),assignee:z.string().trim().max(100),status:z.enum(["To Do","In Progress","In Review","Completed"]),priority:z.enum(["Low","Medium","High"]),dueDate:date,createdAt:date,dependencies:z.array(id).max(100).default([]),subtasks:z.array(subtask).max(500).default([])});
const milestone=z.object({id,projectId:id,title:z.string().trim().min(1).max(100),description:z.string().max(5000).default(""),startDate:date,dueDate:date,status:z.enum(["Not Started","In Progress","Completed"]),completedAt:z.iso.datetime({offset:true}).nullable().optional()}).refine((m)=>m.startDate<=m.dueDate);
const schema=z.object({projects:z.array(project).max(500),tasks:z.array(task).max(5000),milestones:z.array(milestone).max(5000).default([]),assignees:z.record(z.string().min(1).max(100),z.uuid().nullable())});

router.post("/",async(req,res)=>{
  const actor:User=res.locals.user;
  if(actor.role!=="admin")return res.status(403).json({success:false,message:"Only administrators can import legacy data."});
  const parsed=schema.safeParse(req.body);
  if(!parsed.success)return res.status(400).json({success:false,message:"Legacy data has invalid fields or dates. Your browser data was not changed."});
  const data=parsed.data;
  const projectIds=new Set(data.projects.map((p)=>p.id)),taskById=new Map(data.tasks.map((t)=>[t.id,t]));
  if(projectIds.size!==data.projects.length||taskById.size!==data.tasks.length||new Set(data.milestones.map((m)=>m.id)).size!==data.milestones.length)
    return res.status(400).json({success:false,message:"Legacy data contains duplicate IDs."});
  if(data.tasks.some((t)=>!projectIds.has(t.projectId))||data.milestones.some((m)=>!projectIds.has(m.projectId)))
    return res.status(400).json({success:false,message:"A task or milestone refers to a missing project."});
  if(data.tasks.some((t)=>t.assignee && !Object.hasOwn(data.assignees,t.assignee)))
    return res.status(400).json({success:false,message:"Choose an account or 'Unassigned' for every legacy assignee."});
  if(data.tasks.some((t)=>new Set(t.dependencies).size!==t.dependencies.length || t.dependencies.some((dependency)=>!taskById.has(dependency)||taskById.get(dependency)?.projectId!==t.projectId)))
    return res.status(400).json({success:false,message:"A dependency is duplicated, missing, or belongs to another project."});
  const visiting=new Set<string>(),visited=new Set<string>();
  const cycle=(taskId:string):boolean=>{if(visiting.has(taskId))return true;if(visited.has(taskId))return false;visiting.add(taskId);const found=taskById.get(taskId)!.dependencies.some(cycle);visiting.delete(taskId);visited.add(taskId);return found;};
  if(data.tasks.some((t)=>cycle(t.id)))return res.status(400).json({success:false,message:"Legacy tasks contain a circular dependency."});
  const chosen=[...new Set(Object.values(data.assignees).filter((v):v is string=>v!==null))];
  const hash=createHash("sha256").update(JSON.stringify({projects:data.projects,tasks:data.tasks,milestones:data.milestones})).digest("hex");
  const client=await database().connect();
  try{
    await client.query("BEGIN");
    const users=await client.query<{id:string;role:string}>("SELECT id,role FROM users WHERE id=ANY($1::uuid[])",[chosen]);
    if(users.rowCount!==chosen.length){await client.query("ROLLBACK");return res.status(400).json({success:false,message:"One or more mapped accounts no longer exist."});}
    const inserted=await client.query("INSERT INTO legacy_imports(imported_by,data_hash) VALUES($1,$2) ON CONFLICT DO NOTHING RETURNING 1",[actor.id,hash]);
    if(!inserted.rowCount){await client.query("ROLLBACK");return res.status(409).json({success:false,message:"This data and mapping were already imported."});}
    const projects=new Map(data.projects.map((item)=>[item.id,randomUUID()]));
    const tasks=new Map(data.tasks.map((item)=>[item.id,randomUUID()]));
    const roles=new Map(users.rows.map((u)=>[u.id,u.role]));
    for(const p of data.projects){
      const projectId=projects.get(p.id)!;
      await client.query("INSERT INTO projects(id,owner_id,name,description,status,priority,start_date,due_date,created_at) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9)",[projectId,actor.id,p.name,p.description,p.status,p.priority,p.startDate,p.dueDate,p.createdAt]);
      await client.query("INSERT INTO activity_records(id,project_id,actor_id,action,target_type,target_id) VALUES($1,$2,$3,'project created','project',$2)",[randomUUID(),projectId,actor.id]);
    }
    for(const t of data.tasks){
      const taskId=tasks.get(t.id)!,projectId=projects.get(t.projectId)!,assignee=t.assignee?data.assignees[t.assignee]:null;
      if(assignee&&assignee!==actor.id)await client.query("INSERT INTO project_members(project_id,user_id,role) VALUES($1,$2,$3) ON CONFLICT DO NOTHING",[projectId,assignee,roles.get(assignee)==="manager"?"manager":"member"]);
      await client.query("INSERT INTO tasks(id,project_id,created_by,title,description,assignee_id,status,priority,due_date,created_at) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)",[taskId,projectId,actor.id,t.title,t.description,assignee,t.status,t.priority,t.dueDate,t.createdAt]);
      for(const sub of t.subtasks)await client.query("INSERT INTO subtasks(id,task_id,title,completed,created_at) VALUES($1,$2,$3,$4,$5)",[randomUUID(),taskId,sub.title,sub.completed,sub.createdAt]);
      if(assignee)await client.query("INSERT INTO notifications(id,recipient_id,task_id,type,title,description) VALUES($1,$2,$3,'assignment','Task assigned',$4)",[randomUUID(),assignee,taskId,`You were assigned “${t.title}”.`]);
      await client.query("INSERT INTO activity_records(id,project_id,actor_id,action,target_type,target_id) VALUES($1,$2,$3,'task created','task',$4)",[randomUUID(),projectId,actor.id,taskId]);
    }
    for(const t of data.tasks)for(const prerequisite of t.dependencies)await client.query("INSERT INTO task_dependencies(task_id,prerequisite_id) VALUES($1,$2)",[tasks.get(t.id),tasks.get(prerequisite)]);
    for(const m of data.milestones)await client.query("INSERT INTO milestones(id,project_id,title,description,start_date,due_date,status,completed_at) VALUES($1,$2,$3,$4,$5,$6,$7,$8)",[randomUUID(),projects.get(m.projectId),m.title,m.description,m.startDate,m.dueDate,m.status,m.status==="Completed"?(m.completedAt??new Date().toISOString()):null]);
    await client.query("COMMIT");
    return res.status(201).json({success:true,data:{projects:data.projects.length,tasks:data.tasks.length,milestones:data.milestones.length}});
  }catch(error){await client.query("ROLLBACK");throw error;}finally{client.release();}
});
export default router;
