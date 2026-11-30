import test from "node:test";
import assert from "node:assert/strict";
import dayjs from "dayjs";
import type { Task } from "../src/types/task";
import { getNotificationState, reconcileNotifications, recordTaskAssignments, updateNotifications } from "../src/store/notificationStorage";

class MemoryStorage {
  private data = new Map<string, string>();
  getItem(key: string) { return this.data.get(key) ?? null; }
  setItem(key: string, value: string) { this.data.set(key, value); }
  clear() { this.data.clear(); }
}
const storage = new MemoryStorage();
Object.assign(globalThis, { localStorage: storage, window: new EventTarget() });
const task = (overrides: Partial<Task> = {}): Task => ({
  id: "1", title: "Prepare report", description: "", projectId: "p1", assignee: "Alex", status: "To Do", priority: "Medium", dueDate: "2026-12-04", createdAt: "2026-11-01", ...overrides,
});
const now = dayjs("2026-12-01T12:00:00");

test("reminders are deduplicated even after deletion and become overdue", () => {
  storage.clear();
  reconcileNotifications([task()], now);
  reconcileNotifications([task()], now);
  assert.equal(getNotificationState().notifications.length, 1);
  assert.equal(getNotificationState().notifications[0].type, "reminder");
  updateNotifications((state) => { state.notifications = []; });
  reconcileNotifications([task()], now);
  assert.equal(getNotificationState().notifications.length, 0);
  reconcileNotifications([task()], dayjs("2026-12-05T12:00:00"));
  reconcileNotifications([task()], dayjs("2026-12-06T12:00:00"));
  assert.deepEqual(getNotificationState().notifications.map((item) => item.type), ["overdue"]);
});

test("completion, deadline changes and deletion clear stale reminders", () => {
  storage.clear();
  reconcileNotifications([task()], now);
  reconcileNotifications([task({ dueDate: "2026-12-02" })], now);
  let notices = getNotificationState().notifications;
  assert.equal(notices.length, 1);
  assert.match(notices[0].description, /02 Dec 2026/);
  reconcileNotifications([task({ dueDate: "2026-12-02", status: "Completed" })], now);
  assert.equal(getNotificationState().notifications.length, 0);
  reconcileNotifications([task({ dueDate: "2026-12-02" })], now);
  assert.equal(getNotificationState().notifications.length, 1);
  reconcileNotifications([], now);
  notices = getNotificationState().notifications;
  assert.equal(notices.length, 0);
});

test("assignment notifications target new assignees and ignore unchanged assignments", () => {
  storage.clear();
  recordTaskAssignments([], [task()]);
  recordTaskAssignments([task()], [task({ title: "Edited" })]);
  recordTaskAssignments([task()], [task({ assignee: "Sam" })]);
  const notices = getNotificationState().notifications;
  assert.equal(notices.length, 2);
  assert.equal(notices[0].recipient, "Sam");
  assert.match(notices[0].description, /Alex to Sam/);
  assert.equal(notices[1].recipient, "Alex");
});

test("reminder timing applies to the selected number of days", () => {
  storage.clear();
  updateNotifications((state) => { state.reminderDays = 1; });
  reconcileNotifications([task()], now);
  assert.equal(getNotificationState().notifications.length, 0);
  reconcileNotifications([task()], dayjs("2026-12-03T12:00:00"));
  assert.equal(getNotificationState().notifications.length, 1);
});

test("read state persists when reminders are refreshed", () => {
  storage.clear();
  reconcileNotifications([task()], now);
  updateNotifications((state) => { state.notifications[0].read = true; });
  reconcileNotifications([task({ title: "Updated report" })], now);
  const notices = getNotificationState().notifications;
  assert.equal(notices.length, 1);
  assert.equal(notices[0].read, true);
  assert.match(notices[0].description, /Updated report/);
});
