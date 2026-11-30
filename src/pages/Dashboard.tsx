import { Avatar, Card, Col, Empty, List, Progress, Row, Space, Tag, Typography } from "antd";
import { ProjectOutlined, CheckCircleOutlined, ClockCircleOutlined, TeamOutlined } from "@ant-design/icons";
import dayjs from "dayjs";
import { useWorkspace } from "../workspace/context";
import { projectProgress } from "../utils/projectProgress";
import "./Dashboard.css";

const priorityColors: Record<string,string> = { High:"red", Medium:"orange", Low:"blue" };
const statusColors: Record<string,string> = { "To Do":"default", "In Progress":"processing", "In Review":"warning", Completed:"success" };

export default function Dashboard() {
  const {projects,tasks,members}=useWorkspace();
  const today=new Date().toLocaleDateString("en-US",{weekday:"long",month:"long",day:"numeric",year:"numeric"});
  const stats=[
    {title:"Total Projects",value:projects.length,icon:<ProjectOutlined/>,color:"var(--tf-primary)"},
    {title:"Active Tasks",value:tasks.filter((task)=>task.status!=="Completed").length,icon:<ClockCircleOutlined/>,color:"var(--tf-warning)"},
    {title:"Completed",value:tasks.filter((task)=>task.status==="Completed").length,icon:<CheckCircleOutlined/>,color:"var(--tf-success)"},
    {title:"Team Members",value:members.length,icon:<TeamOutlined/>,color:"var(--tf-info)"},
  ];
  const recentProjects=[...projects].sort((a,b)=>b.createdAt.localeCompare(a.createdAt)).slice(0,5);
  const deadlines=tasks.filter((task)=>task.status!=="Completed"&&dayjs(task.dueDate).isValid()).sort((a,b)=>a.dueDate.localeCompare(b.dueDate)).slice(0,5);
  const recentTasks=[...tasks].sort((a,b)=>b.createdAt.localeCompare(a.createdAt)).slice(0,5);
  return <div className="dashboard">
    <div className="dashboard-welcome"><div><Typography.Title level={2}>Welcome back!</Typography.Title><Typography.Text type="secondary">Here's what's happening with your workspace today.</Typography.Text></div><Typography.Text type="secondary">{today}</Typography.Text></div>
    <Row gutter={[16,16]}>{stats.map((item)=><Col xs={24} sm={12} xl={6} key={item.title}><Card className="stat-card"><Space align="center"><div className="stat-icon" style={{color:item.color}}>{item.icon}</div><div><Typography.Text type="secondary">{item.title}</Typography.Text><Typography.Title level={2}>{item.value}</Typography.Title></div></Space></Card></Col>)}</Row>
    <Row gutter={[16,16]} className="dashboard-section">
      <Col xs={24} xl={14}><Card title="Project Progress" className="dashboard-card">{recentProjects.length?<Space direction="vertical" style={{width:"100%"}} size={22}>{recentProjects.map((project)=>{const progress=projectProgress(project.id,tasks).percent;return <div key={project.id}><div className="project-info"><div><Typography.Text strong>{project.name}</Typography.Text><br/><Typography.Text type="secondary">{project.owner}</Typography.Text></div><Typography.Text strong>{progress}%</Typography.Text></div><Progress percent={progress} showInfo={false} strokeColor="var(--tf-primary)"/></div>;})}</Space>:<Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="No projects yet"/>}</Card></Col>
      <Col xs={24} xl={10}><Card title="Upcoming Deadlines" className="dashboard-card"><List dataSource={deadlines} locale={{emptyText:"No upcoming tasks"}} renderItem={(task)=><List.Item><List.Item.Meta avatar={<Avatar icon={<ClockCircleOutlined/>}/>} title={task.title} description={dayjs(task.dueDate).format("DD MMM YYYY")}/></List.Item>}/></Card></Col>
    </Row>
    <Row gutter={[16,16]}>
      <Col xs={24} xl={14}><Card title="Recent Projects" className="dashboard-card"><List dataSource={recentProjects} locale={{emptyText:"No projects yet"}} renderItem={(project)=><List.Item><List.Item.Meta avatar={<Avatar style={{backgroundColor:"var(--tf-primary)"}}>{project.name[0]}</Avatar>} title={project.name} description={project.owner}/><Typography.Text strong>{projectProgress(project.id,tasks).percent}%</Typography.Text></List.Item>}/></Card></Col>
      <Col xs={24} xl={10}><Card title="Recent Tasks" className="dashboard-card"><List dataSource={recentTasks} locale={{emptyText:"No tasks yet"}} renderItem={(task)=><List.Item><div className="task-item"><Typography.Text strong>{task.title}</Typography.Text><Space wrap><Tag color={priorityColors[task.priority]}>{task.priority}</Tag><Tag color={statusColors[task.status]}>{task.status}</Tag></Space></div></List.Item>}/></Card></Col>
    </Row>
  </div>;
}
