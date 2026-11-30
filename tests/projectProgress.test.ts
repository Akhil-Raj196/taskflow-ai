import test from "node:test";
import assert from "node:assert/strict";
import { isBlocked, projectProgress } from "../src/utils/projectProgress";
import type { Task } from "../src/types/task";

const task = (id: string, status: Task["status"], dependencies: string[] = [], projectId = "project"): Task => ({
  id, projectId, status, dependencies, title: id, description: "", assignee: "", priority: "Medium", dueDate: "2026-12-01", createdAt: "2026-11-01",
});

test("project progress counts blocked work and completed tasks independently", () => {
  const tasks = [task("done", "Completed"), task("pending", "To Do"), task("blocked", "In Progress", ["pending"]), task("review", "In Review"), task("other", "Completed", [], "other")];
  assert.deepEqual(projectProgress("project", tasks), { total: 4, completed: 1, blocked: 1, pending: 1, inProgress: 1, percent: 25 });
  assert.equal(isBlocked(task("missing", "To Do", ["deleted"]), tasks), true);
  assert.equal(isBlocked(task("finished", "Completed", ["pending"]), tasks), false);
});

test("empty projects report zero progress", () => {
  assert.deepEqual(projectProgress("none", []), { total: 0, completed: 0, blocked: 0, pending: 0, inProgress: 0, percent: 0 });
});
