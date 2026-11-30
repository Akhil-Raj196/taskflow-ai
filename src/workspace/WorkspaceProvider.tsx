import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { ReactNode } from "react";
import type { AuthUser } from "../services/authService";
import { apiRequest } from "../services/api";
import type { Project, ProjectPriority, ProjectStatus } from "../types/project";
import type { Task, TaskPriority, TaskStatus, Subtask } from "../types/task";
import type { TeamMember, TeamRole } from "../types/team";
import { WorkspaceContext, WORKSPACE_EVENT } from "./context";

interface ProjectRecord { id:string; name:string; description:string; status:ProjectStatus; priority:ProjectPriority; ownerId:string; ownerName:string; canManage:boolean; startDate:string|null; dueDate:string|null; createdAt:string }
interface TaskRecord { id:string; projectId:string; title:string; description:string; assigneeId:string|null; assigneeName:string|null; status:TaskStatus; priority:TaskPriority; startDate:string|null; dueDate:string|null; createdAt:string; blocked:boolean; dependencies:string[]; subtasks:Subtask[] }
interface MemberRecord { id:string; name:string; email:string; role:"admin"|"manager"|"member"; createdAt:string; projectIds:string[] }
interface WorkspaceResponse { success:true; data:{ projects:ProjectRecord[]; tasks:TaskRecord[]; members:MemberRecord[] } }
const roles:Record<MemberRecord["role"],TeamRole>={admin:"Admin",manager:"Project Manager",member:"Member"};

export function WorkspaceProvider({user,children}:{user:AuthUser;children:ReactNode}) {
  const [projects,setProjects]=useState<Project[]>([]);const [tasks,setTasks]=useState<Task[]>([]);const [members,setMembers]=useState<TeamMember[]>([]);
  const [loading,setLoading]=useState(true);const [error,setError]=useState<string|null>(null);
  const generation=useRef(0);const mounted=useRef(false);
  const refresh=useCallback(async()=>{
    const revision=++generation.current;
    try{
      const response=await apiRequest<WorkspaceResponse>("/workspace");
      if(!mounted.current||revision!==generation.current)return;
      const taskData:Task[]=response.data.tasks.map((t)=>({id:t.id,projectId:t.projectId,title:t.title,description:t.description,assignee:t.assigneeName??"Unassigned",assigneeId:t.assigneeId,status:t.status,priority:t.priority,startDate:t.startDate,dueDate:t.dueDate??"",createdAt:t.createdAt,blocked:t.blocked,dependencies:t.dependencies,subtasks:t.subtasks}));
      const projectData:Project[]=response.data.projects.map((p)=>({id:p.id,name:p.name,description:p.description,owner:p.ownerName,ownerId:p.ownerId,canManage:p.canManage,status:p.status,priority:p.priority,startDate:p.startDate??"",dueDate:p.dueDate??"",createdAt:p.createdAt,progress:Math.round((taskData.filter((t)=>t.projectId===p.id&&t.status==="Completed").length/(taskData.filter((t)=>t.projectId===p.id).length||1))*100)}));
      const memberData:TeamMember[]=response.data.members.map((m)=>({id:m.id,name:m.name,email:m.email,role:roles[m.role],projectIds:m.projectIds,createdAt:m.createdAt}));
      setProjects(projectData);setTasks(taskData);setMembers(memberData);setError(null);
    }catch(err){if(mounted.current&&revision===generation.current)setError(err instanceof Error?err.message:"Unable to load workspace.");}
    finally{if(mounted.current&&revision===generation.current)setLoading(false);}
  },[]);
  useEffect(()=>{mounted.current=true;void Promise.resolve().then(refresh);return()=>{mounted.current=false;};},[refresh]);
  useEffect(()=>{
    let timer:number|undefined;
    const update=()=>{window.clearTimeout(timer);timer=window.setTimeout(()=>{void refresh();},250);};
    const stream=new EventSource(`${import.meta.env.VITE_API_URL??""}/api/events`,{withCredentials:true});
    for(const name of ["task.created","task.updated","task.deleted","comment.changed"])stream.addEventListener(name,(event)=>{
      update();
      try { const detail=JSON.parse((event as MessageEvent<string>).data) as {taskId?:string};window.dispatchEvent(new CustomEvent(WORKSPACE_EVENT,{detail:{type:name,taskId:detail.taskId}})); }
      catch { console.error("Received an invalid workspace event."); }
    });
    window.addEventListener("focus",update);
    return()=>{window.clearTimeout(timer);window.removeEventListener("focus",update);stream.close();};
  },[refresh]);
  const value=useMemo(()=>({user,projects,tasks,members,loading,error,refresh}),[user,projects,tasks,members,loading,error,refresh]);
  return <WorkspaceContext.Provider value={value}>{children}</WorkspaceContext.Provider>;
}
