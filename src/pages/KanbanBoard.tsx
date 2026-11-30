import { useWorkspace } from "../workspace/context";
import { apiRequest } from "../services/api";
import { projectProgress } from "../utils/projectProgress";

import { useState } from "react";
import {
  DndContext,
  DragOverlay,
  PointerSensor,
  KeyboardSensor,
  closestCorners,
  useSensor,
  useSensors,
  useDroppable,
} from "@dnd-kit/core";
import type { DragEndEvent, DragStartEvent } from "@dnd-kit/core";
import {
  SortableContext,
  useSortable,
  verticalListSortingStrategy,
  sortableKeyboardCoordinates,
} from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { Card, Tag, Typography, Progress, message } from "antd";
import { UserOutlined, CalendarOutlined } from "@ant-design/icons";
import type { Project, ProjectStatus } from "../types/project";
import "./KanbanBoard.css";

const columns: ProjectStatus[] = [
  "Planning",
  "In Progress",
  "On Hold",
  "Completed",
];

const priorityColors: Record<string, string> = {
  Low: "blue",
  Medium: "orange",
  High: "red",
};

const columnColors: Record<string, string> = {
  Planning: "var(--tf-info)",
  "In Progress": "var(--tf-warning)",
  "On Hold": "var(--tf-error)",
  Completed: "var(--tf-success)",
};

interface ProjectCardProps {
  project: Project;
  dragging?: boolean;
}

function ProjectCard({ project, dragging = false }: ProjectCardProps) {
  const {
    attributes,
    listeners,
    setNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({ id: project.id, disabled: !project.canManage });

  const style = {
    transform: CSS.Transform.toString(transform),
    transition,
    opacity: isDragging ? 0.35 : 1,
  };

  return (
    <div
      ref={setNodeRef}
      style={style}
      {...attributes}
      {...listeners}
      className={`kanban-project-card ${dragging ? "dragging-card" : ""}`}
    >
      <Card size="small">
        <div className="kanban-card-header">
          <Typography.Text strong>
            {project.name}
          </Typography.Text>
          <Tag color={priorityColors[project.priority]}>
            {project.priority}
          </Tag>
        </div>

        <Typography.Paragraph
          type="secondary"
          ellipsis={{ rows: 2 }}
          className="kanban-description"
        >
          {project.description || "No description available"}
        </Typography.Paragraph>

        <Progress
          percent={project.progress}
          size="small"
          showInfo={true}
          strokeColor={columnColors[project.status]}
        />

        <div className="kanban-card-footer">
          <span>
            <UserOutlined /> {project.owner}
          </span>
          <span>
            <CalendarOutlined /> {project.dueDate}
          </span>
        </div>
      </Card>
    </div>
  );
}

interface KanbanColumnProps {
  status: ProjectStatus;
  projects: Project[];
}

function KanbanColumn({ status, projects }: KanbanColumnProps) {
  const { setNodeRef, isOver } = useDroppable({
    id: `column:${status}`,
  });

  return (
    <div
      ref={setNodeRef}
      className={`kanban-column ${isOver ? "column-over" : ""}`}
    >
      <div className="kanban-column-header">
        <div className="kanban-column-title">
          <span
            className="column-indicator"
            style={{ backgroundColor: columnColors[status] }}
          />
          <Typography.Text strong>{status}</Typography.Text>
          <span className="column-count">{projects.length}</span>
        </div>
      </div>

      <SortableContext
        items={projects.map((project) => project.id)}
        strategy={verticalListSortingStrategy}
      >
        <div className="kanban-column-content">
          {projects.length > 0 ? (
            projects.map((project) => (
              <ProjectCard key={project.id} project={project} />
            ))
          ) : (
            <div className="kanban-empty">
              Drop projects here
            </div>
          )}
        </div>
      </SortableContext>
    </div>
  );
}

export default function KanbanBoard() {
  const { projects, tasks, refresh } = useWorkspace();
  const [activeProject, setActiveProject] = useState<Project | null>(null);

  const sensors = useSensors(
    useSensor(PointerSensor, {
      activationConstraint: { distance: 5 },
    }),
    useSensor(KeyboardSensor, {
      coordinateGetter: sortableKeyboardCoordinates,
    })
  );

  const handleDragStart = (event: DragStartEvent) => {
    const project = projects.find(
      (item) => item.id === String(event.active.id)
    );
    setActiveProject(project || null);
  };

  const handleDragEnd = async (event: DragEndEvent) => {
    const { active, over } = event;
    setActiveProject(null);

    if (!over) return;

    const activeId = String(active.id);
    const overId = String(over.id);

    const draggedProject = projects.find(
      (project) => project.id === activeId
    );

    if (!draggedProject || !draggedProject.canManage) return;

    let targetStatus: ProjectStatus | undefined;

    if (overId.startsWith("column:")) {
      targetStatus = columns.find(
        (status) => `column:${status}` === overId
      );
    } else {
      targetStatus = projects.find(
        (project) => project.id === overId
      )?.status;
    }

    if (!targetStatus || draggedProject.status === targetStatus) {
      return;
    }

    try {
      await apiRequest(`/projects/${encodeURIComponent(draggedProject.id)}`, {method:"PUT",body:{name:draggedProject.name,description:draggedProject.description,status:targetStatus,priority:draggedProject.priority,startDate:draggedProject.startDate||null,dueDate:draggedProject.dueDate||null}});
      await refresh(); message.success(`Project moved to ${targetStatus}`);
    } catch(error) { message.error(error instanceof Error ? error.message : "Unable to move project."); }
  };

  const handleDragCancel = () => setActiveProject(null);

  return (
    <div className="kanban-page">
      <div className="kanban-heading">
        <div>
          <Typography.Title level={2}>Kanban Board</Typography.Title>
          <Typography.Text type="secondary">
            Organize and track your projects by status.
          </Typography.Text>
        </div>
        <Typography.Text type="secondary">
          {projects.length} Total Projects
        </Typography.Text>
      </div>

      <DndContext
        sensors={sensors}
        collisionDetection={closestCorners}
        onDragStart={handleDragStart}
        onDragEnd={handleDragEnd}
        onDragCancel={handleDragCancel}
      >
        <div className="kanban-board">
          {columns.map((status) => (
            <KanbanColumn
              key={status}
              status={status}
              projects={projects.filter(
                (project) => project.status === status
              ).map((project) => ({ ...project, progress: projectProgress(project.id, tasks).percent }))}
            />
          ))}
        </div>

        <DragOverlay>
          {activeProject ? (
            <ProjectCard project={activeProject} dragging />
          ) : null}
        </DragOverlay>
      </DndContext>
    </div>
  );
}
