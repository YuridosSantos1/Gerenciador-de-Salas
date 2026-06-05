from typing import Dict, List
from fastapi import WebSocket

class ConnectionManager:
    def __init__(self):
        # Mapeia código da sala (uppercase) -> lista de WebSockets ativos
        self.active_connections: Dict[str, List[WebSocket]] = {}
        # Mapeia WebSocket -> nome de usuário
        self.user_names: Dict[WebSocket, str] = {}

    async def connect(self, websocket: WebSocket, room_code: str, username: str):
        room_code = room_code.upper()
        await websocket.accept()
        
        if room_code not in self.active_connections:
            self.active_connections[room_code] = []
        self.active_connections[room_code].append(websocket)
        self.user_names[websocket] = username

        # Avisar a todos na sala que o usuário entrou
        await self.broadcast(
            room_code=room_code,
            message={
                "type": "status",
                "message": f"Usuário {username} entrou na sala",
                "username": username,
                "event": "join"
            }
        )

    async def disconnect(self, websocket: WebSocket, room_code: str):
        room_code = room_code.upper()
        username = self.user_names.get(websocket, "Desconhecido")
        
        if room_code in self.active_connections:
            if websocket in self.active_connections[room_code]:
                self.active_connections[room_code].remove(websocket)
            if not self.active_connections[room_code]:
                del self.active_connections[room_code]
                
        if websocket in self.user_names:
            del self.user_names[websocket]

        # Avisar a todos na sala que o usuário saiu
        await self.broadcast(
            room_code=room_code,
            message={
                "type": "status",
                "message": f"Usuário {username} saiu da sala",
                "username": username,
                "event": "leave"
            }
        )

    async def send_personal_message(self, message: dict, websocket: WebSocket):
        await websocket.send_json(message)

    async def broadcast(self, room_code: str, message: dict, exclude: WebSocket = None):
        room_code = room_code.upper()
        if room_code not in self.active_connections:
            return
            
        # Cria uma cópia da lista para iteração segura
        connections = list(self.active_connections[room_code])
        for connection in connections:
            if connection != exclude:
                try:
                    await connection.send_json(message)
                except Exception:
                    # Remove conexões órfãs ou quebradas
                    if connection in self.active_connections[room_code]:
                        self.active_connections[room_code].remove(connection)
                    if connection in self.user_names:
                        del self.user_names[connection]

manager = ConnectionManager()
