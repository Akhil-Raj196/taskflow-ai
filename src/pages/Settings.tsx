import { useMemo, useState } from "react";
import { Alert, Button, Card, Popconfirm, Select, Space, Typography, message } from "antd";
import { DownloadOutlined, ImportOutlined } from "@ant-design/icons";
import { useWorkspace } from "../workspace/context";
import { apiRequest } from "../services/api";

const workspaceKeys = ["taskflow-projects", "taskflow-tasks", "taskflow-team", "taskflow-milestones", "taskflow-notifications-v1", "taskflow-ai-conversations"];
interface LegacyTask { assignee?: unknown }
interface LegacyData { projects:unknown[]; tasks:unknown[]; milestones:unknown[] }

function legacyData(): LegacyData {
  const read = (key:string):unknown[] => {
    const value=localStorage.getItem(key);if(value===null)return [];
    const parsed:unknown=JSON.parse(value);if(!Array.isArray(parsed))throw new Error(`Invalid local data: ${key}`);return parsed;
  };
  return {projects:read("taskflow-projects"),tasks:read("taskflow-tasks"),milestones:read("taskflow-milestones")};
}

export default function Settings() {
  const { user, members, refresh } = useWorkspace();
  const [mapping,setMapping]=useState<Record<string,string>>({});
  const [busy,setBusy]=useState(false);
  const legacy=useMemo(()=>{try{return {data:legacyData(),error:null};}catch(error){return {data:null,error:error instanceof Error?error.message:"Unable to read local data."};}},[]);
  const assignees=useMemo(()=>Array.from(new Set((legacy.data?.tasks ?? []).flatMap((item)=>{const name=(item as LegacyTask)?.assignee;return typeof name==="string"&&name.trim()?[name.trim()]:[]}))).sort(),[legacy]);
  const exportWorkspace = () => {
    try {
      const entries = Object.fromEntries([...workspaceKeys,`taskflow-ai-conversations:${user.id}`].flatMap((key) => {
        const value = localStorage.getItem(key);return value === null ? [] : [[key, JSON.parse(value) as unknown]];
      }));
      const file = new Blob([JSON.stringify({ format: "taskflow-local-backup", version: 1, exportedAt: new Date().toISOString(), entries }, null, 2)], { type: "application/json" });
      const url = URL.createObjectURL(file);const link = document.createElement("a");link.href = url;link.download = "taskflow-local-backup.json";link.click();window.setTimeout(() => URL.revokeObjectURL(url), 1000);message.success("Backup downloaded.");
    } catch { message.error("Unable to export local data. Check your browser storage."); }
  };
  const importWorkspace=async()=>{
    if(!legacy.data)return;
    if(assignees.some((name)=>!mapping[name])){message.warning("Choose an account or Unassigned for every assignee.");return;}
    setBusy(true);
    try{
      const assigneeMap=Object.fromEntries(assignees.map((name)=>[name,mapping[name]==="unassigned"?null:mapping[name]]));
      const result=await apiRequest<{success:true;data:{projects:number;tasks:number;milestones:number}}>("/import",{method:"POST",body:{...legacy.data,assignees:assigneeMap}});
      await refresh();message.success(`Imported ${result.data.projects} projects and ${result.data.tasks} tasks. The original browser data is unchanged.`);
    }catch(error){message.error(error instanceof Error?error.message:"Unable to import local data.");}finally{setBusy(false);}
  };
  return <div className="page-heading">
    <Typography.Title level={2}>Settings</Typography.Title>
    {user.role === "admin" ? <Space orientation="vertical" style={{width:"100%"}} size="large">
      <Card title="Legacy browser workspace backup">
        <Typography.Paragraph>Download the existing browser workspace as a JSON backup before importing it.</Typography.Paragraph>
        <Button icon={<DownloadOutlined />} onClick={exportWorkspace}>Download backup</Button>
      </Card>
      <Card title="Import legacy workspace">
        <Typography.Paragraph>Import local projects, tasks, subtasks, dependencies and milestones into PostgreSQL. Imported projects will be owned by your account. Existing browser data stays unchanged. Legacy team profiles, notifications and chat history are preserved in the backup but are not imported.</Typography.Paragraph>
        {legacy.error?<Alert type="error" showIcon title={legacy.error}/>:<>
          <Typography.Paragraph>Found {legacy.data?.projects.length ?? 0} projects, {legacy.data?.tasks.length ?? 0} tasks and {legacy.data?.milestones.length ?? 0} milestones in this browser.</Typography.Paragraph>
          {assignees.length>0&&<Typography.Paragraph>Choose an existing account for each assignee, or explicitly leave their tasks unassigned.</Typography.Paragraph>}
          <Space orientation="vertical" style={{width:"100%"}}>{assignees.map((name)=><div key={name}><Typography.Text>{name}</Typography.Text><br/><Select aria-label={`Map ${name}`} value={mapping[name]} placeholder="Select account or Unassigned" style={{width:"100%",maxWidth:360}} onChange={(value:string)=>setMapping((old)=>({...old,[name]:value}))} options={[{value:"unassigned",label:"Unassigned"},...members.map((member)=>({value:member.id,label:`${member.name} (${member.email})`}))]}/></div>)}</Space>
          <Popconfirm title="Import this browser workspace?" description="The original local data will remain. Imported projects will belong to your account." onConfirm={importWorkspace} okText="Import" cancelText="Cancel"><Button style={{marginTop:16}} icon={<ImportOutlined/>} loading={busy} disabled={!legacy.data?.projects.length}>Import to PostgreSQL</Button></Popconfirm>
        </>}
      </Card>
    </Space>:<Typography.Text type="secondary">Only administrators can manage legacy workspace data.</Typography.Text>}
  </div>;
}
