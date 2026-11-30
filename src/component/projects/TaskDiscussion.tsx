import { useCallback, useEffect, useState } from "react";
import { Button, Empty, Input, List, Modal, Popconfirm, Space, Spin, Typography, message } from "antd";
import { DeleteOutlined, EditOutlined, SendOutlined } from "@ant-design/icons";
import dayjs from "dayjs";
import { apiRequest } from "../../services/api";
import { useWorkspace, WORKSPACE_EVENT } from "../../workspace/context";
import type { Task } from "../../types/task";

interface Comment {id:string;body:string;authorId:string;authorName:string;createdAt:string;updatedAt:string}
interface Props {task:Task;onClose:()=>void}

export default function TaskDiscussion({task,onClose}:Props) {
  const {user}=useWorkspace();
  const [comments,setComments]=useState<Comment[]>([]);const [body,setBody]=useState("");
  const [editing,setEditing]=useState<string|null>(null);const [loading,setLoading]=useState(true);const [saving,setSaving]=useState(false);
  const load=useCallback(async()=>{
    try{const result=await apiRequest<{success:true;data:Comment[]}>(`/tasks/${encodeURIComponent(task.id)}/comments`);setComments(result.data);}
    catch(error){message.error(error instanceof Error?error.message:"Unable to load comments.");}
    finally{setLoading(false);}
  },[task.id]);
  useEffect(()=>{
    void Promise.resolve().then(load);
    const onEvent=(event:Event)=>{const detail=(event as CustomEvent<{type:string;taskId?:string}>).detail;if(detail?.type==="comment.changed"&&detail.taskId===task.id)void load();};
    window.addEventListener(WORKSPACE_EVENT,onEvent);return()=>window.removeEventListener(WORKSPACE_EVENT,onEvent);
  },[load,task.id]);
  const submit=async()=>{
    const value=body.trim();if(!value){message.warning("Enter a comment.");return;}
    setSaving(true);try{
      await apiRequest(`/tasks/${encodeURIComponent(task.id)}/comments${editing?`/${encodeURIComponent(editing)}`:""}`,{method:editing?"PUT":"POST",body:{body:value}});
      setBody("");setEditing(null);await load();message.success(editing?"Comment updated.":"Comment added.");
    }catch(error){message.error(error instanceof Error?error.message:"Unable to save comment.");}finally{setSaving(false);}
  };
  const remove=async(id:string)=>{try{await apiRequest(`/tasks/${encodeURIComponent(task.id)}/comments/${encodeURIComponent(id)}`,{method:"DELETE"});await load();message.success("Comment deleted.");}catch(error){message.error(error instanceof Error?error.message:"Unable to delete comment.");}};
  return <Modal title={`Discussion · ${task.title}`} open onCancel={onClose} footer={null} destroyOnHidden>
    {loading?<Spin />:comments.length===0?<Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="No comments yet"/>:<List dataSource={comments} renderItem={(item)=><List.Item actions={item.authorId===user.id?[
      <Button key="edit" type="text" aria-label="Edit comment" icon={<EditOutlined/>} onClick={()=>{setEditing(item.id);setBody(item.body);}}/>,
      <Popconfirm key="delete" title="Delete this comment?" onConfirm={()=>remove(item.id)}><Button type="text" danger aria-label="Delete comment" icon={<DeleteOutlined/>}/></Popconfirm>,
    ]:[]}><List.Item.Meta title={<Space wrap><Typography.Text strong>{item.authorName}</Typography.Text><Typography.Text type="secondary">{dayjs(item.createdAt).format("DD MMM YYYY, HH:mm")}</Typography.Text></Space>} description={<Typography.Paragraph style={{whiteSpace:"pre-wrap",margin:0}}>{item.body}</Typography.Paragraph>}/></List.Item>}/>}
    <Space orientation="vertical" style={{width:"100%",marginTop:16}}><Input.TextArea value={body} onChange={(event)=>setBody(event.target.value)} rows={3} maxLength={5000} placeholder="Write a comment..."/><Space><Button type="primary" icon={<SendOutlined/>} loading={saving} onClick={()=>void submit()}>{editing?"Save comment":"Post comment"}</Button>{editing&&<Button onClick={()=>{setEditing(null);setBody("");}}>Cancel</Button>}</Space></Space>
  </Modal>;
}
