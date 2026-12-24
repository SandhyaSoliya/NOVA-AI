
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import rehypeHighlight from "rehype-highlight";
import "highlight.js/styles/github.css";
import { useState, useRef, useEffect } from "react";
import "./App.css";
import { Routes, Route, Navigate } from "react-router-dom";
import Login from "./pages/Login";
import Signup from "./pages/Signup";

function parseNovaChoices(content) {
  const start = "[NOVA_CHOICES]";
  const end = "[END_CHOICES]";

  const startIndex = content.indexOf(start);
  const endIndex = content.indexOf(end);

  if (startIndex === -1 || endIndex === -1 || endIndex < startIndex) {
    return {
      text: content,
      choices: [],
    };
  }

  const choicesSection = content.slice(
    startIndex + start.length,
    endIndex
  );

  const choices = choicesSection
    .split("\n")
    .filter((line) => line.trim().startsWith("[OPTION]"))
    .map((line) => line.replace("[OPTION]", "").trim())
    .filter(Boolean);

  const text =
    content.slice(0, startIndex) +
    content.slice(endIndex + end.length);

  return {
    text: text.trim(),
    choices,
  };
}
const getAuthHeaders = () => ({
  Authorization: `Bearer ${localStorage.getItem("nova_token")}`,
});
let refreshPromise = null;

const refreshAccessToken = async () => {
  if (!refreshPromise) {
    refreshPromise = fetch(
      `${import.meta.env.VITE_API_URL}/refresh`,
      {
        method: "POST",
        credentials: "same-origin",
      }
    )
      .then(async (response) => {
        if (!response.ok) return null;

        const data = await response.json();

        localStorage.setItem(
          "nova_token",
          data.access_token
        );

        return data.access_token;
      })
      .finally(() => {
        refreshPromise = null;
      });
  }

  return refreshPromise;
};

const apiFetch = async (url, options = {}) => {
  const makeRequest = (token) =>
    fetch(url, {
      ...options,
      credentials: "same-origin",
      headers: {
        ...options.headers,
        Authorization: `Bearer ${token}`,
      },
    });

  const token = localStorage.getItem("nova_token");

  let response = await makeRequest(token);

  if (response.status === 401) {
    const newToken = await refreshAccessToken();

    if (newToken) {
      response = await makeRequest(newToken);
    }
  }

  return response;
};
function ChatApp()  {
  const [messages, setMessages] = useState([]);
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);
  const [conversations, setConversations] = useState([]);
  const [conversationId, setConversationId] = useState(null);
  const [feedback, setFeedback] = useState({});
  const user = JSON.parse(localStorage.getItem("nova_user") || "null");
const handleLogout = async () => {
  try {
    await fetch(`${import.meta.env.VITE_API_URL}/logout`, {
      method: "POST",
      credentials: "same-origin",
    });
  } catch (error) {
    console.error("Logout request failed:", error);
  } finally {
    localStorage.removeItem("nova_token");
    localStorage.removeItem("nova_user");
    window.location.replace("/login");
  }
};
  const handleInputChange = (e) => {
  setInput(e.target.value);

  e.target.style.height = "auto";
  e.target.style.height =
    Math.min(e.target.scrollHeight, 180) + "px";
};
  

  const [theme, setTheme] = useState(
    () => localStorage.getItem("nova-theme") || "light"
  );
  const [copied, setCopied] = useState("");
  const messagesEndRef = useRef(null);
  const inputRef = useRef(null);
  

  useEffect(() => {
    localStorage.setItem("nova-theme", theme);
  }, [theme]);

  useEffect(() => {
    if (!loading) {
      inputRef.current?.focus();
    }
  }, [loading, messages]);

  useEffect(() => {
    loadConversations();
  }, []);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, loading]);

