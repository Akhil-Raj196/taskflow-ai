export type NotificationType = "reminder" | "overdue" | "assignment";

export interface TaskNotification {
  id: string;
  type: NotificationType;
  taskId: string;
  title: string;
  description: string;
  recipient: string;
  createdAt: string;
  read: boolean;
}

export interface NotificationState {
  notifications: TaskNotification[];
  // Retain generated keys after deletion so dismissed reminders do not reappear.
  generated: string[];
  taskDates: Record<string, string>;
  reminderDays: number;
}
