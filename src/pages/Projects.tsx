
import { useMemo, useState } from "react";
import {
  Button,
  Card,
  Col,
  DatePicker,
  Form,
  Input,
  Modal,
  Popconfirm,
  Row,
  Select,
  Space,
  Statistic,
  Table,
  Tag,
  Typography,
  message,
} from "antd";
import type { ColumnsType } from "antd/es/table";
import dayjs from "dayjs";
import {
  PlusOutlined,
  SearchOutlined,
  EditOutlined,
  DeleteOutlined,
  FolderOutlined,
  EyeOutlined,
} from "@ant-design/icons";

import type {
  Project,
  ProjectFormValues,
} from "../types/project";
import { useWorkspace } from "../workspace/context";
import { apiRequest } from "../services/api";
import { projectProgress } from "../utils/projectProgress";
import ProjectDetails from "../component/projects/ProjectDetails";
import "./Projects.css";

const { TextArea } = Input;

const statusColors: Record<string, string> = {
  Planning: "blue",
  "In Progress": "processing",
  "On Hold": "warning",
  Completed: "success",
};

const priorityColors: Record<string, string> = {
  Low: "blue",
  Medium: "orange",
  High: "red",
};

export default function Projects() {
  const { projects, tasks, user, refresh } = useWorkspace();
  const [details, setDetails] = useState<Project | null>(null);
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("All");
  const [priorityFilter, setPriorityFilter] = useState("All");
  const [modalOpen, setModalOpen] = useState(false);
  const [editingProject, setEditingProject] = useState<Project | null>(null);
  const [form] = Form.useForm<ProjectFormValues>();

  const filteredProjects = useMemo(() => {
    return projects.filter((project) => {
      const matchesSearch =
        project.name.toLowerCase().includes(search.toLowerCase()) ||
        project.owner.toLowerCase().includes(search.toLowerCase());

      const matchesStatus =
        statusFilter === "All" || project.status === statusFilter;

      const matchesPriority =
        priorityFilter === "All" || project.priority === priorityFilter;

      return matchesSearch && matchesStatus && matchesPriority;
    });
  }, [projects, search, statusFilter, priorityFilter]);

  const openCreateModal = () => {
    setEditingProject(null);
    form.resetFields();
    form.setFieldsValue({ owner: user.name, progress: 0, status: "Planning", priority: "Medium" });
    setModalOpen(true);
  };

  const openEditModal = (project: Project) => {
    setEditingProject(project);
    form.setFieldsValue({
      ...project,
      startDate: project.startDate,
      dueDate: project.dueDate,
    });
    setModalOpen(true);
  };

  const handleSave = async (values: ProjectFormValues) => {
    const projectData = { name: values.name, description: values.description ?? "", status: values.status, priority: values.priority, startDate: values.startDate || null, dueDate: values.dueDate || null };
    try {
      await apiRequest(editingProject ? `/projects/${encodeURIComponent(editingProject.id)}` : "/projects", { method: editingProject ? "PUT" : "POST", body: projectData });
      await refresh();
      message.success(editingProject ? "Project updated successfully" : "Project created successfully");
      setModalOpen(false); form.resetFields();
    } catch (error) { message.error(error instanceof Error ? error.message : "Unable to save project."); }
  };

  const handleDelete = async (id: string) => {
    try { await apiRequest(`/projects/${encodeURIComponent(id)}`, {method:"DELETE"}); await refresh(); message.success("Project deleted successfully"); }
    catch (error) { message.error(error instanceof Error ? error.message : "Unable to delete project."); }
  };

  const columns: ColumnsType<Project> = [
    {
      title: "PROJECT",
      dataIndex: "name",
      key: "name",
      render: (name: string, record) => (
        <Space>
          <div className="project-avatar">
            <FolderOutlined />
          </div>
          <div>
            <Typography.Text strong>{name}</Typography.Text>
            <br />
            <Typography.Text type="secondary">
              {record.description}
            </Typography.Text>
          </div>
        </Space>
      ),
    },
    {
      title: "OWNER",
      dataIndex: "owner",
      key: "owner",
    },
    {
      title: "STATUS",
      dataIndex: "status",
      key: "status",
      render: (status: string) => (
        <Tag color={statusColors[status]}>{status}</Tag>
      ),
    },
    {
      title: "PRIORITY",
      dataIndex: "priority",
      key: "priority",
      render: (priority: string) => (
        <Tag color={priorityColors[priority]}>{priority}</Tag>
      ),
    },
    {
      title: "PROGRESS",
      dataIndex: "progress",
      key: "progress",
      render: (_: number, project) => `${projectProgress(project.id, tasks).percent}%`,
    },
    {
      title: "DUE DATE",
      dataIndex: "dueDate",
      key: "dueDate",
    },
    {
      title: "ACTIONS",
      key: "actions",
      render: (_, record) => (
        <Space>
          <Button type="text" aria-label={`View ${record.name}`} icon={<EyeOutlined />} onClick={() => setDetails(record)} />
          {record.canManage && <Button type="text" aria-label={`Edit ${record.name}`} icon={<EditOutlined />} onClick={() => openEditModal(record)} />}
          {user.role === "admin" && <Popconfirm
            title="Delete this project?"
            description="This also deletes the project's tasks, milestones and comments."
            onConfirm={() => handleDelete(record.id)}
            okText="Delete"
            cancelText="Cancel"
          >
            <Button danger type="text" icon={<DeleteOutlined />} />
          </Popconfirm>}
        </Space>
      ),
    },
  ];

  const totalProjects = projects.length;
  const activeProjects = projects.filter(
    (p) => p.status === "In Progress"
  ).length;
  const completedProjects = projects.filter(
    (p) => p.status === "Completed"
  ).length;
  const onHoldProjects = projects.filter(
    (p) => p.status === "On Hold"
  ).length;

  return (
    <div className="projects-page">
      <div className="projects-heading">
        <div>
          <Typography.Title level={2}>Projects</Typography.Title>
          <Typography.Text type="secondary">
            Manage and track all your workspace projects.
          </Typography.Text>
        </div>
        {user.role === "admin" && <Button type="primary" icon={<PlusOutlined />} onClick={openCreateModal}>Create Project</Button>}
      </div>

      <Row gutter={[16, 16]}>
        <Col xs={12} xl={6}>
          <Card><Statistic title="Total Projects" value={totalProjects} /></Card>
        </Col>
        <Col xs={12} xl={6}>
          <Card><Statistic title="In Progress" value={activeProjects} /></Card>
        </Col>
        <Col xs={12} xl={6}>
          <Card><Statistic title="Completed" value={completedProjects} /></Card>
        </Col>
        <Col xs={12} xl={6}>
          <Card><Statistic title="On Hold" value={onHoldProjects} /></Card>
        </Col>
      </Row>

      <Card className="projects-table-card">
        <div className="projects-filters">
          <Input
            allowClear
            prefix={<SearchOutlined />}
            placeholder="Search project or owner..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />

          <Select
            value={statusFilter}
            onChange={setStatusFilter}
            options={[
              { label: "All Statuses", value: "All" },
              ...["Planning", "In Progress", "On Hold", "Completed"].map(
                (value) => ({ label: value, value })
              ),
            ]}
          />

          <Select
            value={priorityFilter}
            onChange={setPriorityFilter}
            options={[
              { label: "All Priorities", value: "All" },
              ...["Low", "Medium", "High"].map(
                (value) => ({ label: value, value })
              ),
            ]}
          />
        </div>

        <Table
          rowKey="id"
          columns={columns}
          dataSource={filteredProjects}
          scroll={{ x: 900 }}
          pagination={{ pageSize: 5, showSizeChanger: true }}
          locale={{ emptyText: "No projects found. Create your first project!" }}
        />
      </Card>

      {details && <ProjectDetails project={details} tasks={tasks} onClose={() => setDetails(null)} />}

      <Modal
        title={editingProject ? "Edit Project" : "Create New Project"}
        open={modalOpen}
        onCancel={() => {
          setModalOpen(false);
          form.resetFields();
        }}
        onOk={() => form.submit()}
        okText={editingProject ? "Save Changes" : "Create Project"}
        width={600}
        destroyOnHidden
      >
        <Form
          form={form}
          layout="vertical"
          onFinish={handleSave}
          initialValues={{ status: "Planning", priority: "Medium", progress: 0 }}
        >
          <Form.Item
            name="name"
            label="Project Name"
            rules={[{ required: true, message: "Please enter project name" }]}
          >
            <Input placeholder="Enter project name" maxLength={80} />
          </Form.Item>

          <Form.Item name="description" label="Description">
            <TextArea rows={3} maxLength={300} placeholder="Project description" />
          </Form.Item>

          <Form.Item
            name="owner"
            label="Project Owner"
            rules={[{ required: true, message: "Please enter project owner" }]}
          >
            <Input disabled />
          </Form.Item>

          <Row gutter={16}>
            <Col span={12}>
              <Form.Item name="status" label="Status" rules={[{ required: true }]}>
                <Select options={["Planning", "In Progress", "On Hold", "Completed"].map(
                  (value) => ({ label: value, value })
                )} />
              </Form.Item>
            </Col>
            <Col span={12}>
              <Form.Item name="priority" label="Priority" rules={[{ required: true }]}>
                <Select options={["Low", "Medium", "High"].map(
                  (value) => ({ label: value, value })
                )} />
              </Form.Item>
            </Col>
          </Row>

          <Row gutter={16}>
            <Col span={12}>
              <Form.Item
                name="startDate"
                label="Start Date"
                rules={[{ required: true, message: "Select start date" }]}
                getValueProps={(value) => ({
                  value: value ? dayjs(value) : null,
                })}
                getValueFromEvent={(date) => date?.format("YYYY-MM-DD")}
              >
                <DatePicker style={{ width: "100%" }} format="DD MMM YYYY" />
              </Form.Item>
            </Col>
            <Col span={12}>
              <Form.Item
                name="dueDate"
                label="Due Date"
                rules={[{ required: true, message: "Select due date" }]}
                getValueProps={(value) => ({
                  value: value ? dayjs(value) : null,
                })}
                getValueFromEvent={(date) => date?.format("YYYY-MM-DD")}
              >
                <DatePicker style={{ width: "100%" }} format="DD MMM YYYY" />
              </Form.Item>
            </Col>
          </Row>
        </Form>
      </Modal>
    </div>
  );
}
