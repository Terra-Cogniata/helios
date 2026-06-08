from pydantic_settings import BaseSettings


class Settings(BaseSettings):
    google_api_key: str
    allowed_origins: list[str] = ["*"]

    model_config = {"env_file": ".env"}


settings = Settings()
