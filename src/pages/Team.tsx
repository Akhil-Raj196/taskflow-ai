import { useMemo, useState } from "react";
import { Avatar, Button, Card, Form, Input, Modal, Row, Col, Select, Space, Statistic, Table, Tag, Typography, message } from "antd";
import type { ColumnsType } from "antd/es/table";
import { EditOutlined, SearchOutlined } from "@ant-design/icons";
import { apiRequest } from "../services/api";
import { useWorkspace } from "../workspace/context";
import type { TeamMember } from "../types/team";
import "./Team.css";

type Role = "admin" | "manager" | "member";
type Values = { role: Role; projectIds: string[] };
const toRole = (role: TeamMember["role"]): Role => role === "Admin" ? "admin" : role === "Project Manager" ? "manager" : "member";

export default function Team() {
  const { user, members, projects, tasks, refresh } = useWorkspace();
  const [search, setSearch] = useState("");
  const [editing, setEditing] = useState<TeamMember | null>(null);
  const [saving, setSaving] = useState(false);
  const [form] = Form.useForm<Values>();
  const filtered = useMemo(() => members.filter((member) => `${member.name} ${member.email}`.toLowerCase().includes(search.toLowerCase())), [members, search]);
  const openEdit = (member: TeamMember) => { setEditing(member); form.setFieldsValue({role:toRole(member.role),projectIds:member.projectIds}); };
  const save = async (values: Values) => {
    if (!editing) return;
    setSaving(true);
    try {
      const priorRole=toRole(editing.role);
      if(values.role!==priorRole) await apiRequest(`/users/${encodeURIComponent(editing.id)}/role`,{method:"PATCH",body:{role:values.role}});
      const owned = new Set(projects.filter((project)=>project.ownerId===editing.id).map((project)=>project.id));
      const oldIds=editing.projectIds.filter((id)=>!owned.has(id));
      const newIds=(values.projectIds ?? []).filter((id)=>!owned.has(id));
      for(const id of oldIds) if(!newIds.includes(id)) await apiRequest(`/projects/${encodeURIComponent(id)}/members/${encodeURIComponent(editing.id)}`,{method:"DELETE"});
      for(const id of newIds) if(!oldIds.includes(id)||values.role!==priorRole) await apiRequest(`/projects/${encodeURIComponent(id)}/members/${encodeURIComponent(editing.id)}`,{method:"PUT",body:{role:values.role==="manager"?"manager":"member"}});
      await refresh();setEditing(null);message.success("Team member updated.");
    } catch(error) {
      await refresh();message.error(error instanceof Error ? `${error.message} Some changes may already have been saved.` : "Unable to update member; some changes may already have been saved.");
    } finally {setSaving(false);}
  };
  const columns:ColumnsType<TeamMember>=[
    {title:"TEAM MEMBER",key:"member",render:(_,member)=><Space><Avatar style={{backgroundColor:"var(--tf-primary-muted)",color:"var(--tf-primary-text)"}}>{member.name.charAt(0).toUpperCase()}</Avatar><div className="team-member-info"><Typography.Text strong>{member.name}</Typography.Text><Typography.Text type="secondary">{member.email}</Typography.Text></div></Space>},
    {title:"ROLE",dataIndex:"role",key:"role",render:(role:string)=><Tag color="purple">{role}</Tag>},
    {title:"PROJECTS",key:"projects",render:(_,member)=><Space size={[4,4]} wrap>{member.projectIds.map((id)=><Tag key={id}>{projects.find((p)=>p.id===id)?.name ?? "Project"}</Tag>)}{!member.projectIds.length&&<Typography.Text type="secondary">None</Typography.Text>}</Space>},
    {title:"TASKS",key:"tasks",render:(_,member)=>tasks.filter((task)=>task.assigneeId===member.id).length},
    ...(user.role==="admin"?[{title:"ACTIONS",key:"actions",render:(_:unknown,member:TeamMember)=><Button type="text" aria-label={`Edit ${member.name}`} icon={<EditOutlined />} onClick={()=>openEdit(member)} />}]:[]),
  ];
  return <div className="team-page">
    <div className="team-heading"><div><Typography.Title level={2}>Team</Typography.Title><Typography.Text type="secondary">Manage registered members and project access.</Typography.Text></div></div>
    <Row gutter={[16,16]}><Col xs={12} xl={6}><Card><Statistic title="Members" value={members.length}/></Card></Col><Col xs={12} xl={6}><Card><Statistic title="Project assigned" value={members.filter((m)=>m.projectIds.length>0).length}/></Card></Col><Col xs={12} xl={6}><Card><Statistic title="Managers" value={members.filter((m)=>m.role==="Project Manager").length}/></Card></Col><Col xs={12} xl={6}><Card><Statistic title="Administrators" value={members.filter((m)=>m.role==="Admin").length}/></Card></Col></Row>
    <Card className="team-table-card"><div className="team-filters"><Input allowClear prefix={<SearchOutlined/>} placeholder="Search name or email..." value={search} onChange={(event)=>setSearch(event.target.value)}/></div>
      <Table rowKey="id" columns={columns} dataSource={filtered} scroll={{x:800}} pagination={{pageSize:10}} locale={{emptyText:"No team members found."}}/>
      {user.role==="admin" && <Typography.Text type="secondary">Members create their own accounts. Once registered, assign their role and projects here.</Typography.Text>}
    </Card>
    <Modal title="Edit team member" open={!!editing} onCancel={()=>setEditing(null)} onOk={()=>form.submit()} confirmLoading={saving} destroyOnHidden>
      <Form form={form} layout="vertical" onFinish={save}>
        <Typography.Paragraph>{editing?.name} · {editing?.email}</Typography.Paragraph>
        <Form.Item name="role" label="Role" rules={[{required:true}]}><Select disabled={editing?.id===user.id} options={[{value:"admin",label:"Admin"},{value:"manager",label:"Manager"},{value:"member",label:"Member"}]}/></Form.Item>
        <Form.Item name="projectIds" label="Assigned projects"><Select mode="multiple" options={projects.map((project)=>({value:project.id,label:project.name,disabled:project.ownerId===editing?.id}))}/></Form.Item>
      </Form>
    </Modal>
  </div>;
}
