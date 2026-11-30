import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { createRequire } from "node:module";
import { resolve } from "node:path";

const require=createRequire(resolve("server/package.json"));
const pg=require("pg");
const pool=new pg.Pool({connectionString:process.env.DATABASE_URL});
const backend=process.env.TEST_API_URL||"http://localhost:55881";
const frontend=process.env.TEST_FRONTEND_URL||"http://localhost:5174";
const origin=frontend;
const chrome=process.env.TEST_CHROME_URL||"http://127.0.0.1:19229";
const password="Browser-test-password-123";
const delay=(ms)=>new Promise((resolve)=>setTimeout(resolve,ms));
async function request(path,{method="GET",body,cookie}={}){
  const response=await fetch(`${backend}/api${path}`,{method,headers:{Origin:origin,...(cookie?{Cookie:cookie}:{}),...(body?{"Content-Type":"application/json"}:{})},body:body?JSON.stringify(body):undefined});
  const data=await response.json();assert.ok(response.ok,`${path} failed (${response.status}): ${data.message}`);return {data,cookie:response.headers.get("set-cookie")};
}
async function createUser(name){const email=`${randomUUID()}@example.com`;const r=await request("/auth/register",{method:"POST",body:{name,email,password}});return {id:r.data.user.id,email,cookie:r.cookie};}
async function connect(){
  const target=await(await fetch(`${chrome}/json/new?${encodeURIComponent(`${frontend}/login`)}`,{method:"PUT"})).json();
  const ws=new WebSocket(target.webSocketDebuggerUrl);await new Promise((resolve,reject)=>{ws.onopen=resolve;ws.onerror=reject;});let id=0;const pending=new Map();
  ws.onmessage=(event)=>{const data=JSON.parse(event.data);if(!data.id)return;const call=pending.get(data.id);if(!call)return;pending.delete(data.id);data.error?call.reject(new Error(data.error.message)):call.resolve(data.result);};
  const command=(method,params={})=>new Promise((resolve,reject)=>{const next=++id;pending.set(next,{resolve,reject});ws.send(JSON.stringify({id:next,method,params}));});
  const evaluate=async(expression)=>{const result=await command("Runtime.evaluate",{expression,returnByValue:true,awaitPromise:true});if(result.exceptionDetails)throw new Error("Browser evaluation failed");return result.result.value;};return {ws,command,evaluate};
}
async function waitFor(evaluate,expression){for(let i=0;i<150;i++){if(await evaluate(expression))return;await delay(100);}throw new Error(`Timed out waiting for ${expression}`);}

