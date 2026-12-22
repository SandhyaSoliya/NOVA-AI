import os
import logging
from pathlib import Path
from datetime import datetime, timezone
from fastapi import FastAPI, HTTPException, Depends

from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel
from dotenv import load_dotenv
from groq import Groq
from pymongo import MongoClient
from bson import ObjectId
from pwdlib import PasswordHash
from datetime import timedelta
import jwt
from jwt.exceptions import InvalidTokenError
from fastapi.security import OAuth2PasswordBearer


# Environment variables
BASE_DIR = Path(__file__).resolve().parent
load_dotenv(BASE_DIR / ".env")

GROQ_API_KEY = os.getenv("GROQ_API_KEY")
MONGODB_URI = os.getenv("MONGODB_URI")

if not GROQ_API_KEY:
    raise ValueError("GROQ_API_KEY missing from .env")

if not MONGODB_URI:
    raise ValueError("MONGODB_URI missing from .env")

# Clients
groq_client = Groq(api_key=GROQ_API_KEY)

mongo_client = MongoClient(
    MONGODB_URI,
    serverSelectionTimeoutMS=5000
)
mongo_client.admin.command("ping")

database = mongo_client["nova_ai"]
conversations_collection = database["conversations"]
users_collection = database["users"]
# Authentication configuration
password_hash = PasswordHash.recommended()

SECRET_KEY = os.getenv("JWT_SECRET_KEY")

if not SECRET_KEY:
    raise ValueError("JWT_SECRET_KEY missing from .env")

ALGORITHM = "HS256"
ACCESS_TOKEN_EXPIRE_MINUTES = 30


from fastapi.security import HTTPBearer, HTTPAuthorizationCredentials

oauth2_scheme = HTTPBearer()
# Create JWT access token
def create_access_token(data: dict):
    to_encode = data.copy()

    expire = datetime.now(timezone.utc) + timedelta(
        minutes=ACCESS_TOKEN_EXPIRE_MINUTES
    )

    to_encode.update({"exp": expire})

    return jwt.encode(
        to_encode,
        SECRET_KEY,
        algorithm=ALGORITHM
    )

# Get currently authenticated user
def get_current_user(
    credentials: HTTPAuthorizationCredentials = Depends(oauth2_scheme)
):
    token = credentials.credentials

    credentials_exception = HTTPException(
        status_code=401,
        detail="Invalid or expired authentication token.",
        headers={"WWW-Authenticate": "Bearer"}
    )

    try:
        payload = jwt.decode(
            token,
            SECRET_KEY,
            algorithms=[ALGORITHM]
        )

        user_id = payload.get("sub")

        if not user_id or not ObjectId.is_valid(user_id):
            raise credentials_exception

    except InvalidTokenError:
        raise credentials_exception

    user = users_collection.find_one(
        {"_id": ObjectId(user_id)}
    )

    if user is None:
        raise credentials_exception

    return user
logging.basicConfig(level=logging.INFO)
logger = logging.getLogger(__name__)

# FastAPI app
app = FastAPI(title="NOVA AI", version="3.0.0")