const loadConversations = async () => {
  try {
    const response = await apiFetch(
      `${import.meta.env.VITE_API_URL}/conversations`,
      {
        headers: getAuthHeaders(),
      }
    );

    if (!response.ok) {
      const errorData = await response.json();
      console.log("Chat history status:", response.status);
      console.log("Chat history error:", errorData);
      throw new Error(errorData.detail || "Failed to load chats");
    }

    const data = await response.json();

    console.log("Loaded conversations:", data);

    setConversations(data);
  } catch (error) {
    console.error("Conversation loading error:", error);
  }
};

  const sendMessage = async () => {
    const text = input.trim();
    if (!text || loading) return;

    const updatedMessages = [
      ...messages,
      { role: "user", content: text },
    ];

    setMessages(updatedMessages);
    setInput("");
    setLoading(true);

    try {
      const response = await apiFetch(`${import.meta.env.VITE_API_URL}/chat`, {
  method: "POST",
  headers: {
    "Content-Type": "application/json",
    ...getAuthHeaders(),
  },
  body: JSON.stringify({
    messages: updatedMessages,
    conversation_id: conversationId,
  }),
});

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.detail || "Request failed");
      }

      setMessages([
        ...updatedMessages,
        { role: "assistant", content: data.response },
      ]);

      setConversationId(data.conversation_id);
      await loadConversations();

    } catch (error) {
      setMessages([
        ...updatedMessages,
        {
          role: "assistant",
          content: `Sorry, something went wrong: ${error.message}`,
        },
      ]);
    } finally {
      setLoading(false);
    }
  };

const regenerateResponse = async () => {
  if (loading || messages.length === 0) return;

  // Find the most recent user message
  const lastUserIndex = messages
    .map((msg) => msg.role)
    .lastIndexOf("user");

  if (lastUserIndex === -1) return;

  // Keep conversation history up to the user's last question
  const previousMessages = messages.slice(0, lastUserIndex + 1);

  setMessages(previousMessages);
  setLoading(true);

  try {
   const response = await fetch(`${import.meta.env.VITE_API_URL}/chat`, {
  method: "POST",
  headers: {
    "Content-Type": "application/json",
    ...getAuthHeaders(),
  },
  body: JSON.stringify({
    messages: previousMessages,
    conversation_id: conversationId,
  }),
});

    const data = await response.json();

    if (!response.ok) {
      throw new Error(data.detail || "Regeneration failed");
    }

    setMessages([
      ...previousMessages,
      { role: "assistant", content: data.response },
    ]);

    setConversationId(data.conversation_id);
    await loadConversations();

  } catch (error) {
    setMessages([
      ...previousMessages,
      {
        role: "assistant",
        content: `Unable to regenerate response: ${error.message}`,
      },
    ]);
  } finally {
    setLoading(false);
    setFeedback({});
  }
};


  const newChat = () => {
    if (loading) return;
    setMessages([]);
    setConversationId(null);
    setInput("");
    if (inputRef.current) {
      inputRef.current.style.height = "auto";
    }
    inputRef.current?.focus();
  };

const openConversation = async (id) => {
  if (loading) return;

  try {
    const response = await apiFetch(
      `${import.meta.env.VITE_API_URL}/conversations/${id}`,
      {
        headers: getAuthHeaders(),
      }
    );

    if (!response.ok) {
      const errorData = await response.json();
      console.log("Conversation error:", response.status, errorData);
      throw new Error(errorData.detail || "Unable to open conversation");
    }

    const data = await response.json();
    setMessages(data.messages || []);
    setConversationId(data.id);
  } catch (error) {
    alert(error.message);
  }
};

  const deleteConversation = async (id) => {
    if (loading) return;

    if (!window.confirm("Are you sure you want to delete this chat?")) {
      return;
    }

    try {
    const response = await apiFetch(
  `${import.meta.env.VITE_API_URL}/conversations/${id}`,
  {
    method: "DELETE",
    headers: getAuthHeaders(),
  }
);

      if (!response.ok) throw new Error("Unable to delete conversation");

      if (conversationId === id) {
        setMessages([]);
        setConversationId(null);
      }

      await loadConversations();
    } catch (error) {
      alert(error.message);
    }
  };

