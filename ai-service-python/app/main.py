import logging

from fastapi import FastAPI

from app.api import config_router, ingest_router, query_router
from app.config import settings
from app.services.health import build_health_response

logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s %(levelname)s [%(name)s] %(message)s",
)

app = FastAPI(title="veridoc AI Service", version="0.3.0")

app.include_router(ingest_router)
app.include_router(query_router)
app.include_router(config_router)


@app.get("/health")
async def health():
    return build_health_response(settings)
