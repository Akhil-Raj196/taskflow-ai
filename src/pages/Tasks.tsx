
import { useCallback, useMemo, useState } from "react";
import {
  Alert,
  Button,
  Card,
  Checkbox,
  Col,
  DatePicker,
  Form,
  Input,
  Modal,
  Popconfirm,
  Progress,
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
  CheckCircleOutlined,
  SaveOutlined,
  LockOutlined,
  ClockCircleOutlined,
  WarningOutlined,
  SyncOutlined,
  MessageOutlined,
} from "@ant-design/icons";

import type {
  Task,
  TaskFormValues,
  Subtask,
  TaskPriority,
} from "../types/task";
import { useWorkspace } from "../workspace/context";
import { apiRequest } from "../services/api";
import TaskDiscussion from "../component/projects/TaskDiscussion";
import { isBlocked } from "../utils/projectProgress";
import "./Tasks.css";

const { TextArea } = Input;

const statusColors: Record<string, string> = {
  "To Do": "default",
  "In Progress": "processing",
  "In Review": "warning",
  Completed: "success",
  Blocked: "error",
};

const priorityColors: Record<string, string> = {
  Low: "blue",
  Medium: "orange",
  High: "red",
};

const priorityOrder: Record<TaskPriority, number> = {
  High: 1,
  Medium: 2,
  Low: 3,
};

type TaskViewFilter =
  | "All"
  | "To Do"
  | "In Progress"
  | "In Review"
  | "Completed"
  | "Blocked";

type DeadlineFilter = "All" | "Overdue" | "Due Soon" | "Upcoming";

interface TasksProps {
  notificationTaskId?: string | null;
  onClearNotificationTask?: () => void;
  onOpenProjects: () => void;
}