test("workspace screens use authorized database records",async()=>{
  const browser=await connect();
  try{
    const admin=await createUser("Workspace Admin"), member=await createUser("Workspace Member");
    await pool.query("UPDATE users SET role='admin' WHERE id=$1",[admin.id]);
    const project=(await request("/projects",{method:"POST",cookie:admin.cookie,body:{name:"Database Project",description:"from database",status:"Planning",priority:"Medium",startDate:"2026-01-01",dueDate:"2030-12-01"}})).data.data.id;
    await request(`/projects/${project}/members/${member.id}`,{method:"PUT",cookie:admin.cookie,body:{role:"member"}});
    const task=(title,assigneeId)=>({projectId:project,title,description:"",assigneeId,status:"To Do",priority:"Medium",startDate:null,dueDate:"2030-12-01"});
    const memberTask=(await request("/tasks",{method:"POST",cookie:admin.cookie,body:task("Member task",member.id)})).data.data.id;
    await request("/tasks",{method:"POST",cookie:admin.cookie,body:task("Private admin task",admin.id)});
    await browser.command("Network.clearBrowserCookies");
    await browser.command("Page.navigate",{url:`${frontend}/login`});
    await waitFor(browser.evaluate,"!!document.querySelector('input#email')");
    await browser.evaluate("localStorage.setItem('taskflow-projects',JSON.stringify([{id:'old',name:'Legacy secret',owner:'Old'}]))");
    const set=async(id,value)=>browser.evaluate(`(() => { const e=document.getElementById(${JSON.stringify(id)}); Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(e,${JSON.stringify(value)}); e.dispatchEvent(new Event('input',{bubbles:true})); e.dispatchEvent(new Event('change',{bubbles:true})); })()`);
    await set("email",member.email);await set("password",password);await browser.evaluate("document.querySelector('form button[type=submit]').click()");
    await waitFor(browser.evaluate,"!!document.querySelector('.dashboard') && document.querySelector('.dashboard').textContent.includes('Database Project')");
    assert.equal(await browser.evaluate("document.body.textContent.includes('Legacy secret')"),false);
    await browser.evaluate("[...document.querySelectorAll('.ant-menu-item')].find(e=>e.textContent.includes('My Tasks')).click()");
    await waitFor(browser.evaluate,"!!document.querySelector('.tasks-page') && document.querySelector('.tasks-page').textContent.includes('Member task')");
    assert.equal(await browser.evaluate("document.querySelector('.tasks-page').textContent.includes('Private admin task')"),false);
    assert.equal(await browser.evaluate("document.querySelector('.tasks-page').textContent.includes('Create Task')"),false);
    await browser.evaluate("document.querySelector('[aria-label^=\"Notifications,\"]').click()");
    await waitFor(browser.evaluate,"document.querySelector('.notification-list')?.textContent.includes('Task assigned')");
    await browser.evaluate("document.querySelector('.notification-content').click()");
    await waitFor(browser.evaluate,"[...document.querySelectorAll('.ant-modal')].some(m=>m.textContent.includes('Member task'))");
    await browser.evaluate("[...document.querySelectorAll('.ant-modal button')].find(b=>b.textContent.includes('View tasks')).click()");
    await request(`/tasks/${memberTask}`,{method:"PUT",cookie:admin.cookie,body:task("Member task updated",member.id)});
    await waitFor(browser.evaluate,"document.querySelector('.tasks-page').textContent.includes('Member task updated')");
    await browser.evaluate("document.querySelector('[aria-label=\"Discuss Member task updated\"]').click()");
    await waitFor(browser.evaluate,"!!document.querySelector('.ant-modal textarea')");
    await browser.evaluate("(() => {const e=document.querySelector('.ant-modal textarea');Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype,'value').set.call(e,'Browser discussion');e.dispatchEvent(new Event('input',{bubbles:true}));})()");
    await browser.evaluate("[...document.querySelectorAll('.ant-modal button')].find(b=>b.textContent.includes('Post comment')).click()");
    await waitFor(browser.evaluate,"[...document.querySelectorAll('.ant-modal')].some(m=>!!m.offsetParent && m.textContent.includes('Browser discussion'))");
    await browser.evaluate("[...document.querySelectorAll('.ant-modal')].find(m=>!!m.offsetParent).querySelector('.ant-modal-close').click()");
    await browser.evaluate("document.querySelector('.header-account').click()");
    await waitFor(browser.evaluate,"[...document.querySelectorAll('button')].some(b=>b.textContent.includes('Sign out'))");
    await browser.evaluate("[...document.querySelectorAll('button')].find(b=>b.textContent.includes('Sign out')).click()");
    await waitFor(browser.evaluate,"!!document.querySelector('input#email') && location.pathname==='/login'");
    await set("email",admin.email);await set("password",password);await browser.evaluate("document.querySelector('form button[type=submit]').click()");
    await waitFor(browser.evaluate,"!!document.querySelector('.dashboard') && document.querySelector('.dashboard').textContent.includes('Database Project')");
    await browser.evaluate("[...document.querySelectorAll('.ant-menu-item')].find(e=>e.textContent.includes('My Tasks')).click()");
    await waitFor(browser.evaluate,"!!document.querySelector('[aria-label=\"Edit Private admin task\"]')");
    await browser.evaluate("document.querySelector('[aria-label=\"Edit Private admin task\"]').click()");
    await waitFor(browser.evaluate,"!!document.querySelector('.ant-modal input#title')");
    await set("title","Edited admin task");
    await browser.evaluate("[...document.querySelectorAll('.ant-modal button')].find(b=>b.textContent.includes('Save Changes')).click()");
    await waitFor(browser.evaluate,"document.querySelector('.tasks-page').textContent.includes('Edited admin task')");
  } finally {browser.ws.close();await pool.end();}
});
