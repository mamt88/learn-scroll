"""
wiki_feed.py - Learn-Scroll Wikipedia Data Fetching Engine

Replicates the TikTok-style educational content pipeline by fetching random Wikipedia article
summaries, filtering out disambiguation pages and articles lacking text, and maintaining
a pre-fetched queue for instant scrolling.
"""

import asyncio
import json
import logging
from typing import Dict, List, Optional
import urllib.request
import urllib.error

# Set up logging for transparent debugging
logging.basicConfig(level=logging.INFO, format="%(asctime)s [%(levelname)s] %(message)s")
logger = logging.getLogger("WikiFeed")

WIKI_RANDOM_SUMMARY_URL = "https://en.wikipedia.org/api/rest_v1/page/random/summary"
DEFAULT_USER_AGENT = "LearnScroll/1.0 (https://github.com/learn-scroll; contact@learnscroll.app) Python/3"


class Article:
    """Represents a clean, validated bite-sized Wikipedia article for Learn-Scroll."""

    def __init__(self, title: str, extract: str, page_url: str, thumbnail_url: Optional[str] = None, page_id: Optional[int] = None):
        self.title = title
        self.extract = extract
        self.page_url = page_url
        self.thumbnail_url = thumbnail_url
        self.page_id = page_id

    def to_dict(self) -> Dict:
        return {
            "title": self.title,
            "extract": self.extract,
            "page_url": self.page_url,
            "thumbnail_url": self.thumbnail_url,
            "page_id": self.page_id,
        }

    def __repr__(self) -> str:
        return f"<Article title='{self.title}' thumbnail={'Yes' if self.thumbnail_url else 'No'}>"


def fetch_single_raw_summary(user_agent: str = DEFAULT_USER_AGENT) -> Optional[Dict]:
    """Fetches a single raw random summary object from Wikipedia REST API."""
    req = urllib.request.Request(
        WIKI_RANDOM_SUMMARY_URL,
        headers={"User-Agent": user_agent, "Accept": "application/json"}
    )
    try:
        with urllib.request.urlopen(req, timeout=5) as response:
            if response.status == 200:
                data = response.read().decode("utf-8")
                return json.loads(data)
    except Exception as e:
        logger.warning(f"Error fetching from Wikipedia API: {e}")
    return None


def validate_and_parse(raw_data: Optional[Dict]) -> Optional[Article]:
    """
    Applies filtering rules:
    1. Must exist and contain valid JSON.
    2. Must NOT be a 'disambiguation' page (type == 'disambiguation').
    3. Must have a non-empty extract string.
    """
    if not raw_data:
        return None

    page_type = raw_data.get("type", "")
    if page_type == "disambiguation":
        logger.debug(f"Filtered out disambiguation page: {raw_data.get('title')}")
        return None

    extract = raw_data.get("extract", "").strip()
    if not extract:
        logger.debug(f"Filtered out article with empty extract: {raw_data.get('title')}")
        return None

    title = raw_data.get("title", "Untitled")
    
    # Extract desktop or mobile content URL
    content_urls = raw_data.get("content_urls", {})
    desktop_url = content_urls.get("desktop", {}).get("page", "")
    mobile_url = content_urls.get("mobile", {}).get("page", "")
    page_url = desktop_url or mobile_url or f"https://en.wikipedia.org/wiki/{title.replace(' ', '_')}"

    # Extract optional thumbnail
    thumbnail_info = raw_data.get("thumbnail")
    thumbnail_url = thumbnail_info.get("source") if isinstance(thumbnail_info, dict) else None

    page_id = raw_data.get("pageid")

    return Article(
        title=title,
        extract=extract,
        page_url=page_url,
        thumbnail_url=thumbnail_url,
        page_id=page_id,
    )


class WikiFeedFetcher:
    """Engine that handles batch fetching and pre-fetching buffer for seamless feed consumption."""

    def __init__(self, buffer_size: int = 5, user_agent: str = DEFAULT_USER_AGENT):
        self.buffer_size = buffer_size
        self.user_agent = user_agent

    def fetch_valid_article(self, max_attempts: int = 10) -> Optional[Article]:
        """Synchronous fetcher that retries until a valid article passes filter criteria."""
        attempts = 0
        while attempts < max_attempts:
            attempts += 1
            raw = fetch_single_raw_summary(self.user_agent)
            article = validate_and_parse(raw)
            if article:
                return article
        logger.error(f"Failed to fetch a valid article after {max_attempts} attempts.")
        return None

    def fetch_batch(self, count: int = 5) -> List[Article]:
        """Fetches a batch of valid articles sequentially."""
        articles = []
        while len(articles) < count:
            art = self.fetch_valid_article()
            if art:
                articles.append(art)
        return articles

    async def async_fetch_batch(self, count: int = 5) -> List[Article]:
        """
        Asynchronously fetches random articles in parallel and filters them.
        Ideal for high-speed pre-fetching buffers!
        """
        loop = asyncio.get_event_loop()
        valid_articles: List[Article] = []
        
        # Over-fetch slightly to account for filtered disambiguation / empty articles
        overfetch_factor = 2
        
        while len(valid_articles) < count:
            needed = count - len(valid_articles)
            tasks = [
                loop.run_in_executor(None, fetch_single_raw_summary, self.user_agent)
                for _ in range(needed * overfetch_factor)
            ]
            results = await asyncio.gather(*tasks, return_exceptions=True)
            for res in results:
                if isinstance(res, dict):
                    art = validate_and_parse(res)
                    if art and len(valid_articles) < count:
                        valid_articles.append(art)
        return valid_articles


if __name__ == "__main__":
    print("=== Learn-Scroll: Wikipedia API Fetcher Test ===")
    fetcher = WikiFeedFetcher(buffer_size=3)
    
    print("\nFetching initial batch of 3 valid articles asynchronously...\n")
    batch = asyncio.run(fetcher.async_fetch_batch(3))
    
    for idx, item in enumerate(batch, 1):
        print(f"--- Article {idx} ---")
        print(f"📌 Title: {item.title}")
        print(f"🖼️ Thumbnail: {item.thumbnail_url or 'None'}")
        print(f"🔗 URL: {item.page_url}")
        print(f"📝 Summary:\n{item.extract}\n")
