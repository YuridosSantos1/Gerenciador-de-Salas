from datetime import datetime
from pydantic import BaseModel, ConfigDict, Field

class UserCreate(BaseModel):
    username: str = Field(..., min_length=3, max_length=50, description="Nome de usuário para cadastro")
    password: str = Field(..., min_length=4, description="Senha do usuário")

class UserLogin(BaseModel):
    username: str = Field(..., description="Nome de usuário")
    password: str = Field(..., description="Senha")

class UserResponse(BaseModel):
    id: int
    username: str
    created_at: datetime

    model_config = ConfigDict(from_attributes=True)

class RoomCreate(BaseModel):
    name: str = Field(..., min_length=2, max_length=100, description="Nome descritivo da sala")

class RoomResponse(BaseModel):
    id: int
    name: str
    code: str
    host_id: int
    created_at: datetime
    host_username: str = ""

    model_config = ConfigDict(from_attributes=True)

class RoomJoin(BaseModel):
    code: str = Field(..., min_length=6, max_length=6, description="Código de 6 caracteres da sala")

class Token(BaseModel):
    access_token: str
    token_type: str

class TokenData(BaseModel):
    username: str | None = None
