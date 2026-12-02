from app.api.config import router as config_router
from app.api.ingest import router as ingest_router
from app.api.query import router as query_router

__all__ = ["config_router", "ingest_router", "query_router"]