export default function Tasks({ notificationTaskId, onClearNotificationTask, onOpenProjects }: TasksProps) {
  const { user, tasks, projects, members: teamMembers, refresh } = useWorkspace();
  const canCreateTask = projects.some((project) => project.canManage);

  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<TaskViewFilter>("All");
  const [priorityFilter, setPriorityFilter] = useState("All");
  const [deadlineFilter, setDeadlineFilter] =
    useState<DeadlineFilter>("All");

  const [modalOpen, setModalOpen] = useState(false);
  const [editingTask, setEditingTask] = useState<Task | null>(null);
  const [discussionTask, setDiscussionTask] = useState<Task | null>(null);
  const [form] = Form.useForm<TaskFormValues>();
  const formProjectId = Form.useWatch("projectId", form);
  const canManageTask = (task: Task) => !!projects.find((project) => project.id === task.projectId)?.canManage;

  // Subtask states
  const [subtaskModalOpen, setSubtaskModalOpen] = useState(false);
  const [selectedTaskId, setSelectedTaskId] = useState<string | null>(null);
  const [subtaskTitle, setSubtaskTitle] = useState("");
  const [editingSubtaskId, setEditingSubtaskId] = useState<string | null>(
    null
  );

  const projectNames = useMemo(
    () => Object.fromEntries(projects.map((p) => [p.id, p.name])),
    [projects]
  );

  // Dependency helpers
  const getTaskById = (id: string) =>
    tasks.find((task) => task.id === id);

  const isTaskBlocked = useCallback((task: Task): boolean => isBlocked(task, tasks), [tasks]);

  const getTaskProgress = (task: Task): number => {
    const subtasks = task.subtasks ?? [];

    if (subtasks.length === 0) {
      return task.status === "Completed" ? 100 : 0;
    }

    const completedCount = subtasks.filter(
      (subtask) => subtask.completed
    ).length;

    return Math.round((completedCount / subtasks.length) * 100);
  };

  // Prevent circular dependencies.
  // Example: A depends on B, B cannot depend on A.
  const wouldCreateCycle = (
    taskId: string,
    dependencyId: string
  ): boolean => {
    const visited = new Set<string>();

    const hasPathToTask = (currentId: string): boolean => {
      if (currentId === taskId) return true;
      if (visited.has(currentId)) return false;

      visited.add(currentId);

      const currentTask = getTaskById(currentId);
      if (!currentTask) return false;

      return (currentTask.dependencies ?? []).some(hasPathToTask);
    };

    return hasPathToTask(dependencyId);
  };

  const selectedTask = tasks.find(
    (task) => task.id === selectedTaskId
  );

  // Smart overview counts
  const total = tasks.length;

  const blocked = tasks.filter(isTaskBlocked).length;

  const inProgress = tasks.filter(
    (task) => task.status === "In Progress" && !isTaskBlocked(task)
  ).length;

  const pending = tasks.filter(
    (task) => task.status === "To Do" && !isTaskBlocked(task)
  ).length;

  const completed = tasks.filter(
    (task) => task.status === "Completed"
  ).length;

  const overdue = tasks.filter(
    (task) =>
      task.status !== "Completed" &&
      !isTaskBlocked(task) &&
      dayjs(task.dueDate).isBefore(dayjs(), "day")
  ).length;

  // Search and filters
  const filteredTasks = useMemo(() => {
    return tasks
      .filter((task) => {
        if (notificationTaskId) return task.id === notificationTaskId;
        const query = search.toLowerCase();

        const matchesSearch =
          task.title.toLowerCase().includes(query) ||
          task.assignee.toLowerCase().includes(query) ||
          (projectNames[task.projectId] || "")
            .toLowerCase()
            .includes(query);

        const blockedTask = isTaskBlocked(task);

        const matchesStatus =
          statusFilter === "All"
            ? true
            : statusFilter === "Blocked"
              ? blockedTask
              : !blockedTask && task.status === statusFilter;

        const matchesPriority =
          priorityFilter === "All" ||
          task.priority === priorityFilter;

        let matchesDeadline = true;

        if (deadlineFilter === "Overdue") {
          matchesDeadline =
            task.status !== "Completed" &&
            dayjs(task.dueDate).isBefore(dayjs(), "day");
        } else if (deadlineFilter === "Due Soon") {
          matchesDeadline =
            task.status !== "Completed" &&
            !dayjs(task.dueDate).isBefore(dayjs(), "day") &&
            dayjs(task.dueDate).isBefore(dayjs().add(7, "day"), "day");
        } else if (deadlineFilter === "Upcoming") {
          matchesDeadline =
            task.status !== "Completed" &&
            dayjs(task.dueDate).isAfter(dayjs().add(6, "day"), "day");
        }

        return (
          matchesSearch &&
          matchesStatus &&
          matchesPriority &&
          matchesDeadline
        );
      })
      .sort(
        (a, b) =>
          priorityOrder[a.priority] - priorityOrder[b.priority]
      );
  }, [
    tasks,
    search,
    statusFilter,
    priorityFilter,
    deadlineFilter,
    projectNames,
    notificationTaskId,
    isTaskBlocked,
  ]);

  // Task handlers
  const openCreateModal = () => {
    setEditingTask(null);
    form.resetFields();

    form.setFieldsValue({
      status: "To Do",
      priority: "Medium",
      dependencies: [],
    });

    setModalOpen(true);
  };

  const openEditModal = (task: Task) => {
    setEditingTask(task);

    form.setFieldsValue({
      title: task.title,
      description: task.description,
      projectId: task.projectId,
      assignee: task.assigneeId ?? "",
      status: task.status,
      priority: task.priority,
      dueDate: task.dueDate,
      dependencies: task.dependencies ?? [],
    });

    setModalOpen(true);
  };

  const handleSave = async (values: TaskFormValues) => {
    const dependencies = values.dependencies ?? [];
    if (editingTask && dependencies.some((id) => id === editingTask.id || wouldCreateCycle(editingTask.id, id))) {
      message.error("This dependency would create a circular dependency."); return;
    }
    try {
      const body = { projectId:values.projectId,title:values.title,description:values.description ?? "",assigneeId:values.assignee || null,status:values.status,priority:values.priority,startDate:editingTask?.startDate ?? null,dueDate:values.dueDate || null,dependencies };
      await apiRequest(editingTask ? `/tasks/${encodeURIComponent(editingTask.id)}` : "/tasks", { method:editingTask ? "PUT" : "POST", body });
      await refresh(); message.success(editingTask ? "Task updated successfully" : "Task created successfully"); setModalOpen(false); form.resetFields();
    } catch(error) { message.error(error instanceof Error ? error.message : "Unable to save task."); }
  };
  const handleDelete = async (id: string) => {
    try { await apiRequest(`/tasks/${encodeURIComponent(id)}`,{method:"DELETE"}); await refresh(); message.success("Task deleted successfully"); }
    catch(error) { message.error(error instanceof Error ? error.message : "Unable to delete task."); }
  };
  const openSubtaskModal = (task: Task) => { setSelectedTaskId(task.id); setSubtaskTitle(""); setEditingSubtaskId(null); setSubtaskModalOpen(true); };
  const closeSubtaskModal = () => { setSubtaskModalOpen(false); setSelectedTaskId(null); setSubtaskTitle(""); setEditingSubtaskId(null); };
  const handleSaveSubtask = async () => {
    const title=subtaskTitle.trim();if(!title){message.warning("Please enter a subtask title");return;}if(!selectedTaskId)return;
    const previous=selectedTask?.subtasks?.find((item)=>item.id===editingSubtaskId);
    try { await apiRequest(`/tasks/${encodeURIComponent(selectedTaskId)}/subtasks${editingSubtaskId ? `/${encodeURIComponent(editingSubtaskId)}` : ""}`,{method:editingSubtaskId?"PUT":"POST",body:{title,completed:previous?.completed??false}}); await refresh(); message.success(editingSubtaskId?"Subtask updated successfully":"Subtask added successfully");setSubtaskTitle("");setEditingSubtaskId(null); }
    catch(error){message.error(error instanceof Error?error.message:"Unable to save subtask.");}
  };
  const handleEditSubtask = (subtask: Subtask) => { setEditingSubtaskId(subtask.id); setSubtaskTitle(subtask.title); };
  const handleToggleSubtask = async (subtaskId:string,checked:boolean) => {
    const subtask=selectedTask?.subtasks?.find((item)=>item.id===subtaskId);if(!selectedTaskId||!subtask)return;
    try{await apiRequest(`/tasks/${encodeURIComponent(selectedTaskId)}/subtasks/${encodeURIComponent(subtaskId)}`,{method:"PUT",body:{title:subtask.title,completed:checked}});await refresh();}
    catch(error){message.error(error instanceof Error?error.message:"Unable to update subtask.");}
  };
  const handleDeleteSubtask = async (subtaskId:string) => {
    if(!selectedTaskId)return;
    try{await apiRequest(`/tasks/${encodeURIComponent(selectedTaskId)}/subtasks/${encodeURIComponent(subtaskId)}`,{method:"DELETE"});await refresh();if(editingSubtaskId===subtaskId){setEditingSubtaskId(null);setSubtaskTitle("");}message.success("Subtask deleted successfully");}
    catch(error){message.error(error instanceof Error?error.message:"Unable to delete subtask.");}
  };

  // Table columns
  const columns: ColumnsType<Task> = [
    {
      title: "TASK",
      dataIndex: "title",
      key: "title",
      fixed: "left",
      width: 200,
      render: (title: string, record) => (
        <Space direction="vertical" size={2}>
          <Typography.Text strong>{title}</Typography.Text>
          <Typography.Text type="secondary">
            {record.description || "No description"}
          </Typography.Text>
          {isTaskBlocked(record) && (
            <Tag color="error" icon={<LockOutlined />}>
              Blocked
            </Tag>
          )}
        </Space>
      ),
    },
    {
      title: "PROJECT",
      dataIndex: "projectId",
      key: "project",
      width: 140,
      render: (id: string) => projectNames[id] || "Unknown Project",
    },
    {
      title: "ASSIGNEE",
      dataIndex: "assignee",
      key: "assignee",
      width: 130,
    },
    {
      title: "STATUS",
      dataIndex: "status",
      key: "status",
      width: 120,
      render: (status: string, record) => (
        <Tag color={statusColors[isTaskBlocked(record) ? "Blocked" : status]}>
          {isTaskBlocked(record) ? "Blocked" : status}
        </Tag>
      ),
    },
    {
      title: "PRIORITY",
      dataIndex: "priority",
      key: "priority",
      width: 110,
      sorter: (a, b) =>
        priorityOrder[a.priority] - priorityOrder[b.priority],
      render: (priority: string) => (
        <Tag color={priorityColors[priority]}>{priority}</Tag>
      ),
    },
    {
      title: "DEPENDENCIES",
      key: "dependencies",
      width: 180,
      render: (_, record) => {
        const dependencies = record.dependencies ?? [];

        if (dependencies.length === 0) {
          return (
            <Typography.Text type="secondary">
              No dependencies
            </Typography.Text>
          );
        }

        return (
          <Space direction="vertical" size={3}>
            {dependencies.map((dependencyId) => {
              const dependency = getTaskById(dependencyId);

              return (
                <Tag
                  key={dependencyId}
                  color={
                    dependency?.status === "Completed"
                      ? "success"
                      : "warning"
                  }
                >
                  {dependency?.title ?? "Deleted task"}
                </Tag>
              );
            })}
          </Space>
        );
      },
    },
    {
      title: "SUBTASKS",
      key: "subtasks",
      width: 150,
      render: (_, record) => {
        const subtasks = record.subtasks ?? [];
        const completedCount = subtasks.filter(
          (subtask) => subtask.completed
        ).length;

        return (
          <Space direction="vertical" size={4}>
            <Typography.Text>
              {completedCount}/{subtasks.length} completed
            </Typography.Text>

            <Button type="link" size="small" icon={<PlusOutlined />} onClick={() => openSubtaskModal(record)}>{canManageTask(record) ? "Manage Subtasks" : "View Subtasks"}</Button>
          </Space>
        );
      },
    },
    {
      title: "PROGRESS",
      key: "progress",
      width: 150,
      render: (_, record) => {
        const percentage = getTaskProgress(record);

        return (
          <Space direction="vertical" size={3}>
            <Typography.Text>{percentage}%</Typography.Text>
            <Progress
              percent={percentage}
              size="small"
              status={percentage === 100 ? "success" : "active"}
            />
            <Typography.Text type="secondary">
              {(record.subtasks ?? []).filter((s) => s.completed).length}/
              {(record.subtasks ?? []).length} subtasks
            </Typography.Text>
          </Space>
        );
      },
    },
    {
      title: "DEADLINE",
      dataIndex: "dueDate",
      key: "dueDate",
      width: 140,
      sorter: (a, b) =>
        dayjs(a.dueDate).valueOf() - dayjs(b.dueDate).valueOf(),
      render: (date: string, record) => {
        const isOverdue =
          record.status !== "Completed" &&
          dayjs(date).isBefore(dayjs(), "day");

        return (
          <Space direction="vertical" size={2}>
            <Typography.Text type={isOverdue ? "danger" : undefined}>
              {dayjs(date).isValid() ? dayjs(date).format("DD MMM YYYY") : "Not set"}
            </Typography.Text>
            {isOverdue && (
              <Tag color="error" icon={<WarningOutlined />}>
                Overdue
              </Tag>
            )}
          </Space>
        );
      },
    },
    {
      title: "ACTIONS",
      key: "actions",
      fixed: "right",
      width: 100,
      render: (_, record) => (
        <Space>
          <Button type="text" aria-label={`Discuss ${record.title}`} icon={<MessageOutlined />} onClick={() => setDiscussionTask(record)} />
          {canManageTask(record) && <Button type="text" aria-label={`Edit ${record.title}`} icon={<EditOutlined />} onClick={() => openEditModal(record)} />}
          {canManageTask(record) && <Popconfirm
            title="Delete this task?"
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

  return (
    <div className="tasks-page">
      <div className="tasks-heading">
        <div>
          <Typography.Title level={2}>My Tasks</Typography.Title>
          <Typography.Text type="secondary">
            Manage, assign and track your tasks.
          </Typography.Text>
        </div>

        {canCreateTask && <Button type="primary" icon={<PlusOutlined />} onClick={openCreateModal}>Create Task</Button>}
      </div>

      {!canCreateTask && (user.role === "admin" ?
        <Alert showIcon type="info" title="Create a project before adding tasks" description="Tasks belong to a project. Create your first project, then return here to add a task." action={<Button onClick={onOpenProjects}>Go to Projects</Button>} /> :
        <Alert showIcon type="info" title="Task creation requires project management access" description={user.role === "manager" ? "Ask an administrator to assign you as a manager of a project. You can then create tasks for that project." : "Your account is a member. Ask an administrator for project management access. If this is the first account, follow the administrator setup in the README."} />)}

      {/* Smart Task Overview */}
      <Row gutter={[16, 16]}>
        <Col xs={12} xl={4}>
          <Card>
            <Statistic title="Total Tasks" value={total} />
          </Card>
        </Col>

        <Col xs={12} xl={4}>
          <Card>
            <Statistic
              title="Pending"
              value={pending}
              prefix={<ClockCircleOutlined />}
            />
          </Card>
        </Col>

        <Col xs={12} xl={4}>
          <Card>
            <Statistic
              title="Blocked"
              value={blocked}
              prefix={<LockOutlined />}
              valueStyle={{ color: "var(--tf-error)" }}
            />
          </Card>
        </Col>

        <Col xs={12} xl={4}>
          <Card>
            <Statistic
              title="In Progress"
              value={inProgress}
              prefix={<SyncOutlined />}
            />
          </Card>
        </Col>

        <Col xs={12} xl={4}>
          <Card className="task-completed-stat">
            <Statistic
              title="Completed"
              value={completed}
              prefix={<CheckCircleOutlined />}
            />
          </Card>
        </Col>

        <Col xs={12} xl={4}>
          <Card>
            <Statistic
              title="Overdue"
              value={overdue}
              prefix={<WarningOutlined />}
              valueStyle={{ color: overdue ? "var(--tf-error)" : undefined }}
            />
          </Card>
        </Col>
      </Row>

      {/* Filters */}
      <Card className="tasks-table-card">
        {notificationTaskId && (
          <div className="notification-task-filter">
            <Typography.Text>Showing the task from your notification.</Typography.Text>
            <Button type="link" onClick={onClearNotificationTask}>Show all tasks</Button>
          </div>
        )}
        <div className="tasks-filters">
          <Input
            allowClear
            prefix={<SearchOutlined />}
            placeholder="Search tasks, assignee or project..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />

          <Select
            value={statusFilter}
            onChange={setStatusFilter}
            options={[
              { label: "All Statuses", value: "All" },
              { label: "Pending", value: "To Do" },
              { label: "In Progress", value: "In Progress" },
              { label: "In Review", value: "In Review" },
              { label: "Completed", value: "Completed" },
              { label: "Blocked", value: "Blocked" },
            ]}
          />

          <Select
            value={priorityFilter}
            onChange={setPriorityFilter}
            options={[
              { label: "All Priorities", value: "All" },
              ...["High", "Medium", "Low"].map((value) => ({
                label: value,
                value,
              })),
            ]}
          />

          <Select
            value={deadlineFilter}
            onChange={setDeadlineFilter}
            options={[
              { label: "All Deadlines", value: "All" },
              { label: "Overdue", value: "Overdue" },
              { label: "Due Soon (7 days)", value: "Due Soon" },
              { label: "Upcoming", value: "Upcoming" },
            ]}
          />
        </div>

        <Table
          rowKey="id"
          columns={columns}
          dataSource={filteredTasks}
          scroll={{ x: 1400 }}
          pagination={{ pageSize: 5, showSizeChanger: true }}
          locale={{
            emptyText: canCreateTask ? "No tasks found. Create your first task!" : "No tasks found.",
          }}
        />
      </Card>

      {discussionTask && <TaskDiscussion task={discussionTask} onClose={() => setDiscussionTask(null)} />}

      {/* Create / Edit Task Modal */}
      <Modal
        title={editingTask ? "Edit Task" : "Create New Task"}
        open={modalOpen}
        onCancel={() => {
          setModalOpen(false);
          form.resetFields();
        }}
        onOk={() => form.submit()}
        okText={editingTask ? "Save Changes" : "Create Task"}
        width={650}
        destroyOnHidden
      >
        <Form
          form={form}
          layout="vertical"
          onFinish={handleSave}
          initialValues={{
            status: "To Do",
            priority: "Medium",
            dependencies: [],
          }}
        >
          <Form.Item
            name="title"
            label="Task Title"
            rules={[
              { required: true, message: "Enter task title" },
            ]}
          >
            <Input maxLength={100} placeholder="Enter task title" />
          </Form.Item>

          <Form.Item name="description" label="Description">
            <TextArea
              rows={3}
              maxLength={500}
              placeholder="Task description"
            />
          </Form.Item>

          <Form.Item
            name="projectId"
            label="Project"
            rules={[
              { required: true, message: "Select a project" },
            ]}
          >
            <Select
              placeholder="Select project"
              disabled={!!editingTask}
              options={projects.filter((p) => p.canManage).map((p) => ({
                label: p.name,
                value: p.id,
              }))}
              showSearch
              optionFilterProp="label"
            />
          </Form.Item>

          <Form.Item
            name="assignee"
            label="Assign To"

          >
            <Select
              showSearch
              optionFilterProp="label"
              placeholder="Select team member"
              allowClear
              options={teamMembers
                .filter((member) => member.projectIds.includes(formProjectId))
                .map((member) => ({
                  label: member.name,
                  value: member.id,
                }))}
            />
          </Form.Item>

          <Row gutter={16}>
            <Col span={12}>
              <Form.Item
                name="status"
                label="Status"
                rules={[{ required: true }]}
              >
                <Select
                  options={[
                    "To Do",
                    "In Progress",
                    "In Review",
                    "Completed",
                  ].map((value) => ({
                    label: value,
                    value,
                  }))}
                />
              </Form.Item>
            </Col>

            <Col span={12}>
              <Form.Item
                name="priority"
                label="Priority"
                rules={[{ required: true }]}
              >
                <Select
                  options={["High", "Medium", "Low"].map((value) => ({
                    label: value,
                    value,
                  }))}
                />
              </Form.Item>
            </Col>
          </Row>

          {/* Task Dependencies */}
          <Form.Item
            name="dependencies"
            label="Depends On"
            extra="This task will remain blocked until all selected tasks are completed."
          >
            <Select
              mode="multiple"
              allowClear
              showSearch
              optionFilterProp="label"
              placeholder="Select prerequisite tasks"
              options={tasks
                .filter((task) => task.id !== editingTask?.id && task.projectId === formProjectId)
                .map((task) => ({
                  label: `${task.title} (${task.status})`,
                  value: task.id,
                  disabled: editingTask
                    ? wouldCreateCycle(editingTask.id, task.id)
                    : false,
                }))}
            />
          </Form.Item>

          <Form.Item
            name="dueDate"
            label="Due Date"
            rules={[
              { required: true, message: "Select due date" },
            ]}
            getValueProps={(value) => ({
              value: value ? dayjs(value) : null,
            })}
            getValueFromEvent={(date) =>
              date?.format("YYYY-MM-DD")
            }
          >
            <DatePicker
              style={{ width: "100%" }}
              format="DD MMM YYYY"
            />
          </Form.Item>
        </Form>
      </Modal>

      {/* Manage Subtasks Modal */}
      <Modal
        title={`Manage Subtasks - ${selectedTask?.title ?? ""}`}
        open={subtaskModalOpen}
        onCancel={closeSubtaskModal}
        footer={null}
        width={550}
        destroyOnHidden
      >
        {selectedTask && canManageTask(selectedTask) && <Space.Compact
          style={{ width: "100%", marginBottom: 20 }}
        >
          <Input
            placeholder="Enter subtask title"
            value={subtaskTitle}
            maxLength={150}
            onChange={(e) => setSubtaskTitle(e.target.value)}
            onPressEnter={handleSaveSubtask}
          />

          <Button
            type="primary"
            icon={
              editingSubtaskId ? <SaveOutlined /> : <PlusOutlined />
            }
            onClick={handleSaveSubtask}
          >
            {editingSubtaskId ? "Update" : "Add"}
          </Button>
        </Space.Compact>}

        <Typography.Title level={5}>
          Subtask List
        </Typography.Title>

        {(selectedTask?.subtasks ?? []).length === 0 ? (
          <Typography.Text type="secondary">
            No subtasks added yet.
          </Typography.Text>
        ) : (
          <Space direction="vertical" style={{ width: "100%" }}>
            {(selectedTask?.subtasks ?? []).map((subtask) => (
              <Card
                key={subtask.id}
                size="small"
                styles={{
                  body: { padding: "10px 12px" },
                }}
              >
                <Row align="middle" justify="space-between">
                  <Col flex="auto">
                    <Checkbox
                      checked={subtask.completed}
                      disabled={!selectedTask || !canManageTask(selectedTask)}
                      onChange={(e) =>
                        handleToggleSubtask(
                          subtask.id,
                          e.target.checked
                        )
                      }
                    >
                      <Typography.Text
                        delete={subtask.completed}
                        type={
                          subtask.completed ? "secondary" : undefined
                        }
                      >
                        {subtask.title}
                      </Typography.Text>
                    </Checkbox>
                  </Col>

                  {selectedTask && canManageTask(selectedTask) && <Col>
                    <Space>
                      <Button
                        type="text"
                        icon={<EditOutlined />}
                        onClick={() => handleEditSubtask(subtask)}
                      />

                      <Popconfirm
                        title="Delete this subtask?"
                        onConfirm={() =>
                          handleDeleteSubtask(subtask.id)
                        }
                        okText="Delete"
                        cancelText="Cancel"
                      >
                        <Button
                          danger
                          type="text"
                          icon={<DeleteOutlined />}
                        />
                      </Popconfirm>
                    </Space>
                  </Col>}
                </Row>
              </Card>
            ))}
          </Space>
        )}
      </Modal>
    </div>
  );
}
