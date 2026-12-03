from functools import cached_property

from pydantic import Field
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", extra="ignore")

    app_env: str = "local"
    app_name: str = "cspot-pro"
    app_timezone: str = "Europe/Dublin"
    public_app_url: str | None = None
    api_cors_origins: str = Field(default="http://localhost:5173")
    database_url: str = "postgresql+psycopg://cspot:cspot@db:5432/cspot"
    auth_secret_key: str = "change-me-before-public-hosting"
    session_hours: int = 12
    remembered_session_days: int = 30
    session_cookie_secure: bool = False
    auth_invite_hours: int = 72
    auth_reset_hours: int = 2
    google_oauth_client_id: str | None = None
    google_oauth_client_secret: str | None = None
    google_drive_project_number: str | None = None
    website_editor_start_url: str | None = None
    website_editor_callback_url: str | None = None
    website_editor_client_id: str | None = None
    website_editor_client_secret: str | None = None
    website_editor_handoff_seconds: int = 60
    ptz_cameras_json: str = "{}"
    ptz_host: str | None = None
    ptz_port: int = Field(default=80, ge=1, le=65535)
    ptz_username: str = "admin"
    ptz_password: str = ""
    remote_ice_servers_json: str = (
        '[{"urls":"stun:stun.cloudflare.com:3478"},'
        '{"urls":"stun:stun.l.google.com:19302"}]'
    )
    remote_turn_urls: str = ""
    remote_turn_secret: str = ""
    camera_proxy_upstream: str | None = None
    smtp_host: str | None = None
    smtp_port: int = 587
    smtp_username: str | None = None
    smtp_password: str | None = None
    smtp_from_email: str | None = None
    smtp_from_name: str | None = None
    smtp_use_starttls: bool = True
    smtp_use_ssl: bool = False
    harmony_audiveris_bin: str = "/opt/audiveris/bin/Audiveris"

    @cached_property
    def cors_origins(self) -> list[str]:
        return [origin.strip() for origin in self.api_cors_origins.split(",") if origin.strip()]

    @cached_property
    def google_drive_redirect_uri(self) -> str | None:
        if not self.public_app_url:
            return None
        return f"{self.public_app_url.rstrip('/')}/api/v1/integrations/google-drive/callback"

    @cached_property
    def google_drive_configured(self) -> bool:
        return bool(
            self.google_oauth_client_id
            and self.google_oauth_client_secret
            and self.public_app_url
            and self.google_drive_redirect_uri
        )


settings = Settings()
