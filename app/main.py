import os
import random
from datetime import timedelta
from fastapi import FastAPI, Depends, HTTPException, status, WebSocket, WebSocketDisconnect, Query
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles
from sqlalchemy.orm import Session

from app import models, schemas, crud, auth, database
from app.websocket import manager as ws_manager

# Criação das tabelas no banco de dados
models.Base.metadata.create_all(bind=database.engine)

app = FastAPI(
    title="API de Gerenciamento de Salas com WebSockets",
    description="Sistema distribuído e concorrente de controle de salas em tempo real.",
    version="1.0.0"
)

# Configuração de CORS para permitir conexões de múltiplos clients
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# ==================== ROTAS DE AUTENTICAÇÃO ====================

@app.post("/api/auth/register", response_model=schemas.UserResponse, status_code=status.HTTP_201_CREATED)
def register(user: schemas.UserCreate, db: Session = Depends(database.get_db)):
    db_user = crud.get_user_by_username(db, username=user.username)
    if db_user:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Nome de usuário já cadastrado. Tente outro."
        )
    return crud.create_user(db=db, user=user)

@app.post("/api/auth/login", response_model=schemas.Token)
def login(user: schemas.UserLogin, db: Session = Depends(database.get_db)):
    db_user = crud.get_user_by_username(db, username=user.username)
    if not db_user or not auth.verify_password(user.password, db_user.hashed_password):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Nome de usuário ou senha incorretos."
        )
    
    access_token_expires = timedelta(minutes=auth.settings.ACCESS_TOKEN_EXPIRE_MINUTES)
    access_token = auth.create_access_token(
        data={"sub": db_user.username}, expires_delta=access_token_expires
    )
    return {"access_token": access_token, "token_type": "bearer"}

# ==================== ROTAS DE GERENCIAMENTO DE SALAS ====================

@app.post("/api/rooms", response_model=schemas.RoomResponse, status_code=status.HTTP_201_CREATED)
def create_room(
    room: schemas.RoomCreate,
    current_user: models.User = Depends(auth.get_current_user),
    db: Session = Depends(database.get_db)
):
    db_room = crud.create_room(db, room=room, host_id=current_user.id)
    response = schemas.RoomResponse.model_validate(db_room)
    response.host_username = current_user.username
    return response

@app.get("/api/rooms", response_model=list[schemas.RoomResponse])
def list_rooms(
    current_user: models.User = Depends(auth.get_current_user),
    db: Session = Depends(database.get_db)
):
    rooms = crud.get_active_rooms(db)
    response_list = []
    for r in rooms:
        res = schemas.RoomResponse.model_validate(r)
        res.host_username = r.host.username if r.host else "Desconhecido"
        response_list.append(res)
    return response_list

@app.post("/api/rooms/join", response_model=schemas.RoomResponse)
def join_room(
    join_data: schemas.RoomJoin,
    current_user: models.User = Depends(auth.get_current_user),
    db: Session = Depends(database.get_db)
):
    room = crud.get_room_by_code(db, code=join_data.code)
    if not room:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Nenhuma sala ativa encontrada com este código."
        )
    
    crud.join_room(db, user_id=current_user.id, room_code=join_data.code)
    
    res = schemas.RoomResponse.model_validate(room)
    res.host_username = room.host.username if room.host else "Desconhecido"
    return res

@app.post("/api/rooms/leave")
def leave_room(
    leave_data: schemas.RoomJoin,
    current_user: models.User = Depends(auth.get_current_user),
    db: Session = Depends(database.get_db)
):
    success = crud.leave_room(db, user_id=current_user.id, room_code=leave_data.code)
    if not success:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Você não é membro desta sala ou ela não existe."
        )
    return {"message": "Você saiu da sala com sucesso."}

@app.get("/api/rooms/{code}/members", response_model=list[schemas.UserResponse])
def get_room_members(
    code: str,
    current_user: models.User = Depends(auth.get_current_user),
    db: Session = Depends(database.get_db)
):
    if not crud.is_user_member_of_room(db, user_id=current_user.id, room_code=code):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Acesso negado. Você só pode visualizar membros das salas nas quais está inserido."
        )
    
    members = crud.get_room_members(db, room_code=code)
    return members

# ==================== CANAL WEBSOCKET (TEMPO REAL) ====================

@app.websocket("/ws/room/{room_code}")
async def room_websocket(
    websocket: WebSocket,
    room_code: str,
    token: str = Query(...),
    db: Session = Depends(database.get_db)
):
    room_code = room_code.upper()
    
    # 1. Validar token JWT
    user = auth.get_user_from_token(token, db)
    if not user:
        await websocket.close(code=status.WS_1008_POLICY_VIOLATION, reason="Token de autorização inválido")
        return
        
    # 2. Verificar se o usuário já ingressou nessa sala via API REST
    is_member = crud.is_user_member_of_room(db, user_id=user.id, room_code=room_code)
    if not is_member:
        await websocket.close(code=status.WS_1008_POLICY_VIOLATION, reason="Você precisa entrar na sala via API primeiro")
        return
        
    # 3. Conectar no gerenciador de sockets em memória
    await ws_manager.connect(websocket, room_code, user.username)
    
    try:
        while True:
            # Loop de escuta por mensagens enviadas pelo client
            data = await websocket.receive_json()
            
            action_type = data.get("type")
            
            # Broadcast da Ação Sincronizada para todos na sala
            if action_type == "chat":
                content = data.get("content", "")
                await ws_manager.broadcast(
                    room_code=room_code,
                    message={
                        "type": "chat",
                        "username": user.username,
                        "content": content
                    }
                )
            elif action_type == "dice_roll":
                faces = int(data.get("faces", 6))
                result = random.randint(1, faces)
                await ws_manager.broadcast(
                    room_code=room_code,
                    message={
                        "type": "dice_roll",
                        "username": user.username,
                        "faces": faces,
                        "result": result
                    }
                )
            else:
                # Broadcast genérico para qualquer outra ação estruturada
                data["username"] = user.username
                await ws_manager.broadcast(room_code=room_code, message=data)
                
    except WebSocketDisconnect:
        # Desconexão limpa
        await ws_manager.disconnect(websocket, room_code)
    except Exception as e:
        # Erros inesperados
        print(f"Erro na conexão WebSocket ({user.username} - {room_code}): {e}")
        await ws_manager.disconnect(websocket, room_code)

# ==================== SERVIR WEB INTERFACE (STATIC) ====================

# Monta o diretório estático no final para que não oculte as rotas REST/WS
static_path = os.path.join(os.path.dirname(os.path.abspath(__file__)), "static")
if os.path.exists(static_path):
    app.mount("/", StaticFiles(directory=static_path, html=True), name="static")
