from pydantic_settings import BaseSettings
from pydantic import Field

class Settings(BaseSettings):
    DATABASE_URL: str = Field(default="sqlite:///./salas.db")
    SECRET_KEY: str = Field(default="c3e390c1f516a2468d6efcb1c49b9cd2722b51239f1ff499691bf7dc23abf600")
    ALGORITHM: str = "HS256"
    ACCESS_TOKEN_EXPIRE_MINUTES: int = 60

    class Config:
        env_file = ".env"
        env_file_encoding = "utf-8"

settings = Settings()
