# ✨ NOVA AI – AI-Powered Chatbot

NOVA AI is a full-stack AI chatbot application that provides intelligent responses through a modern and interactive chat interface.

## 🚀 Features

- AI-powered conversations using Groq API
- User registration and login
- Secure password hashing and JWT authentication
- Persistent chat history using MongoDB
- Multiple chat conversations
- Markdown and code syntax formatting
- Copy, regenerate, and feedback options
- Multiple UI themes
- Responsive React interface

## 🛠️ Tech Stack

| Technology | Purpose |
|---|---|
| React.js | Frontend |
| Vite | Frontend development |
| Python | Backend |
| FastAPI | REST API |
| MongoDB | Database |
| Groq API | AI responses |
| JWT | Authentication |

## 📁 Project Structure

```text
NOVA-AI/
├── backend/
│   ├── main.py
│   └── requirements.txt
├── frontend-react/
│   ├── src/
│   └── package.json
└── .gitignore
```

## ⚙️ Setup

Clone the repository:

```bash
git clone https://github.com/SandhyaSoliya/NOVA-AI.git
cd NOVA-AI
```

Configure the backend environment variables in `backend/.env` using the required API keys and database settings.

Install backend dependencies:

```bash
cd backend
pip install -r requirements.txt
```

Run the backend:

```bash
uvicorn main:app --reload
```

Install frontend dependencies in another terminal:

```bash
cd frontend-react
npm install
npm run dev
```

## 🔐 Security

API keys and sensitive environment variables should be stored in local environment files and never committed to GitHub.

## 👩‍💻 Developer

**Sandhya Soliya**

B.Tech | Full Stack Development | AI Application Development