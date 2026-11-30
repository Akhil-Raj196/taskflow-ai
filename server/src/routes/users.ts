import { Router } from "express";
import { z } from "zod";
import { database } from "../db.js";
import { requireOrigin, requireUser } from "../middleware/access.js";
import type { User } from "./auth.js";
const router=Router();router.use(requireOrigin,requireUser);
const uuid=z.uuid();
router.get("/",async(req,res)=>{
  const user:User=res.locals.user;if(user.role!=="admin")return res.status(403).json({success:false,message:"Only administrators can manage users."});
  const paging=z.object({limit:z.coerce.number().int().min(1).max(100).default(50),offset:z.coerce.number().int().min(0).default(0)}).safeParse(req.query);
  if(!paging.success)return res.status(400).json({success:false,message:"Invalid pagination."});
  const result=await database().query('SELECT id,name,email,role,avatar_url AS "avatarUrl",created_at AS "createdAt" FROM users ORDER BY created_at DESC,id LIMIT $1 OFFSET $2',[paging.data.limit,paging.data.offset]);return res.json({success:true,data:result.rows,pagination:paging.data});
});
router.patch("/:userId/role",async(req,res)=>{
  const user:User=res.locals.user;if(user.role!=="admin")return res.status(403).json({success:false,message:"Only administrators can manage users."});
  const id=uuid.safeParse(req.params.userId),data=z.object({role:z.enum(["admin","manager","member"])}).safeParse(req.body);
  if(!id.success||!data.success)return res.status(400).json({success:false,message:"Invalid role."});
  if(id.data===user.id)return res.status(400).json({success:false,message:"You cannot change your own role."});
  const result=await database().query("UPDATE users SET role=$2,updated_at=now() WHERE id=$1",[id.data,data.data.role]);return result.rowCount?res.json({success:true}):res.status(404).json({success:false,message:"User not found."});
});
export default router;
