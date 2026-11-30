
import { useMemo, useState } from "react";
import {
  Card,
  Col,
  DatePicker,
  Empty,
  Row,
  Select,
  Statistic,
  Table,
  Tag,
  Typography,
} from "antd";
import type { ColumnsType } from "antd/es/table";
import dayjs from "dayjs";

import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  PieChart,
  Pie,
  Cell,
  Legend,
  LineChart,
  Line,
} from "recharts";

import { useWorkspace } from "../workspace/context";

import "./Analytics.css";

const { RangePicker } = DatePicker;

const COLORS = [
  "var(--tf-primary)",
  "var(--tf-info)",
  "var(--tf-warning)",
  "var(--tf-success)",
  "var(--tf-error)",
];

interface OverdueTask {
  id: string;
  title: string;
  projectName: string;
  assignee: string;
  dueDate: string;
  priority: string;
}

export default function Analytics() {
  const { projects, tasks, members } = useWorkspace();

  const [dateRange, setDateRange] = useState<
    [dayjs.Dayjs | null, dayjs.Dayjs | null] | null
  >(null);

  const [projectFilter, setProjectFilter] = useState("All");

  const projectMap = useMemo(
    () =>
      Object.fromEntries(
        projects.map((project) => [project.id, project.name])
      ),
    [projects]
  );

  // Apply date and project filters to tasks
  const filteredTasks = useMemo(() => {
    return tasks.filter((task) => {
      const matchesProject =
        projectFilter === "All" ||
        task.projectId === projectFilter;

      const createdAt = dayjs(task.createdAt);

      const matchesDate =
        !dateRange ||
        !dateRange[0] ||
        !dateRange[1] ||
        (
          createdAt.isValid() &&
          (
            createdAt.isAfter(dateRange[0].startOf("day")) ||
            createdAt.isSame(dateRange[0].startOf("day"))
          ) &&
          (
            createdAt.isBefore(dateRange[1].endOf("day")) ||
            createdAt.isSame(dateRange[1].endOf("day"))
          )
        );

      return matchesProject && matchesDate;
    });
  }, [tasks, projectFilter, dateRange]);

  // Summary statistics
  const totalTasks = filteredTasks.length;

  const completedTasks = filteredTasks.filter(
    (task) => task.status === "Completed"
  ).length;

  const [today] = useState(() => dayjs().startOf("day"));

  const overdueTasks = filteredTasks.filter(
    (task) =>
      task.status !== "Completed" &&
      dayjs(task.dueDate).isValid() &&
      dayjs(task.dueDate).isBefore(today, "day")
  );

  const completionRate =
    totalTasks > 0
      ? Math.round((completedTasks / totalTasks) * 100)
      : 0;

  const activeProjects = projects.filter(
    (project) => project.status === "In Progress"
  ).length;

  // Task status distribution
  const statusData = useMemo(() => {
    const statuses = [
      "To Do",
      "In Progress",
      "In Review",
      "Completed",
    ];

    return statuses.map((status) => ({
      name: status,
      value: filteredTasks.filter(
        (task) => task.status === status
      ).length,
    }));
  }, [filteredTasks]);

  // Priority distribution
  const priorityData = useMemo(() => {
    return ["High", "Medium", "Low"].map((priority) => ({
      name: priority,
      value: filteredTasks.filter(
        (task) => task.priority === priority
      ).length,
    }));
  }, [filteredTasks]);

  // Project progress
  const projectData = useMemo(() => {
    return projects.map((project) => ({
      name:
        project.name.length > 17
          ? `${project.name.slice(0, 17)}...`
          : project.name,
      progress: Math.min(
        100,
        Math.max(0, Number(project.progress) || 0)
      ),
    }));
  }, [projects]);

  // Daily task creation trend for the last 7 days
  const trendData = useMemo(() => {
    return Array.from({ length: 7 }, (_, index) => {
      const date = today
        .subtract(6 - index, "day")
        .startOf("day");

      const created = filteredTasks.filter((task) =>
        dayjs(task.createdAt).isValid() &&
        dayjs(task.createdAt).isSame(date, "day")
      ).length;

      const completed = filteredTasks.filter((task) =>
        task.status === "Completed" &&
        dayjs(task.createdAt).isValid() &&
        dayjs(task.createdAt).isSame(date, "day")
      ).length;

      return {
        date: date.format("DD MMM"),
        created,
        completed,
      };
    });
  }, [filteredTasks, today]);

  // Team productivity
  const teamData = useMemo(() => {
    return members.map((member) => {
      const assignedTasks = filteredTasks.filter(
        (task) =>
          task.assigneeId === member.id
      );

      const completed = assignedTasks.filter(
        (task) => task.status === "Completed"
      ).length;

      return {
        name: member.name,
        total: assignedTasks.length,
        completed,
        pending: assignedTasks.length - completed,
      };
    });
  }, [members, filteredTasks]);

  // Overdue task list
  const overdueData: OverdueTask[] = overdueTasks.map((task) => ({
    id: task.id,
    title: task.title,
    projectName: projectMap[task.projectId] || "Unknown Project",
    assignee: task.assignee,
    dueDate: task.dueDate,
    priority: task.priority,
  }));

  const overdueColumns: ColumnsType<OverdueTask> = [
    {
      title: "TASK",
      dataIndex: "title",
      key: "title",
    },
    {
      title: "PROJECT",
      dataIndex: "projectName",
      key: "projectName",
    },
    {
      title: "ASSIGNEE",
      dataIndex: "assignee",
      key: "assignee",
    },
    {
      title: "PRIORITY",
      dataIndex: "priority",
      key: "priority",
      render: (priority: string) => (
        <Tag color={priority === "High" ? "red" : priority === "Medium" ? "orange" : "blue"}>
          {priority}
        </Tag>
      ),
    },
    {
      title: "DUE DATE",
      dataIndex: "dueDate",
      key: "dueDate",
      render: (date: string) => (
        <span className="analytics-overdue-date">
          {dayjs(date).format("DD MMM YYYY")}
        </span>
      ),
    },
  ];

  return (
    <div className="analytics-page">
      {/* Page Header */}
      <div className="analytics-heading">
        <div>
          <Typography.Title level={2}>
            Analytics
          </Typography.Title>

          <Typography.Text type="secondary">
            Monitor project performance and team productivity.
          </Typography.Text>
        </div>

        <div className="analytics-filters">
          <RangePicker
            value={dateRange}
            onChange={(dates) => setDateRange(
              dates
                ? [dates[0], dates[1]]
                : null
            )}
            allowClear
          />

          <Select
            value={projectFilter}
            onChange={setProjectFilter}
            options={[
              { label: "All Projects", value: "All" },
              ...projects.map((project) => ({
                label: project.name,
                value: project.id,
              })),
            ]}
            style={{ minWidth: 180 }}
          />
        </div>
      </div>

      {/* Overview Statistics */}
      <Row gutter={[16, 16]}>
        <Col xs={12} xl={6}>
          <Card>
            <Statistic
              title="Total Projects"
              value={projects.length}
            />
          </Card>
        </Col>

        <Col xs={12} xl={6}>
          <Card>
            <Statistic
              title="Active Projects"
              value={activeProjects}
            />
          </Card>
        </Col>

        <Col xs={12} xl={6}>
          <Card>
            <Statistic
              title="Total Tasks"
              value={totalTasks}
            />
          </Card>
        </Col>

        <Col xs={12} xl={6}>
          <Card>
            <Statistic
              title="Completion Rate"
              value={completionRate}
              suffix="%"
              valueStyle={{ color: "var(--tf-success)" }}
            />
          </Card>
        </Col>
      </Row>

      {/* Task Status and Priority */}
      <Row gutter={[16, 16]}>
        <Col xs={24} xl={12}>
          <Card title="Task Status Distribution">
            {totalTasks > 0 ? (
              <ResponsiveContainer width="100%" height={300}>
                <PieChart>
                  <Pie
                    data={statusData}
                    dataKey="value"
                    nameKey="name"
                    cx="50%"
                    cy="45%"
                    outerRadius={100}
                    label={({ name, percent }) =>
                      `${name}: ${((percent || 0) * 100).toFixed(0)}%`
                    }
                  >
                    {statusData.map((entry, index) => (
                      <Cell
                        key={entry.name}
                        fill={COLORS[index % COLORS.length]}
                      />
                    ))}
                  </Pie>
                  <Tooltip />
                  <Legend />
                </PieChart>
              </ResponsiveContainer>
            ) : (
              <Empty description="No task data available" />
            )}
          </Card>
        </Col>

        <Col xs={24} xl={12}>
          <Card title="Task Priority Distribution">
            {totalTasks > 0 ? (
              <ResponsiveContainer width="100%" height={300}>
                <PieChart>
                  <Pie
                    data={priorityData}
                    dataKey="value"
                    nameKey="name"
                    cx="50%"
                    cy="45%"
                    outerRadius={100}
                    label
                  >
                    {priorityData.map((entry, index) => (
                      <Cell
                        key={entry.name}
                        fill={COLORS[index % COLORS.length]}
                      />
                    ))}
                  </Pie>
                  <Tooltip />
                  <Legend />
                </PieChart>
              </ResponsiveContainer>
            ) : (
              <Empty description="No task data available" />
            )}
          </Card>
        </Col>
      </Row>

      {/* Project Performance */}
      <Card title="Project Progress">
        {projectData.length > 0 ? (
          <ResponsiveContainer width="100%" height={320}>
            <BarChart
              data={projectData}
              margin={{ top: 15, right: 20, left: 0, bottom: 45 }}
            >
              <CartesianGrid strokeDasharray="3 3" />
              <XAxis
                dataKey="name"
                angle={-20}
                textAnchor="end"
                interval={0}
              />
              <YAxis domain={[0, 100]} unit="%" />
              <Tooltip formatter={(value) => [`${value}%`, "Progress"]} />
              <Bar
                dataKey="progress"
                fill="var(--tf-primary)"
                radius={[6, 6, 0, 0]}
                maxBarSize={55}
              />
            </BarChart>
          </ResponsiveContainer>
        ) : (
          <Empty description="No projects available" />
        )}
      </Card>

      {/* Task Trends */}
      <Card title="Task Creation Trend - Last 7 Days">
        <ResponsiveContainer width="100%" height={300}>
          <LineChart data={trendData}>
            <CartesianGrid strokeDasharray="3 3" />
            <XAxis dataKey="date" />
            <YAxis allowDecimals={false} />
            <Tooltip />
            <Legend />
            <Line
              type="monotone"
              dataKey="created"
              name="Created"
              stroke="var(--tf-primary)"
              strokeWidth={3}
            />
            <Line
              type="monotone"
              dataKey="completed"
              name="Currently Completed (by creation date)"
              stroke="var(--tf-success)"
              strokeWidth={3}
            />
          </LineChart>
        </ResponsiveContainer>
      </Card>

      {/* Team Productivity */}
      <Card title="Team Productivity">
        {teamData.length > 0 ? (
          <ResponsiveContainer width="100%" height={320}>
            <BarChart
              data={teamData}
              margin={{ top: 15, right: 20, left: 0, bottom: 45 }}
            >
              <CartesianGrid strokeDasharray="3 3" />
              <XAxis
                dataKey="name"
                angle={-20}
                textAnchor="end"
                interval={0}
              />
              <YAxis allowDecimals={false} />
              <Tooltip />
              <Legend />
              <Bar
                dataKey="completed"
                name="Completed"
                stackId="tasks"
                fill="var(--tf-success)"
              />
              <Bar
                dataKey="pending"
                name="Not Completed"
                stackId="tasks"
                fill="var(--tf-warning)"
              />
            </BarChart>
          </ResponsiveContainer>
        ) : (
          <Empty description="No team members available" />
        )}
      </Card>

      {/* Overdue Tasks */}
      <Card title={`Overdue Tasks (${overdueData.length})`}>
        <Table
          rowKey="id"
          columns={overdueColumns}
          dataSource={overdueData}
          scroll={{ x: 750 }}
          pagination={{ pageSize: 5 }}
          locale={{
            emptyText: "Great! No overdue tasks.",
          }}
        />
      </Card>
    </div>
  );
}
