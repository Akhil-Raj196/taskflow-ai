import { randomUUID } from "node:crypto";
import { database } from "./db.js";

/** Generate one reminder per recipient, task, due date and configured period. */
export async function generateDeadlineNotifications(): Promise<void> {
  const client=await database().connect();
  try {
    await client.query("BEGIN");
    await client.query(`DELETE FROM notifications n USING tasks t WHERE n.task_id=t.id AND n.type='reminder' AND (t.status='Completed' OR t.due_date < CURRENT_DATE)`);
    const eligible=await client.query<{task_id:string;recipient_id:string;title:string;due_date:string;kind:"reminder"|"overdue";days:number;key:string}>(`
      SELECT t.id AS task_id,u.id AS recipient_id,t.title,t.due_date::text,u.reminder_days AS days,
        CASE WHEN t.due_date<CURRENT_DATE THEN 'overdue' ELSE 'reminder' END AS kind,
        t.id::text || ':' || t.due_date::text || ':' || CASE WHEN t.due_date<CURRENT_DATE THEN 'overdue' ELSE 'reminder:' || u.reminder_days::text END AS key
      FROM tasks t JOIN users u ON u.id=t.assignee_id JOIN projects p ON p.id=t.project_id
      WHERE (u.role='admin' OR (u.role='manager' AND p.owner_id=u.id) OR EXISTS (SELECT 1 FROM project_members pm WHERE pm.project_id=p.id AND pm.user_id=u.id)) AND t.status<>'Completed' AND t.due_date IS NOT NULL AND t.due_date<=CURRENT_DATE+u.reminder_days
    `);
    for(const row of eligible.rows){
      const inserted=await client.query("INSERT INTO notification_dedup(recipient_id,task_id,generated_key) VALUES($1,$2,$3) ON CONFLICT DO NOTHING RETURNING 1",[row.recipient_id,row.task_id,row.key]);
      if(!inserted.rowCount)continue;
      const title=row.kind==="overdue"?"Task overdue":"Task due soon";
      const description=row.kind==="overdue"?`“${row.title}” was due ${row.due_date}.`:`“${row.title}” is due ${row.due_date}.`;
      await client.query("INSERT INTO notifications(id,recipient_id,task_id,type,title,description,generated_key) VALUES($1,$2,$3,$4,$5,$6,$7)",[randomUUID(),row.recipient_id,row.task_id,row.kind,title,description,row.key]);
    }
    await client.query("COMMIT");
  }catch(error){await client.query("ROLLBACK");throw error;}finally{client.release();}
}
