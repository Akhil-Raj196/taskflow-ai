import { useCallback, useEffect, useState } from "react";
import { Button, Col, DatePicker, Empty, Form, Input, List, Modal, Popconfirm, Progress, Row, Select, Space, Statistic, Tabs, Tag, Timeline, Typography, message } from "antd";
import { DeleteOutlined, EditOutlined, PlusOutlined } from "@ant-design/icons";
import dayjs from "dayjs";
import type { Project } from "../../types/project";
import type { Task } from "../../types/task";
import type { Milestone } from "../../types/milestone";
import { apiRequest } from "../../services/api";
import { isBlocked, projectProgress } from "../../utils/projectProgress";
import { WORKSPACE_EVENT } from "../../workspace/context";

interface Activity { id:string; action:string; targetType:string; targetId:string; actorName:string|null; createdAt:string }

type MilestoneValues = Omit<Milestone, "id" | "projectId" | "completedAt">;
interface Props { project: Project; tasks: Task[]; onClose: () => void }

export default function ProjectDetails({ project, tasks, onClose }: Props) {
  const [milestones, setMilestones] = useState<Milestone[]>([]);
  const [activity, setActivity] = useState<Activity[]>([]);
  const [activityFilter, setActivityFilter] = useState("all");
  const [editing, setEditing] = useState<Milestone | null>(null);
  const [open, setOpen] = useState(false);
  const [form] = Form.useForm<MilestoneValues>();
  const projectTasks = tasks.filter((task) => task.projectId === project.id);
  const items = milestones.filter((item) => item.projectId === project.id);
  const progress = projectProgress(project.id, tasks);
  const completedMilestones = items.filter((item) => item.status === "Completed").length;
  const loadMilestones = useCallback(async () => {
    try {
      const result = await apiRequest<{ success:true; data:Milestone[] }>(`/projects/${encodeURIComponent(project.id)}/milestones`);
      setMilestones(result.data.map((item) => ({...item,startDate:item.startDate?.slice(0,10) ?? "",dueDate:item.dueDate?.slice(0,10) ?? ""})));
    } catch (error) { message.error(error instanceof Error ? error.message : "Unable to load milestones."); }
  }, [project.id]);
  const loadActivity = useCallback(async () => {
    try { const result=await apiRequest<{success:true;data:Activity[]}>(`/projects/${encodeURIComponent(project.id)}/activity`);setActivity(result.data); }
    catch(error) { message.error(error instanceof Error ? error.message : "Unable to load activity."); }
  }, [project.id]);
  useEffect(() => {
    void Promise.resolve().then(() => { void loadMilestones(); void loadActivity(); });
    const onEvent=()=>{void loadActivity();};window.addEventListener(WORKSPACE_EVENT,onEvent);
    return()=>window.removeEventListener(WORKSPACE_EVENT,onEvent);
  }, [loadMilestones,loadActivity]);
  const edit = (item?: Milestone) => {
    setEditing(item ?? null);
    form.resetFields();
    form.setFieldsValue(item ?? { status: "Not Started" });
    setOpen(true);
  };
  const save = async (values: MilestoneValues) => {
    if (dayjs(values.dueDate).isBefore(dayjs(values.startDate), "day")) { message.error("Due date must be on or after the start date."); return; }
    try {
      const data = { ...values, description:values.description ?? "", projectId:project.id, startDate:values.startDate || null, dueDate:values.dueDate || null };
      await apiRequest(editing ? `/milestones/${encodeURIComponent(editing.id)}` : "/milestones", {method:editing ? "PUT":"POST",body:data});
      await loadMilestones(); setOpen(false); message.success(editing ? "Milestone updated" : "Milestone created");
    } catch (error) { message.error(error instanceof Error ? error.message : "Unable to save milestone."); }
  };
  const deleteMilestone = async (id:string) => {
    try { await apiRequest(`/projects/${encodeURIComponent(project.id)}/milestones/${encodeURIComponent(id)}`,{method:"DELETE"}); await loadMilestones(); message.success("Milestone deleted"); }
    catch(error) { message.error(error instanceof Error ? error.message : "Unable to delete milestone."); }
  };
  const timelineItems = [
    ...projectTasks.map((task) => ({ id: `task-${task.id}`, date: task.dueDate, title: task.title, type: "Task", status: isBlocked(task, tasks) ? "Blocked" : task.status, start: task.startDate ?? undefined })),
    ...items.map((item) => ({ id: `milestone-${item.id}`, date: item.dueDate, title: item.title, type: "Milestone", status: item.status, start: item.startDate })),
  ].sort((a, b) => (a.start ?? a.date).localeCompare(b.start ?? b.date));
  const overview = <Space direction="vertical" size="large" style={{ width: "100%" }}>
    <div><Typography.Text>Task completion</Typography.Text><Progress percent={progress.percent} /></div>
    <Row gutter={[16, 16]}>{[["Completed", progress.completed], ["Pending", progress.pending], ["In progress / review", progress.inProgress], ["Blocked", progress.blocked]].map(([label, value]) => <Col xs={12} md={6} key={label}><Statistic title={label} value={value} /></Col>)}</Row>
    <Typography.Text>Milestones completed: {completedMilestones} / {items.length}</Typography.Text>
    <Typography.Title level={5}>Tasks and dependencies</Typography.Title>
    <List dataSource={projectTasks} locale={{ emptyText: "No tasks in this project" }} renderItem={(task) => {
      const prerequisites = (task.dependencies ?? []).map((id) => tasks.find((entry) => entry.id === id)?.title ?? "Deleted task");
      const dependents = tasks.filter((entry) => (entry.dependencies ?? []).includes(task.id)).map((entry) => entry.title);
      return <List.Item><List.Item.Meta title={<Space wrap>{task.title}<Tag color={isBlocked(task, tasks) ? "error" : task.status === "Completed" ? "success" : "default"}>{isBlocked(task, tasks) ? "Blocked" : task.status}</Tag></Space>} description={<><div>Prerequisites: {prerequisites.join(", ") || "None"}</div><div>Dependent tasks: {dependents.join(", ") || "None"}</div></>} /></List.Item>;
    }} />
  </Space>;
  const milestonesPanel = <>{project.canManage && <Button icon={<PlusOutlined />} onClick={() => edit()}>Add milestone</Button>}<List dataSource={items} locale={{ emptyText: "No milestones yet" }} renderItem={(item) => <List.Item actions={project.canManage ? [
    <Button key="edit" aria-label={`Edit ${item.title}`} type="text" icon={<EditOutlined />} onClick={() => edit(item)} />,
    <Popconfirm key="delete" title="Delete this milestone?" onConfirm={() => deleteMilestone(item.id)}><Button aria-label={`Delete ${item.title}`} danger type="text" icon={<DeleteOutlined />} /></Popconfirm>,
  ] : []}><List.Item.Meta title={<Space wrap>{item.title}<Tag color={item.status === "Completed" ? "success" : "processing"}>{item.status}</Tag></Space>} description={<>{item.description && <div>{item.description}</div>}<div>{item.startDate} – {item.dueDate}{item.completedAt ? ` · Completed ${dayjs(item.completedAt).format("DD MMM YYYY")}` : ""}</div></>} /></List.Item>} /></>;
  const activityPanel=<><Select aria-label="Filter activity" value={activityFilter} onChange={setActivityFilter} style={{minWidth:180,marginBottom:12}} options={[{value:"all",label:"All activity"},...Array.from(new Set(activity.map((item)=>item.action))).map((value)=>({value,label:value}))]}/><List dataSource={activity.filter((item)=>activityFilter==="all"||item.action===activityFilter)} locale={{emptyText:"No activity yet"}} renderItem={(item)=>{const target=item.targetType==="project"?project.name:item.targetType==="task"?tasks.find((entry)=>entry.id===item.targetId)?.title:items.find((entry)=>entry.id===item.targetId)?.title;return <List.Item><List.Item.Meta title={<><Typography.Text strong>{item.actorName??"Former member"}</Typography.Text> {item.action}{target?` · ${target}`:""}</>} description={dayjs(item.createdAt).format("DD MMM YYYY, HH:mm")}/></List.Item>;}}/></>;
  const timeline = timelineItems.length ? <Timeline items={timelineItems.map((item) => {
    const overdue = item.status !== "Completed" && dayjs(item.date).isBefore(dayjs(), "day");
    return { color: item.status === "Completed" ? "green" : overdue || item.status === "Blocked" ? "red" : "blue", children: <><Typography.Text strong>{item.title}</Typography.Text> <Tag>{item.type}</Tag> <Tag color={item.status === "Completed" ? "success" : overdue ? "error" : item.status === "Blocked" ? "error" : "default"}>{overdue ? "Overdue" : item.status}</Tag><div>{item.start ? `Start: ${item.start} · ` : ""}Due: {item.date || "Not set"}</div></> };
  })} /> : <Empty description="No tasks or milestones to show" />;
  return <>
    <Modal title={project.name} open onCancel={onClose} footer={null} width={860} destroyOnHidden>
      <Typography.Paragraph type="secondary">{project.description}</Typography.Paragraph>
      <Tabs items={[{ key: "overview", label: "Overview", children: overview }, { key: "milestones", label: "Milestones", children: milestonesPanel }, { key: "timeline", label: "Timeline", children: timeline }, { key: "activity", label: "Activity", children: activityPanel }]} />
    </Modal>
    <Modal title={editing ? "Edit milestone" : "Create milestone"} open={open} onCancel={() => setOpen(false)} onOk={() => form.submit()} destroyOnHidden>
      <Form form={form} layout="vertical" onFinish={save} initialValues={{ status: "Not Started" }}>
        <Form.Item name="title" label="Title" rules={[{ required: true, whitespace: true }]}><Input maxLength={100} /></Form.Item>
        <Form.Item name="description" label="Description"><Input.TextArea maxLength={500} rows={3} /></Form.Item>
        <Form.Item name="status" label="Status" rules={[{ required: true }]}><Select options={["Not Started", "In Progress", "Completed"].map((value) => ({ value, label: value }))} /></Form.Item>
        <Row gutter={16}>{(["startDate", "dueDate"] as const).map((name) => <Col xs={24} sm={12} key={name}><Form.Item name={name} label={name === "startDate" ? "Start date" : "Due date"} rules={[{ required: true }]} getValueProps={(value: string) => ({ value: value ? dayjs(value) : null })} getValueFromEvent={(date) => date?.format("YYYY-MM-DD")}><DatePicker style={{ width: "100%" }} /></Form.Item></Col>)}</Row>
      </Form>
    </Modal>
  </>;
}
