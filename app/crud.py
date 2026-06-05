import random
import string
from sqlalchemy.orm import Session
from app import models, schemas, auth

def get_user_by_username(db: Session, username: str) -> models.User | None:
    return db.query(models.User).filter(models.User.username == username).first()

def create_user(db: Session, user: schemas.UserCreate) -> models.User:
    hashed_pwd = auth.get_password_hash(user.password)
    db_user = models.User(username=user.username, hashed_password=hashed_pwd)
    db.add(db_user)
    db.commit()
    db.refresh(db_user)
    return db_user

def generate_unique_room_code(db: Session) -> str:
    chars = string.ascii_uppercase + string.digits
    while True:
        code = "".join(random.choices(chars, k=6))
        # Garantir que o código é de fato único
        exists = db.query(models.Room).filter(models.Room.code == code).first()
        if not exists:
            return code

def create_room(db: Session, room: schemas.RoomCreate, host_id: int) -> models.Room:
    code = generate_unique_room_code(db)
    db_room = models.Room(name=room.name, code=code, host_id=host_id)
    db.add(db_room)
    db.commit()
    db.refresh(db_room)
    
    # Adicionar o criador (host) automaticamente como membro da sala
    join_room(db, user_id=host_id, room_code=code)
    
    return db_room

def get_room_by_code(db: Session, code: str) -> models.Room | None:
    return db.query(models.Room).filter(models.Room.code == code.upper()).first()

def get_active_rooms(db: Session):
    # Retorna todas as salas. Podemos opcionalmente carregar a contagem de membros de cada uma
    return db.query(models.Room).all()

def join_room(db: Session, user_id: int, room_code: str) -> models.RoomMembership | None:
    room = get_room_by_code(db, room_code)
    if not room:
        return None
    
    # Verificar se o usuário já é membro
    membership = db.query(models.RoomMembership).filter(
        models.RoomMembership.user_id == user_id,
        models.RoomMembership.room_id == room.id
    ).first()
    
    if not membership:
        membership = models.RoomMembership(user_id=user_id, room_id=room.id)
        db.add(membership)
        db.commit()
        db.refresh(membership)
        
    return membership

def leave_room(db: Session, user_id: int, room_code: str) -> bool:
    room = get_room_by_code(db, room_code)
    if not room:
        return False
        
    membership = db.query(models.RoomMembership).filter(
        models.RoomMembership.user_id == user_id,
        models.RoomMembership.room_id == room.id
    ).first()
    
    if membership:
        db.delete(membership)
        db.commit()
        
        # Opcional: Se a sala ficar vazia de membros, poderíamos deletá-la. 
        # Para fins deste projeto, vamos manter a sala persistida para que novos entrem.
        return True
    return False

def is_user_member_of_room(db: Session, user_id: int, room_code: str) -> bool:
    room = get_room_by_code(db, room_code)
    if not room:
        return False
    membership = db.query(models.RoomMembership).filter(
        models.RoomMembership.user_id == user_id,
        models.RoomMembership.room_id == room.id
    ).first()
    return membership is not None

def get_room_members(db: Session, room_code: str) -> list[models.User]:
    room = get_room_by_code(db, room_code)
    if not room:
        return []
    return room.members