const handleCopy = async (text, copyKey) => {
  try {
    await navigator.clipboard.writeText(text);
    setCopied(copyKey);

    setTimeout(() => {
      setCopied((current) =>
        current === copyKey ? "" : current
      );
    }, 1800);
  } catch (error) {
    console.error("Copy failed:", error);
  }
};

  const themes = [
    { value: "light", label: "Light", icon: "☀" },
    { value: "midnight", label: "Midnight", icon: "☾" },
    { value: "ocean", label: "Ocean", icon: "◈" },
    { value: "forest", label: "Forest", icon: "♧" },
  ];

  return (
    <div className="nova-app" data-theme={theme}>
      <aside
           id="nova-sidebar"
           className={`sidebar ${sidebarOpen ? "sidebar-open" : ""}`}
         >
         <button
             type="button"
             className="mobile-sidebar-close"
             onClick={() => setSidebarOpen(false)}
             aria-label="Close sidebar"
           >
             ✕
           </button>
        <div className="brand">
          <span className="brand-icon">✦</span>
          <span>NOVA AI</span>
        </div>

        <button
            className="new-chat-btn"
            onClick={() => {
              if (loading) return;
              newChat();
              setSidebarOpen(false);
            }}
          >
            <span>＋</span> New Chat
          </button>

        <div className="sidebar-label">YOUR ASSISTANT</div>

        <div className="assistant-status">
          <span className="status-dot"></span>
          Groq AI Connected
        </div>

        <div className="sidebar-label history-heading">
          CHAT HISTORY
        </div>

        <div className="chat-history">
          {conversations.length === 0 ? (
            <p className="empty-history">No saved conversations yet</p>
          ) : (
            conversations.map((chat) => (
              <div
                className={`history-item ${
                  conversationId === chat.id ? "active" : ""
                }`}
                key={chat.id}
              >
                <button
                  className="history-title"
                  onClick={() => {openConversation(chat.id); setSidebarOpen(false);}}
                  title={chat.title}
                  disabled={loading}
                >
                  <span className="history-chat-icon">◷</span>
                  {chat.title}
                </button>

                <button
                  className="delete-chat-btn"
                  onClick={() => deleteConversation(chat.id)}
                  disabled={loading}
                  aria-label={`Delete ${chat.title}`}
                  title="Delete conversation"
                >
                  <span>×</span>
                </button>
              </div>
            ))
          )}
        </div>

        <div className="sidebar-bottom">
            <div className="profile">
              <div className="avatar">
                {user?.name?.charAt(0).toUpperCase() || "U"}
              </div>
          
              <div className="profile-info">
                <strong>{user?.name || "User"}</strong>
                <small>{user?.email || "NOVA AI User"}</small>
              </div>
              </div>
          
            <button className="logout-btn" onClick={handleLogout}>
              <span>↪</span>
              Logout
            </button>
          </div>
      </aside>

      <main className="main-panel">
        <header className="topbar">
               <button
                 className="mobile-menu-btn"
                 onClick={() => setSidebarOpen(!sidebarOpen)}
                 aria-label={sidebarOpen ? "Close menu" : "Open menu"}
                 aria-expanded={sidebarOpen}
                 aria-controls="nova-sidebar"
                 type="button"
               >
                 {sidebarOpen ? "✕" : "☰"}
               </button>
             
               <div className="topbar-title">
            <h2>NOVA AI</h2>
            <span>Your intelligent assistant</span>
          </div>

          <div className="topbar-actions">
            <label className="theme-label" htmlFor="theme-select">
              Appearance
            </label>

            <select
              id="theme-select"
              className="theme-select"
              value={theme}
              onChange={(e) => setTheme(e.target.value)}
              aria-label="Choose interface theme"
            >
              {themes.map((item) => (
                <option key={item.value} value={item.value}>
                  {item.icon} {item.label}
                </option>
              ))}
            </select>

            <div className="model-badge">
              <span className="status-dot"></span>
              Powered by Groq
            </div>
          </div>
        </header>

        <section className="chat-content">
          {messages.length === 0 ? (
            <div className="welcome-screen">
              <div className="welcome-icon">✦</div>
              <p className="welcome-small">WELCOME TO NOVA</p>
              <h1>
                What can I help you
                <br />
                <span>with today?</span>
              </h1>
              <p className="welcome-description">
                Ask questions, explore ideas, or learn something new.
              </p>
            </div>
          ) : (
            <div className="message-list">
              {messages.map((msg, index) => (
                <div
                  className={`message-row ${msg.role}`}
                  key={index}
                >
                  <div className="message-avatar">
                    {msg.role === "user" ? "Y" : "✦"}
                  </div>

                  <div className="message-body">
                    <div className="message-name">
                      {msg.role === "user" ? "You" : "NOVA"}
                    </div>

                    <div className="message-text">
                      <ReactMarkdown
                        remarkPlugins={[remarkGfm]}
                        rehypePlugins={[rehypeHighlight]}
                        components={{
                         pre: ({ children }) => {
                             const codeElement = children?.props                              ;

                             const extractText = (node) => {
                               if (typeof node === "string" || typeof node === "number") {
                                 return String(node);
                                                           }

                               if (Array.isArray(node)) {
                                 return node.map(extractText).join("");
                                                           }

                               if (node?.props?.children !== undefined) {
                                 return extractText(node.props.children);
                                                           }

                               return "";
                             }                              ;

                             const code = extractText(codeElement?.children).replace(/\n$/, "")                              ;
                             const copyKey = `code-${code}`;
                             const language =
                               codeElement?.className?.replace("language-", "") || "Code"                              ;

                             return (
                               <div className="code-block-wrapper">
                                 <div className="code-toolbar">
                                   <span>{language}</span                              >

                                   <button onClick={() => handleCopy(code, copyKey)}>
                                      {copied === copyKey ? "✓ Copied!" : "Copy code"}
                                      </button>
                                 </div                              >

                                 <pre>{children}</pre>
                               </div>
                             );
                           },
                        }}
                      >
                        {parseNovaChoices(msg.content).text}
                      </ReactMarkdown>

                         {parseNovaChoices(msg.content).choices.length > 0 && (
                           <div className="nova-choices">
                             {parseNovaChoices(msg.content).choices.map((choice, choiceIndex) => (
                               <button
                                 key={choiceIndex}
                                 className="nova-choice-button"
                                 onClick={() => setInput(choice)}
                                 disabled={loading}
                               >
                                 {choice}
                               </button>
                             ))}
                           </div>
                         )}

                    </div>

                    
                      {msg.role === "assistant" && (
                        <div className="response-toolbar">
                          <button
                            className="response-action"
                            onClick={() => handleCopy(msg.content, `message-${index}`)}
                          >
                            {copied === `message-${index}`
                              ? "✓ Copied!"
                              : "Copy response"}
                          </button>
                      
                          {index === messages.length - 1 && (
                            <>
                              <button
                                className="response-action"
                                onClick={regenerateResponse}
                                disabled={loading}
                                title="Regenerate response"
                              >
                                ↻ Regenerate
                              </button>
                      
                              <button
                                className={`response-action ${
                                  feedback[index] === "like" ? "selected" : ""
                                }`}
                                onClick={() =>
                                  setFeedback((old) => ({ ...old, [index]: "like" }))
                                }
                                title="Helpful"
                              >
                                👍
                              </button>
                      
                              <button
                                className={`response-action ${
                                  feedback[index] === "dislike" ? "selected" : ""
                                }`}
                                onClick={() =>
                                  setFeedback((old) => ({ ...old, [index]: "dislike" }))
                                }
                                title="Not helpful"
                              >
                                👎
                              </button>
                            </>
                          )}
                        </div>
                      )}
                   
                  </div>
                </div>
              ))}
            </div>
          )}

          {loading && (
            <div className="typing">
              <span></span>
              <span></span>
              <span></span>
              <small>NOVA is thinking...</small>
            </div>
          )}

          <div ref={messagesEndRef} />
        </section>

        <footer className="chat-footer">
          <div className="input-box">
            <textarea
                ref={inputRef}
                autoFocus
                value={input}
                onChange={(e) => {
                  setInput(e.target.value);
              
                  e.target.style.height = "auto";
                  e.target.style.height =
                    Math.min(e.target.scrollHeight, 180) + "px";
                }}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && !e.shiftKey) {
                    e.preventDefault();
                    sendMessage();
                  }
                }}
                placeholder="Message NOVA AI..."
                rows={1}
                disabled={loading}
/>

            <button
              className="send-btn"
              onClick={sendMessage}
              disabled={!input.trim() || loading}
              aria-label="Send message"
              title="Send message"
            >
              ↑
            </button>
          </div>

          <p className="footer-note">
            NOVA AI can make mistakes. Verify important information.
          </p>
        </footer>
      </main>
    </div>
  );
}

function App() {
  const token = localStorage.getItem("nova_token");

  return (
    <Routes>
      <Route
        path="/login"
        element={token ? <Navigate to="/" replace /> : <Login />}
      />

      <Route
        path="/signup"
        element={token ? <Navigate to="/" replace /> : <Signup />}
      />

      <Route
        path="/"
        element={token ? <ChatApp /> : <Navigate to="/login" replace />}
      />

      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}

export default App;
