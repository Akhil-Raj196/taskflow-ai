import { Router } from "express";
import { z } from "zod";
import { database } from "../db.js";
import { requireOrigin, requireUser } from "../middleware/access.js";
import { generateDeadlineNotifications } from "../notifications.js";
import type { User } from "./auth.js";
const router=Router();router.use(requireOrigin,requireUser);
const uuid=z.uuid();
router.get("/",async(_req,res)=>{
  const user:User=res.locals.user;await generateDeadlineNotifications();
  const access=`n.recipient_id=$1 AND EXISTS (SELECT 1 FROM tasks t JOIN projects p ON p.id=t.project_id WHERE t.id=n.task_id AND ($2='admin' OR ($2='manager' AND (p.owner_id=$1 OR EXISTS (SELECT 1 FROM project_members pm WHERE pm.project_id=p.id AND pm.user_id=$1 AND pm.role='manager'))) OR (t.assignee_id=$1 AND EXISTS (SELECT 1 FROM project_members pm WHERE pm.project_id=p.id AND pm.user_id=$1))))`;
  const result=await database().query(`SELECT n.id,n.task_id AS "taskId",n.type,n.title,n.description,n.created_at AS "createdAt",n.read_at AS "readAt" FROM notifications n WHERE ${access} ORDER BY n.created_at DESC LIMIT 100`,[user.id,user.role]);
  const count=await database().query<{count:string}>(`SELECT count(*) FROM notifications n WHERE ${access} AND n.read_at IS NULL`,[user.id,user.role]);
  const settings=await database().query<{reminder_days:number}>("SELECT reminder_days FROM users WHERE id=$1",[user.id]);
  return res.json({success:true,data:result.rows,unread:Number(count.rows[0].count),reminderDays:settings.rows[0].reminder_days});
});
router.patch("/read-all",async(_req,res)=>{const user:User=res.locals.user;await database().query("UPDATE notifications SET read_at=now() WHERE recipient_id=$1 AND read_at IS NULL",[user.id]);return res.json({success:true});});
router.patch("/:notificationId/read",async(req,res)=>{
  const id=uuid.safeParse(req.params.notificationId);if(!id.success)return res.status(400).json({success:false,message:"Invalid notification ID."});const user:User=res.locals.user;
  const result=await database().query("UPDATE notifications SET read_at=COALESCE(read_at,now()) WHERE id=$1 AND recipient_id=$2",[id.data,user.id]);return result.rowCount?res.json({success:true}):res.status(404).json({success:false,message:"Notification not found."});
});
router.delete("/:notificationId",async(req,res)=>{
  const id=uuid.safeParse(req.params.notificationId);if(!id.success)return res.status(400).json({success:false,message:"Invalid notification ID."});const user:User=res.locals.user;
  const result=await database().query("DELETE FROM notifications WHERE id=$1 AND recipient_id=$2",[id.data,user.id]);return result.rowCount?res.json({success:true}):res.status(404).json({success:false,message:"Notification not found."});
});
router.put("/settings",async(req,res)=>{
  const data=z.object({reminderDays:z.union([z.literal(1),z.literal(3),z.literal(7)])}).safeParse(req.body);if(!data.success)return res.status(400).json({success:false,message:"Invalid reminder timing."});const user:User=res.locals.user;
  const client=await database().connect();
  try {
    await client.query("BEGIN");
    const current=await client.query<{reminder_days:number}>("SELECT reminder_days FROM users WHERE id=$1 FOR UPDATE",[user.id]);
    if(current.rows[0].reminder_days!==data.data.reminderDays){
      // Clear active reminders from the old window. Dismissed reminders retain their deduplication records.
      const removed=await client.query<{generated_key:string}>("DELETE FROM notifications WHERE recipient_id=$1 AND type='reminder' RETURNING generated_key",[user.id]);
      const keys=removed.rows.map((row)=>row.generated_key).filter(Boolean);
      if(keys.length)await client.query("DELETE FROM notification_dedup WHERE recipient_id=$1 AND generated_key=ANY($2::text[])",[user.id,keys]);
      await client.query("UPDATE users SET reminder_days=$1 WHERE id=$2",[data.data.reminderDays,user.id]);
    }
    await client.query("COMMIT");
  }catch(error){await client.query("ROLLBACK");throw error;}finally{client.release();}
  return res.json({success:true});
});
export default router;
