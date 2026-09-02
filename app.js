const API_URL = 'https://en.wikipedia.org/w/api.php?action=query&generator=random&grnnamespace=0&grnlimit=1&prop=extracts%7Cpageimages%7Cinfo&exintro=1&explaintext=1&piprop=thumbnail&pithumbsize=1400&inprop=url&format=json&origin=*';
const BATCH_SIZE = 4;
const MIN_EXTRACT_LENGTH = 160;

const feed = document.getElementById('feed');
const loadingCard = document.getElementById('loadingCard');
const savedButton = document.getElementById('savedButton');
const savedCount = document.getElementById('savedCount');
const startButton = document.getElementById('startButton');
const toast = document.getElementById('toast');

let articles = [];
let loading = false;
let articleNumber = 0;
let savedOnly = false;
let toastTimer;

function getSavedArticles() {
  try {
    return JSON.parse(localStorage.getItem('learnScrollSaved') || '[]');
  } catch {
    return [];
  }
}

function setSavedArticles(items) {
  localStorage.setItem('learnScrollSaved', JSON.stringify(items));
  updateSavedCount();
}

function updateSavedCount() {
  savedCount.textContent = getSavedArticles().length;
}

function showToast(message) {
  toast.textContent = message;
  toast.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toast.classList.remove('show'), 2400);
}

function normaliseArticle(page) {
  return {
    id: String(page.pageid),
    title: page.title,
    extract: page.extract?.trim() || '',
    url: page.fullurl || `https://en.wikipedia.org/?curid=${page.pageid}`,
    image: page.thumbnail?.source || ''
  };
}

async function fetchArticle(attempt = 0) {
  const response = await fetch(API_URL, { headers: { Accept: 'application/json' } });
  if (!response.ok) throw new Error(`Wikipedia returned ${response.status}`);
  const data = await response.json();
  const page = Object.values(data.query?.pages || {})[0];
  const article = page ? normaliseArticle(page) : null;

  if ((!article || article.extract.length < MIN_EXTRACT_LENGTH) && attempt < 5) {
    return fetchArticle(attempt + 1);
  }
  if (!article || !article.extract) throw new Error('No suitable article found');
  return article;
}

function actionIcon(type) {
  const icons = {
    open: '<path d="M14 5h5v5M19 5l-8 8"/><path d="M19 13v5a1 1 0 0 1-1 1H6a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1h5"/>',
    save: '<path d="M6 4.8A1.8 1.8 0 0 1 7.8 3h8.4A1.8 1.8 0 0 1 18 4.8V21l-6-3.5L6 21V4.8Z"/>',
    share: '<circle cx="18" cy="5" r="2.5"/><circle cx="6" cy="12" r="2.5"/><circle cx="18" cy="19" r="2.5"/><path d="m8.2 10.8 7.6-4.5M8.2 13.2l7.6 4.5"/>'
  };
  return `<svg viewBox="0 0 24 24" aria-hidden="true">${icons[type]}</svg>`;
}

function createArticleCard(article, index, saved = false) {
  const card = document.createElement('article');
  card.className = 'article-card feed-card';
  card.dataset.articleId = article.id;

  const visual = article.image
    ? `<img src="${escapeAttribute(article.image)}" alt="" loading="lazy">`
    : `<div class="image-placeholder" aria-hidden="true">${escapeHtml(article.title.charAt(0))}</div>`;

  card.innerHTML = `
    <div class="article-visual">${visual}</div>
    <div class="article-body">
      <p class="article-index">DISCOVERY ${String(index).padStart(2, '0')}</p>
      <p class="article-kicker">From Wikipedia</p>
      <h2>${escapeHtml(article.title)}</h2>
      <p class="article-extract">${escapeHtml(article.extract)}</p>
      <div class="article-actions">
        <a class="action-link" href="${escapeAttribute(article.url)}" target="_blank" rel="noopener noreferrer">
          Read full article ${actionIcon('open')}
        </a>
        <button class="action-button save-button" type="button" aria-pressed="${saved}" aria-label="${saved ? 'Remove' : 'Save'} ${escapeAttribute(article.title)}">
          ${actionIcon('save')} <span>${saved ? 'Saved' : 'Save'}</span>
        </button>
        <button class="action-button share-button" type="button" aria-label="Share ${escapeAttribute(article.title)}">
          ${actionIcon('share')} Share
        </button>
      </div>
    </div>`;

  card.querySelector('.save-button').addEventListener('click', (event) => toggleSave(article, event.currentTarget));
  card.querySelector('.share-button').addEventListener('click', () => shareArticle(article));
  return card;
}

