import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import pg from "pg";
const pool=new pg.Pool({connectionString:process.env.DATABASE_URL});
const origin=process.env.TEST_CLIENT_ORIGIN||"http://localhost:5174";
const base=process.env.TEST_API_URL||"http://localhost:55881";
const call=(path,{method="GET",cookie,body}={})=>fetch(`${base}/api${path}`,{method,headers:{Origin:origin,...(cookie?{Cookie:cookie}:{}),...(body?{"Content-Type":"application/json"}:{})},body:body?JSON.stringify(body):undefined});
async function user(name){const response=await call("/auth/register",{method:"POST",body:{name,email:`${randomUUID()}@example.com`,password:"Safe-test-password-1234"}});assert.equal(response.status,201);return {cookie:response.headers.get("set-cookie"),id:(await response.json()).user.id};}
test("legacy import is authorized, atomic, mapped and deduplicated",async()=>{
  try{
    const admin=await user("Admin"),member=await user("Member");await pool.query("UPDATE users SET role='admin' WHERE id=$1",[admin.id]);
    const data={projects:[{id:"old-project",name:"Legacy project",description:"",status:"Planning",priority:"Medium",startDate:"2026-01-01",dueDate:"2030-01-01",createdAt:"2026-01-01"}],tasks:[{id:"first",projectId:"old-project",title:"First",description:"",assignee:"Alex",status:"To Do",priority:"Medium",dueDate:"2030-01-01",createdAt:"2026-01-01",dependencies:[],subtasks:[{id:"sub",title:"Subtask",completed:false,createdAt:"2026-01-01"}]},{id:"second",projectId:"old-project",title:"Second",description:"",assignee:"",status:"To Do",priority:"High",dueDate:"2030-01-01",createdAt:"2026-01-01",dependencies:["first"],subtasks:[]}],milestones:[{id:"m",projectId:"old-project",title:"Launch",description:"",startDate:"2026-01-01",dueDate:"2030-01-01",status:"Not Started"}],assignees:{Alex:member.id}};
    assert.equal((await call("/import",{method:"POST",cookie:member.cookie,body:data})).status,403);
    const cyclic=structuredClone(data);cyclic.tasks[0].dependencies=["second"];
    assert.equal((await call("/import",{method:"POST",cookie:admin.cookie,body:cyclic})).status,400);
    let result=await pool.query("SELECT count(*)::integer AS n FROM projects WHERE owner_id=$1",[admin.id]);assert.equal(result.rows[0].n,0);
    const missing=structuredClone(data);missing.assignees={};assert.equal((await call("/import",{method:"POST",cookie:admin.cookie,body:missing})).status,400);
    let response=await call("/import",{method:"POST",cookie:admin.cookie,body:data});assert.equal(response.status,201);
    assert.deepEqual((await response.json()).data,{projects:1,tasks:2,milestones:1});
    const changedMapping=structuredClone(data);changedMapping.assignees.Alex=null;
    assert.equal((await call("/import",{method:"POST",cookie:admin.cookie,body:changedMapping})).status,409);
    response=await call("/workspace",{cookie:member.cookie});assert.equal(response.status,200);const workspace=(await response.json()).data;
    assert.deepEqual(workspace.tasks.map((item)=>item.title),["First"]);assert.equal(workspace.tasks[0].subtasks.length,1);
    result=await pool.query("SELECT count(*)::integer AS n FROM task_dependencies d JOIN tasks t ON t.id=d.task_id JOIN projects p ON p.id=t.project_id WHERE p.owner_id=$1",[admin.id]);assert.equal(result.rows[0].n,1);
  }finally{await pool.end();}
});