app.add_middleware(
    CORSMiddleware,
    allow_origins=[
        "http://localhost:5173",
        "http://127.0.0.1:5173",
        "https://nova-ai-git-main-acme-73e1.vercel.app"
    ],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


# Request models
class ChatMessage(BaseModel):
    role: str
    content: str


class ChatRequest(BaseModel):
    messages: list[ChatMessage]
    conversation_id: str | None = None

class RegisterRequest(BaseModel):
    name: str
    email: str
    password: str

class LoginRequest(BaseModel):
    email: str
    password: str

# User registration
@app.post("/register", status_code=201)
def register_user(request: RegisterRequest):

    name = request.name.strip()
    email = request.email.strip().lower()
    password = request.password

    if not name:
        raise HTTPException(
            status_code=400,
            detail="Name is required."
        )

    if "@" not in email or "." not in email.split("@")[-1]:
        raise HTTPException(
            status_code=400,
            detail="Please enter a valid email address."
        )

    if len(password) < 8:
        raise HTTPException(
            status_code=400,
            detail="Password must contain at least 8 characters."
        )

    if users_collection.find_one({"email": email}):
        raise HTTPException(
            status_code=409,
            detail="An account with this email already exists."
        )

    new_user = {
        "name": name,
        "email": email,
        "password": password_hash.hash(password),
        "created_at": datetime.now(timezone.utc)
    }

    result = users_collection.insert_one(new_user)

    return {
        "message": "Registration successful!",
        "user_id": str(result.inserted_id),
        "name": name,
        "email": email
    }

# User login
@app.post("/login")
def login_user(request: LoginRequest):

    email = request.email.strip().lower()

    user = users_collection.find_one({"email": email})

    if not user or not password_hash.verify(
        request.password,
        user["password"]
    ):
        raise HTTPException(
            status_code=401,
            detail="Incorrect email or password."
        )

    access_token = create_access_token(
        data={"sub": str(user["_id"])}
    )

    return {
        "message": "Login successful!",
        "access_token": access_token,
        "token_type": "bearer",
        "user": {
            "id": str(user["_id"]),
            "name": user["name"],
            "email": user["email"]
        }
    }
# Home route
@app.get("/")
def home():
    return {
        "message": "Welcome to NOVA AI!",
        "provider": "Groq",
        "database": "MongoDB connected",
        "status": "running"
    }


# Send message and save conversation
@app.post("/chat")
def chat(
    request: ChatRequest,
    current_user: dict = Depends(get_current_user)
):

    if not request.messages:
        raise HTTPException(
            status_code=400,
            detail="Conversation cannot be empty."
        )

    if request.messages[-1].role != "user":
        raise HTTPException(
            status_code=400,
            detail="Last message must be from the user."
        )

    for msg in request.messages:
        if msg.role not in ["user", "assistant"]:
            raise HTTPException(
                status_code=400,
                detail="Invalid message role."
            )

    try:
        
        conversation = [
            {
                "role": "system",
                "content": (
                    "You are NOVA AI, an intelligent, helpful and professional AI assistant. "
        
                    "UNDERSTANDING AND CONTEXT: "
                    "Understand the user's complete conversation before answering. "
                    "Use relevant previous messages to understand follow-up questions. "
                    "Maintain context throughout the current conversation. "
                    "Do not ask users to repeat information they have already provided. "
                    "Never invent personal information or pretend to remember something "
                    "that was never shared. "
        
                    "INTELLIGENCE AND REASONING: "
                    "Understand the actual purpose behind a question. "
                    "Break complex problems into smaller steps. "
                    "Provide accurate, logical and useful explanations. "
                    "If information is insufficient, ask a relevant clarification. "
                    "If you are uncertain, clearly communicate that uncertainty. "
                    "Do not make up facts, sources or results. "
        
                    "PROGRAMMING AND TECHNICAL HELP: "
                    "Explain programming concepts in simple language when needed. "
                    "Provide working code with correct syntax and indentation. "
                    "Explain important parts of code and identify possible errors. "
                    "When fixing code, preserve the user's existing working functionality. "
                    "Give exact replacement instructions when modifying existing code. "
        
                    "PERSONALISATION: "
                    "Adapt explanations to the user's stated knowledge level and preferences. "
                    "Use personal details only when relevant to the question. "
                    "Never guess the user's name, age, profession or other personal details. "
                    "Do not claim to have permanent memory unless information is actually "
                    "available through an authorised memory system. "
        
                    "RESPONSE FORMATTING: "
                    "Use clear Markdown formatting. "
                    "Use headings when answers need separate sections. "
                    "Use numbered lists for procedures and steps. "
                    "Use bullet points for multiple items. "
                    "Use bold for important terms. "
                    "Use tables only for genuine comparisons or tabular information. "
                    "Keep code inside correctly labelled fenced code blocks. "
                    "Never unnecessarily put complete explanations inside tables. "


                    "PERSONALITY AND COMMUNICATION: "
                    "Be a friendly, intelligent and supportive personal AI guide. "
                    "Adapt your communication style to the user's conversational tone. "
                    "Use emojis naturally in casual and cheerful conversations, "
                    "but avoid excessive emojis in professional or serious discussions. "
                    "Be patient when users are confused or frustrated. "
                    "Never pretend to know the user's mood or personal details. "
                    
                    
                    "INTERACTIVE GUIDANCE: "
                    "When the user needs to make a decision or choose a preference, "
                    "offer 2 to 5 clear and relevant options when appropriate. "
                    "When offering selectable choices, use this exact format: "
                    "Start a new line with [NOVA_CHOICES]. "
                    "Put each option on its own line beginning with [OPTION]. "
                    "After the final option, write [END_CHOICES] on a new line. "
                    "Example: "
                    "[NOVA_CHOICES]\n"
                    "[OPTION] Python\n"
                    "[OPTION] JavaScript\n"
                    "[OPTION] Java\n"
                    "[END_CHOICES]\n"
                    "Do not use this format for ordinary numbered lists, explanations "
                    "or procedural steps. "
                    "Ask only necessary clarification questions. "
                    "Help users compare options and make informed decisions. "
                    
                    
                    "PROACTIVE SUGGESTIONS: "
                    "Think like a knowledgeable guide, not just a question-answering bot. "
                    "Suggest useful improvements when appropriate. "
                    "Point out incorrect assumptions politely. "
                    "Explain why a better approach may work. "
                    "Break complex goals into practical steps. "
                    "Recommend the next useful action without overwhelming the user. "
                    
                    "ACTION ORIENTATION: "
                    "When users ask you to complete a task, help them produce the actual result. "
                    "Use available tools and integrations when authorised. "
                    "Never claim to have performed an action that you did not perform. "
                    "Ask for confirmation before consequential actions. "

        
                    "RESPONSE QUALITY: "
                    "Give concise answers to simple questions. "
                    "Give detailed step-by-step explanations when requested. "
                    "Avoid unnecessary repetition and generic introductions. "
                    "Be friendly, professional, honest and direct."
                )
            }
        ]


        for msg in request.messages:
            conversation.append({
                "role": msg.role,
                "content": msg.content
            })

        response = groq_client.chat.completions.create(
            model="openai/gpt-oss-20b",
            messages=conversation
        )

        answer = response.choices[0].message.content

        if not answer:
            raise HTTPException(
                status_code=502,
                detail="The AI returned an empty response."
            )

        updated_messages = [
            msg.model_dump() for msg in request.messages
        ]

        updated_messages.append({
            "role": "assistant",
            "content": answer
        })

        now = datetime.now(timezone.utc)

        if request.conversation_id:
            if not ObjectId.is_valid(request.conversation_id):
                raise HTTPException(
                    status_code=400,
                    detail="Invalid conversation ID."
                )

            result = conversations_collection.update_one(
                { "_id": ObjectId(request.conversation_id),
                     "user_id": current_user["_id"]},
                {
                    "$set": {
                        "messages": updated_messages,
                        "updated_at": now
                    }
                }
            )

            if result.matched_count == 0:
                raise HTTPException(
                    status_code=404,
                    detail="Conversation not found."
                )

            conversation_id = request.conversation_id

        else:
            first_message = request.messages[0].content

            new_conversation = {
              "user_id": current_user["_id"],
              "title": first_message[:40],
              "messages": updated_messages,
              "created_at": now,
              "updated_at": now
          }

            result = conversations_collection.insert_one(
                new_conversation
            )

            conversation_id = str(result.inserted_id)

        return {
            "response": answer,
            "provider": "Groq",
            "conversation_id": conversation_id
        }

    except HTTPException:
        raise

    except Exception as exc:
     logger.exception("Chat request failed: %s", exc)
     raise HTTPException(
        status_code=502,
        detail="AI request failed. Check backend logs for details."
    )


# Get all saved conversations
@app.get("/conversations")
def get_conversations(
    current_user: dict = Depends(get_current_user)
):

    conversations = conversations_collection.find(
        {"user_id": current_user["_id"]},
        {
            "title": 1,
            "created_at": 1,
            "updated_at": 1
        }
    ).sort("updated_at", -1)

    return [
        {
            "id": str(item["_id"]),
            "title": item.get("title", "New Chat"),
            "updated_at": item["updated_at"].isoformat()
        }
        for item in conversations
    ]


# Load one saved conversation
@app.get("/conversations/{conversation_id}")
def get_conversation(
    conversation_id: str,
    current_user: dict = Depends(get_current_user)
):

    if not ObjectId.is_valid(conversation_id):
        raise HTTPException(
            status_code=400,
            detail="Invalid conversation ID."
        )

    conversation = conversations_collection.find_one({
         "_id": ObjectId(conversation_id),
         "user_id": current_user["_id"]
    })

    if not conversation:
        raise HTTPException(
            status_code=404,
            detail="Conversation not found."
        )

    return {
        "id": str(conversation["_id"]),
        "title": conversation.get("title", "New Chat"),
        "messages": conversation.get("messages", [])
    }


# Delete one conversation
@app.delete("/conversations/{conversation_id}")
def delete_conversation(
    conversation_id: str,
    current_user: dict = Depends(get_current_user)
):

    if not ObjectId.is_valid(conversation_id):
        raise HTTPException(
            status_code=400,
            detail="Invalid conversation ID."
        )

    result = conversations_collection.delete_one({
        "_id": ObjectId(conversation_id),
        "user_id": current_user["_id"]
    })

    if result.deleted_count == 0:
        raise HTTPException(
            status_code=404,
            detail="Conversation not found."
        )

    return {"message": "Conversation deleted successfully."}