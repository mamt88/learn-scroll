"""
server.py - Learn-Scroll FastAPI Backend
Serves the bite-sized Wikipedia feed API and static HTML/CSS/JS frontend.
"""

from fastapi import FastAPI, Query
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles
from fastapi.responses import FileResponse
import os
import uvicorn
from wiki_feed import WikiFeedFetcher

app = FastAPI(title="Learn-Scroll Wikipedia API", version="1.0.0")

# Enable CORS for development flexibility
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# Global fetcher engine
fetcher = WikiFeedFetcher(buffer_size=10)

BASE_DIR = os.path.dirname(os.path.abspath(__file__))
STATIC_DIR = os.path.join(BASE_DIR, "static")

# Ensure static directory exists
os.makedirs(STATIC_DIR, exist_ok=True)


@app.get("/api/feed")
async def get_wiki_feed(count: int = Query(default=5, ge=1, le=15)):
    """
    API Endpoint returning a batch of valid, filtered bite-sized Wikipedia articles.
    """
    articles = await fetcher.async_fetch_batch(count=count)
    return {"status": "success", "count": len(articles), "articles": [a.to_dict() for a in articles]}


@app.get("/api/health")
async def health_check():
    return {"status": "healthy", "service": "Learn-Scroll Wikipedia API"}


# Mount static directory for HTML/JS/CSS assets
app.mount("/static", StaticFiles(directory=STATIC_DIR), name="static")


@app.get("/")
async def serve_index():
    """Serves the main single-page application (index.html)."""
    index_path = os.path.join(STATIC_DIR, "index.html")
    if os.path.exists(index_path):
        return FileResponse(index_path)
    return {"message": "Learn-Scroll API is running. Place index.html inside static/"}


if __name__ == "__main__":
    port = int(os.environ.get("PORT", 8000))
    print(f"🚀 Starting Learn-Scroll Server on port {port} ...")
    uvicorn.run("server:app", host="0.0.0.0", port=port, reload=True)