function escapeHtml(value) {
  const element = document.createElement('div');
  element.textContent = value;
  return element.innerHTML;
}

function escapeAttribute(value) {
  return escapeHtml(value).replace(/`/g, '&#96;');
}

function appendArticle(article) {
  if (articles.some(item => item.id === article.id)) return;
  articles.push(article);
  articleNumber += 1;
  const isSaved = getSavedArticles().some(item => item.id === article.id);
  feed.appendChild(createArticleCard(article, articleNumber, isSaved));
}

async function loadBatch() {
  if (loading || savedOnly) return;
  loading = true;
  loadingCard.classList.remove('is-error');
  loadingCard.querySelector('p').textContent = 'Finding your next curiosity…';
  feed.setAttribute('aria-busy', 'true');

  const results = await Promise.allSettled(Array.from({ length: BATCH_SIZE }, () => fetchArticle()));
  const valid = results.filter(result => result.status === 'fulfilled').map(result => result.value);
  valid.forEach(appendArticle);

  if (!valid.length) {
    loadingCard.classList.add('is-error');
    loadingCard.querySelector('p').textContent = 'Could not reach Wikipedia. Check your connection and tap here to retry.';
  }

  feed.setAttribute('aria-busy', 'false');
  loading = false;
}

function toggleSave(article, button) {
  const saved = getSavedArticles();
  const existingIndex = saved.findIndex(item => item.id === article.id);
  const willSave = existingIndex === -1;

  if (willSave) saved.push(article);
  else saved.splice(existingIndex, 1);

  setSavedArticles(saved);
  button.setAttribute('aria-pressed', String(willSave));
  button.querySelector('span').textContent = willSave ? 'Saved' : 'Save';
  button.setAttribute('aria-label', `${willSave ? 'Remove' : 'Save'} ${article.title}`);
  showToast(willSave ? 'Saved for later' : 'Removed from saved topics');
}

async function shareArticle(article) {
  const shareData = { title: article.title, text: `I discovered ${article.title} on Learn Scroll.`, url: article.url };
  try {
    if (navigator.share) await navigator.share(shareData);
    else {
      await navigator.clipboard.writeText(article.url);
      showToast('Article link copied');
    }
  } catch (error) {
    if (error.name !== 'AbortError') showToast('Could not share this article');
  }
}

function showSaved() {
  savedOnly = !savedOnly;
  savedButton.setAttribute('aria-pressed', String(savedOnly));
  savedButton.setAttribute('aria-label', savedOnly ? 'Return to discovery feed' : 'Show saved topics');

  if (!savedOnly) {
    feed.replaceChildren();
    articleNumber = 0;
    articles.forEach(article => {
      articleNumber += 1;
      const isSaved = getSavedArticles().some(item => item.id === article.id);
      feed.appendChild(createArticleCard(article, articleNumber, isSaved));
    });
    loadingCard.hidden = false;
    loadingCard.classList.remove('is-error');
    loadingCard.querySelector('p').textContent = 'Finding your next curiosity…';
    showToast('Back to discovery feed');
    return;
  }

  const saved = getSavedArticles();
  feed.replaceChildren();
  saved.forEach((article, index) => feed.appendChild(createArticleCard(article, index + 1, true)));
  loadingCard.hidden = saved.length > 0;

  if (!saved.length) {
    loadingCard.hidden = false;
    loadingCard.classList.add('is-error');
    loadingCard.querySelector('p').textContent = 'No saved topics yet. Tap the bookmark on any discovery to keep it here.';
  }
  document.getElementById('feed').scrollIntoView();
}

startButton.addEventListener('click', () => {
  const firstCard = feed.querySelector('.article-card');
  (firstCard || loadingCard).scrollIntoView({ behavior: 'smooth' });
});

savedButton.addEventListener('click', showSaved);
loadingCard.addEventListener('click', () => {
  if (loadingCard.classList.contains('is-error') && !savedOnly) loadBatch();
});

const loadObserver = new IntersectionObserver(entries => {
  if (entries[0].isIntersecting) loadBatch();
}, { rootMargin: '600px 0px' });

updateSavedCount();
loadBatch();
loadObserver.observe(loadingCard);
