
import { useEffect, useMemo, useRef, useState } from "react";
import {
  Avatar,
  Button,
  Card,
  Input,
  Space,
  Typography,
  message,
} from "antd";
import {
  SendOutlined,
  RobotOutlined,
  UserOutlined,
  DeleteOutlined,
  BulbOutlined,
} from "@ant-design/icons";

import type {
  ChatMessage,
  ChatConversation,
} from "../types/assistant";

import {
  getConversations,
  saveConversations,
} from "../store/assistantStorage";

import { useWorkspace } from "../workspace/context";

import { requestAssistantResponse } from "../services/assistantService";

import "./Assistant.css";

const suggestions = [
  "Give me a workspace summary",
  "Show me overdue tasks",
  "Which tasks have high priority?",
  "Show team productivity",
  "Give me project progress",
];

const createConversationId = () => `conversation-${Date.now()}`;

const createMessage = (
  role: "user" | "assistant",
  content: string
): ChatMessage => ({
  id: `${Date.now()}-${Math.random()}`,
  role,
  content,
  createdAt: new Date().toISOString(),
});

export default function Assistant() {
  const { projects, tasks, members, user } = useWorkspace();
  const [conversations, setConversations] =
    useState<ChatConversation[]>(() => getConversations(user.id));

  const [activeConversationId, setActiveConversationId] =
    useState<string | null>(
      () => getConversations(user.id)[0]?.id ?? null
    );

  const [input, setInput] = useState("");
  const [sending, setSending] = useState(false);

  const messagesEndRef = useRef<HTMLDivElement>(null);

  const activeConversation = conversations.find(
    (conversation) => conversation.id === activeConversationId
  );

  const messages = useMemo(() => activeConversation?.messages ?? [], [activeConversation?.messages]);

  useEffect(() => {
    saveConversations(conversations, user.id);
  }, [conversations, user.id]);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({
      behavior: "smooth",
    });
  }, [messages]);

  const startConversation = () => {
    const conversation: ChatConversation = {
      id: createConversationId(),
      title: "New Conversation",
      messages: [],
      updatedAt: new Date().toISOString(),
    };

    setConversations((prev) => [
      conversation,
      ...prev,
    ]);

    setActiveConversationId(conversation.id);
    setInput("");
  };

  const handleSend = async (text = input) => {
    const question = text.trim();

    if (!question || sending) return;

    setSending(true);

    const userMessage = createMessage("user", question);

    let response: string;
    try {
      response = await requestAssistantResponse(question, {
        projects,
        tasks,
        members,
      });
    } catch (error) {
      message.error(error instanceof Error ? error.message : "Unable to contact the AI service.");
      setSending(false);
      return;
    }

    const assistantMessage = createMessage(
      "assistant",
      response
    );

    let conversationId = activeConversationId;

    if (!conversationId) {
      conversationId = createConversationId();
    }

    const existingConversation = conversations.find(
      (conversation) => conversation.id === conversationId
    );

    const updatedConversation: ChatConversation = {
      id: conversationId,
      title:
        existingConversation?.messages.length
          ? existingConversation.title
          : question.slice(0, 35),
      messages: [
        ...(existingConversation?.messages ?? []),
        userMessage,
        assistantMessage,
      ],
      updatedAt: new Date().toISOString(),
    };

    setConversations((prev) => [
      updatedConversation,
      ...prev.filter(
        (conversation) => conversation.id !== conversationId
      ),
    ]);

    setActiveConversationId(conversationId);
    setInput("");
    setSending(false);
  };

  const handleClearConversation = () => {
    if (!activeConversationId) return;

    setConversations((prev) =>
      prev.filter(
        (conversation) =>
          conversation.id !== activeConversationId
      )
    );

    setActiveConversationId(null);
    message.success("Conversation cleared");
  };

  const handleNewChat = () => {
    startConversation();
  };

  return (
    <div className="assistant-page">
      <div className="assistant-heading">
        <div>
          <Typography.Title level={2}>
            AI Assistant
          </Typography.Title>
          <Typography.Text type="secondary">
            Your intelligent workspace companion.
          </Typography.Text>
        </div>

        <Space>
          <Button
            icon={<DeleteOutlined />}
            onClick={handleClearConversation}
            disabled={!activeConversation}
          >
            Clear Chat
          </Button>

          <Button
            type="primary"
            onClick={handleNewChat}
          >
            New Chat
          </Button>
        </Space>
      </div>

      <div className="assistant-layout">
        <Card className="assistant-sidebar">
          <Typography.Title level={5}>
            Chat History
          </Typography.Title>

          <Button
            block
            type="dashed"
            onClick={handleNewChat}
          >
            + New Conversation
          </Button>

          <div className="assistant-history">
            {conversations.length === 0 ? (
              <Typography.Text type="secondary">
                No conversations yet.
              </Typography.Text>
            ) : (
              conversations.map((conversation) => (
                <button
                  key={conversation.id}
                  className={`assistant-history-item ${
                    activeConversationId === conversation.id
                      ? "active"
                      : ""
                  }`}
                  onClick={() =>
                    setActiveConversationId(conversation.id)
                  }
                >
                  <RobotOutlined />
                  <span>{conversation.title}</span>
                </button>
              ))
            )}
          </div>
        </Card>

        <Card className="assistant-chat-card">
          <div className="assistant-chat-header">
            <Space>
              <Avatar
                icon={<RobotOutlined />}
                style={{
                  backgroundColor: "var(--tf-primary-muted)",
                  color: "var(--tf-primary-text)",
                }}
                size="large"
              />

              <div>
                <Typography.Text strong>
                  TaskFlow AI
                </Typography.Text>
                <br />
                <Typography.Text type="secondary">
                  Workspace Assistant
                </Typography.Text>
              </div>
            </Space>

            <span className="assistant-online">
              AI assistant
            </span>
          </div>

          <div className="assistant-messages">
            {messages.length === 0 ? (
              <div className="assistant-welcome">
                <Avatar
                  icon={<RobotOutlined />}
                  size={64}
                  style={{
                    backgroundColor: "var(--tf-primary-muted)",
                    color: "var(--tf-primary-text)",
                  }}
                />

                <Typography.Title level={3}>
                  How can I help you today?
                </Typography.Title>

                <Typography.Text type="secondary">
                  Ask me about your projects, tasks and team productivity.
                </Typography.Text>

                <div className="assistant-suggestions">
                  {suggestions.map((suggestion) => (
                    <Button
                      key={suggestion}
                      icon={<BulbOutlined />}
                      onClick={() => handleSend(suggestion)}
                    >
                      {suggestion}
                    </Button>
                  ))}
                </div>
              </div>
            ) : (
              messages.map((chat) => (
                <div
                  key={chat.id}
                  className={`assistant-message ${
                    chat.role === "user"
                      ? "user-message"
                      : "bot-message"
                  }`}
                >
                  <Avatar
                    icon={
                      chat.role === "user"
                        ? <UserOutlined />
                        : <RobotOutlined />
                    }
                    style={{
                      backgroundColor:
                        chat.role === "user"
                          ? "var(--tf-info-soft)"
                          : "var(--tf-primary-muted)",
                      color:
                        chat.role === "user"
                          ? "var(--tf-info)"
                          : "var(--tf-primary-text)",
                    }}
                  />

                  <div className="assistant-message-content">
                    <Typography.Text strong>
                      {chat.role === "user"
                        ? "You"
                        : "TaskFlow AI"}
                    </Typography.Text>

                    <div className="assistant-message-text">
                      {chat.content.split("\n").map((line, index) => (
                        <div key={index}>
                          {line || "\u00A0"}
                        </div>
                      ))}
                    </div>

                    <Typography.Text
                      type="secondary"
                      className="assistant-time"
                    >
                      {new Date(chat.createdAt).toLocaleTimeString(
                        [],
                        {
                          hour: "2-digit",
                          minute: "2-digit",
                        }
                      )}
                    </Typography.Text>
                  </div>
                </div>
              ))
            )}

            <div ref={messagesEndRef} />
          </div>

          <div className="assistant-input-area">
            <Input
              size="large"
              placeholder="Ask anything about your workspace..."
              value={input}
              onChange={(event) => setInput(event.target.value)}
              onPressEnter={() => handleSend()}
              disabled={sending}
              suffix={
                <Button
                  type="primary"
                  icon={<SendOutlined />}
                  onClick={() => handleSend()}
                  disabled={!input.trim() || sending}
                />
              }
            />

            <Typography.Text
              type="secondary"
              className="assistant-disclaimer"
            >
              Workspace data is sent to the AI service to answer your question.
            </Typography.Text>
          </div>
        </Card>
      </div>
    </div>
  );
}
