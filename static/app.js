/**
 * app.js - Learn-Scroll Frontend Controller
 * Handles infinite pre-fetching, TTS speech synthesis, likes/bookmarks, and dynamic DOM injection.
 */

document.addEventListener('DOMContentLoaded', () => {
  const feedContainer = document.getElementById('feed-container');
  const bookmarkBtn = document.getElementById('bookmark-btn');
  const bookmarkBadge = document.getElementById('bookmark-count-badge');
  const modalOverlay = document.getElementById('modal-overlay');
  const closeModalBtn = document.getElementById('close-modal-btn');
  const bookmarksList = document.getElementById('bookmarks-list');
  const initialLoader = document.getElementById('initial-loader');

  let articlesCache = [];
  let bookmarkedArticles = JSON.parse(localStorage.getItem('learn_scroll_bookmarks') || '[]');
  let likedArticles = new Set(JSON.parse(localStorage.getItem('learn_scroll_likes') || '[]'));
  let isLoading = false;

  updateBookmarkBadge();

  // Load initial batch of articles
  fetchMoreArticles(5).then(() => {
    if (initialLoader) {
      initialLoader.remove();
    }
  });

  // Infinite Scroll Pre-fetch Listener
  feedContainer.addEventListener('scroll', () => {
    const scrollPosition = feedContainer.scrollTop + feedContainer.clientHeight;
    const totalHeight = feedContainer.scrollHeight;

    // Trigger pre-fetch when approaching the bottom of loaded slides
    if (totalHeight - scrollPosition < feedContainer.clientHeight * 2 && !isLoading) {
      fetchMoreArticles(5);
    }
  });

  // Auto-focus feed container so keyboard keys work immediately
  feedContainer.focus();

  // Helper to get currently visible slide
  function getActiveSlideIndex() {
    const slides = Array.from(feedContainer.querySelectorAll('.card-slide'));
    const currentScroll = feedContainer.scrollTop;
    return slides.findIndex(slide => Math.abs(slide.offsetTop - currentScroll) < window.innerHeight / 2);
  }

  // Smooth scroll to next slide
  function scrollToNextSlide(currentSlide) {
    const nextSlide = currentSlide ? currentSlide.nextElementSibling : null;
    if (nextSlide && nextSlide.classList.contains('card-slide')) {
      nextSlide.scrollIntoView({ behavior: 'smooth' });
    } else {
      fetchMoreArticles(3).then(() => {
        const newlyAdded = currentSlide ? currentSlide.nextElementSibling : null;
        if (newlyAdded) {
          newlyAdded.scrollIntoView({ behavior: 'smooth' });
        }
      });
    }
  }

  // Keyboard navigation (Arrow keys / Space bar / Page keys)
  window.addEventListener('keydown', (e) => {
    // Avoid overriding input inside modals or inputs if focused
    if (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA') return;

    const slides = Array.from(feedContainer.querySelectorAll('.card-slide'));
    const activeIndex = getActiveSlideIndex();

    if (e.key === 'ArrowDown' || e.key === ' ' || e.key === 'PageDown') {
      e.preventDefault();
      const currentSlide = slides[activeIndex >= 0 ? activeIndex : 0];
      scrollToNextSlide(currentSlide);
    } else if (e.key === 'ArrowUp' || e.key === 'PageUp') {
      e.preventDefault();
      if (activeIndex > 0 && slides[activeIndex - 1]) {
        slides[activeIndex - 1].scrollIntoView({ behavior: 'smooth' });
      }
    }
  });

  // Fetch articles from FastAPI when hosted with the Python server. On GitHub
  // Pages, call Wikipedia directly because static hosting cannot run FastAPI.
  async function fetchMoreArticles(count = 5) {
    if (isLoading) return [];
    isLoading = true;

    try {
      const isGitHubPages = window.location.hostname.endsWith('github.io');
      const data = isGitHubPages
        ? await fetchWikipediaArticles(count)
        : await fetchBackendArticles(count);

      if (data.status === 'success' && data.articles) {
        const newArticles = [];
        data.articles.forEach(article => {
          articlesCache.push(article);
          const card = renderArticleCard(article);
          newArticles.push(card);
        });
        return newArticles;
      }
    } catch (error) {
      console.error('Error fetching articles:', error);
    } finally {
      isLoading = false;
    }
    return [];
  }

  async function fetchBackendArticles(count) {
    const response = await fetch(`/api/feed?count=${count}`);
    if (!response.ok) throw new Error(`Learn-Scroll API returned ${response.status}`);
    return response.json();
  }

  async function fetchWikipediaArticles(count) {
    const apiUrl = new URL('https://en.wikipedia.org/w/api.php');
    apiUrl.search = new URLSearchParams({
      action: 'query',
      generator: 'random',
      grnnamespace: '0',
      grnlimit: String(count),
      prop: 'extracts|pageimages|info',
      exintro: '1',
      explaintext: '1',
      piprop: 'thumbnail',
      pithumbsize: '1000',
      inprop: 'url',
      format: 'json',
      origin: '*'
    });

    const response = await fetch(apiUrl);
    if (!response.ok) throw new Error(`Wikipedia API returned ${response.status}`);
    const payload = await response.json();
    const articles = Object.values(payload.query?.pages || {})
      .filter(page => page.extract?.trim())
      .map(page => ({
        title: page.title,
        extract: page.extract.trim(),
        page_url: page.fullurl || `https://en.wikipedia.org/?curid=${page.pageid}`,
        thumbnail_url: page.thumbnail?.source || null,
        page_id: page.pageid
      }));

    return { status: 'success', count: articles.length, articles };
  }

  // Render a single TikTok-style slide card
  function renderArticleCard(article) {
    const slide = document.createElement('section');
    slide.className = 'card-slide';
    slide.dataset.id = article.page_id || article.title;

    const isLiked = likedArticles.has(article.title);
    const isBookmarked = bookmarkedArticles.some(b => b.title === article.title);

    const defaultBg = 'https://images.unsplash.com/photo-1451187580459-43490279c0fa?q=80&w=1000&auto=format&fit=crop';
    const bgUrl = article.thumbnail_url || defaultBg;

    slide.innerHTML = `
      <div class="bg-image-overlay" style="background-image: url('${bgUrl}');"></div>
      
      <div class="card-content-wrapper">
        <div class="article-media">
          <img src="${bgUrl}" alt="${escapeHtml(article.title)}" loading="lazy" />
          <div class="media-gradient"></div>
        </div>

        <div class="article-body">
          <span class="wiki-badge">
            <svg width="12" height="12" viewBox="0 0 24 24" fill="currentColor">
              <path d="M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm-1 15h-2v-6h2v6zm0-8h-2V7h2v2z"/>
            </svg>
            Wikipedia Micro-Summary
          </span>

          <h2 class="article-title">${escapeHtml(article.title)}</h2>
          <p class="article-extract">${escapeHtml(article.extract)}</p>
        </div>

        <a href="${article.page_url}" target="_blank" rel="noopener noreferrer" class="deep-dive-btn">
          Explore Deep Dive Article
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5">
            <path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"></path>
            <polyline points="15 3 21 3 21 9"></polyline>
            <line x1="10" y1="14" x2="21" y2="3"></line>
          </svg>
        </a>
      </div>

      <!-- Action Sidebar -->
      <aside class="action-sidebar">
        <div class="action-item">
          <button class="action-btn like-btn ${isLiked ? 'active-like' : ''}" title="Like">
            <svg width="22" height="22" viewBox="0 0 24 24" fill="${isLiked ? 'currentColor' : 'none'}" stroke="currentColor" stroke-width="2">
              <path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z"></path>
            </svg>
          </button>
          <span class="action-label">Like</span>
        </div>

        <div class="action-item">
          <button class="action-btn tts-btn" title="Listen Summary">
            <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
              <polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"></polygon>
              <path d="M19.07 4.93a10 10 0 0 1 0 14.14M15.54 8.46a5 5 0 0 1 0 7.07"></path>
            </svg>
          </button>
          <span class="action-label">Listen</span>
        </div>

        <div class="action-item">
          <button class="action-btn bookmark-action-btn ${isBookmarked ? 'active-bookmark' : ''}" title="Bookmark">
            <svg width="22" height="22" viewBox="0 0 24 24" fill="${isBookmarked ? 'currentColor' : 'none'}" stroke="currentColor" stroke-width="2">
              <path d="M19 21l-7-5-7 5V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2z"></path>
            </svg>
          </button>
          <span class="action-label">Save</span>
        </div>

        <div class="action-item">
          <button class="action-btn next-btn" title="Next Article">
            <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5">
              <polyline points="6 9 12 15 18 9"></polyline>
            </svg>
          </button>
          <span class="action-label">Next</span>
        </div>

        <div class="action-item">
          <button class="action-btn share-btn" title="Share Article">
            <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
              <circle cx="18" cy="5" r="3"></circle>
              <circle cx="6" cy="12" r="3"></circle>
              <circle cx="18" cy="19" r="3"></circle>
              <line x1="8.59" y1="13.51" x2="15.42" y2="17.49"></line>
              <line x1="15.41" y1="6.51" x2="8.59" y2="10.49"></line>
            </svg>
          </button>
          <span class="action-label">Share</span>
        </div>
      </aside>
    `;

    // Event Handlers for Buttons inside the Slide
    const nextBtn = slide.querySelector('.next-btn');
    nextBtn.addEventListener('click', () => {
      scrollToNextSlide(slide);
    });

    const likeBtn = slide.querySelector('.like-btn');
    likeBtn.addEventListener('click', () => toggleLike(article, likeBtn));

    const ttsBtn = slide.querySelector('.tts-btn');
    ttsBtn.addEventListener('click', () => speakArticle(article, ttsBtn));

    const bookmarkActionBtn = slide.querySelector('.bookmark-action-btn');
    bookmarkActionBtn.addEventListener('click', () => toggleBookmark(article, bookmarkActionBtn));

    const shareBtn = slide.querySelector('.share-btn');
    shareBtn.addEventListener('click', () => shareArticle(article));

    feedContainer.appendChild(slide);
    return slide;
  }

  // Like Toggle
  function toggleLike(article, btn) {
    if (likedArticles.has(article.title)) {
      likedArticles.delete(article.title);
      btn.classList.remove('active-like');
      btn.querySelector('svg').setAttribute('fill', 'none');
    } else {
      likedArticles.add(article.title);
      btn.classList.add('active-like');
      btn.querySelector('svg').setAttribute('fill', 'currentColor');
    }
    localStorage.setItem('learn_scroll_likes', JSON.stringify([...likedArticles]));
  }

  // Bookmark Toggle
  function toggleBookmark(article, btn) {
    const index = bookmarkedArticles.findIndex(b => b.title === article.title);
    if (index > -1) {
      bookmarkedArticles.splice(index, 1);
      btn.classList.remove('active-bookmark');
      btn.querySelector('svg').setAttribute('fill', 'none');
    } else {
      bookmarkedArticles.push(article);
      btn.classList.add('active-bookmark');
      btn.querySelector('svg').setAttribute('fill', 'currentColor');
    }
    localStorage.setItem('learn_scroll_bookmarks', JSON.stringify(bookmarkedArticles));
    updateBookmarkBadge();
    renderBookmarksList();
  }

  function updateBookmarkBadge() {
    bookmarkBadge.textContent = bookmarkedArticles.length;
  }

  // Web Speech API Text-to-Speech
  function speakArticle(article, btn) {
    if ('speechSynthesis' in window) {
      if (window.speechSynthesis.speaking) {
        window.speechSynthesis.cancel();
        btn.style.color = 'white';
        return;
      }

      const text = `${article.title}. ${article.extract}`;
      const utterance = new SpeechSynthesisUtterance(text);
      utterance.rate = 1.0;
      utterance.pitch = 1.0;

      utterance.onstart = () => {
        btn.style.color = 'var(--accent-cyan)';
      };

      utterance.onend = () => {
        btn.style.color = 'white';
      };

      window.speechSynthesis.speak(utterance);
    } else {
      alert('Text-to-speech is not supported in this browser.');
    }
  }

  // Share Article
  function shareArticle(article) {
    if (navigator.share) {
      navigator.share({
        title: article.title,
        text: `Check out this Wikipedia article summary: ${article.title}`,
        url: article.page_url,
      }).catch(err => console.log('Share error:', err));
    } else {
      navigator.clipboard.writeText(article.page_url);
      alert('Article link copied to clipboard!');
    }
  }

  // Bookmarks Modal Toggle
  bookmarkBtn.addEventListener('click', () => {
    renderBookmarksList();
    modalOverlay.classList.add('open');
  });

  closeModalBtn.addEventListener('click', () => {
    modalOverlay.classList.remove('open');
  });

  modalOverlay.addEventListener('click', (e) => {
    if (e.target === modalOverlay) {
      modalOverlay.classList.remove('open');
    }
  });

  function renderBookmarksList() {
    bookmarksList.innerHTML = '';
    if (bookmarkedArticles.length === 0) {
      bookmarksList.innerHTML = `<p style="color: var(--text-muted); text-align: center; margin-top: 40px;">No saved articles yet.</p>`;
      return;
    }

    bookmarkedArticles.forEach(item => {
      const el = document.createElement('div');
      el.className = 'bookmark-item';
      el.innerHTML = `
        <h4>${escapeHtml(item.title)}</h4>
        <p>${escapeHtml(item.extract)}</p>
        <a href="${item.page_url}" target="_blank" style="color: var(--accent-cyan); font-size: 0.8rem; display: inline-block; margin-top: 8px;">Read Full Article →</a>
      `;
      bookmarksList.appendChild(el);
    });
  }

  function escapeHtml(str) {
    if (!str) return '';
    return str.replace(/[&<>"']/g, m => ({
      '&': '&amp;',
      '<': '&lt;',
      '>': '&gt;',
      '"': '&quot;',
      "'": '&#039;'
    })[m]);
  }
});
