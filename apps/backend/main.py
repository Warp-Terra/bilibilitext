"""
Bili2Text Python 后端 API 服务。

通过 FastAPI 提供本地 API，供 Electron 前端调用。
接收环境变量：
  B2T_APP_DIR   - 程序根目录
  B2T_DATA_DIR  - 数据目录（默认 {APP_DIR}/data/）
  B2T_BIN_DIR   - 二进制目录（默认 {APP_DIR}/bin/，存放 ffmpeg 等）
  B2T_API_TOKEN - API 认证 Token
"""

import os

from fastapi import FastAPI, Depends, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from fastapi.security import HTTPBearer, HTTPAuthorizationCredentials

from api.config import router as config_router
from api.tasks import router as tasks_router
from b2t_adapter import check_ffmpeg, check_whisper_available


def create_app() -> FastAPI:
    app = FastAPI(title="Bili2Text Backend", version="0.1.0")

    app.add_middleware(
        CORSMiddleware,
        allow_origins=["*"],
        allow_credentials=True,
        allow_methods=["*"],
        allow_headers=["*"],
    )

    app.include_router(config_router, prefix="/api")
    app.include_router(tasks_router, prefix="/api")

    api_token = os.getenv("B2T_API_TOKEN", "")
    security = HTTPBearer(auto_error=False)

    async def verify_token(
        credentials: HTTPAuthorizationCredentials | None = Depends(security),
    ) -> None:
        if not api_token:
            return
        if credentials is None:
            raise HTTPException(status_code=401, detail="missing token")
        if credentials.credentials != api_token:
            raise HTTPException(status_code=403, detail="invalid token")

    @app.get("/health")
    async def health() -> dict:
        return {
            "status": "ok",
            "version": "0.1.0",
            "ffmpeg_available": check_ffmpeg()[0],
            "whisper_available": check_whisper_available(),
        }

    return app


app = create_app()


def main() -> None:
    import uvicorn

    port = int(os.getenv("PORT", "8765"))
    uvicorn.run("main:app", host="127.0.0.1", port=port, log_level="info")


if __name__ == "__main__":
    main()
