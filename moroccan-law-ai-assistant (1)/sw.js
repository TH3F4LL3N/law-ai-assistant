// A simple service worker for caching the app shell

const CACHE_NAME = 'moroccan-law-ai-assistant-v1';
const urlsToCache = [
  '/',
  '/index.html',
  '/index.tsx',
  '/App.tsx',
  '/types.ts',
  '/utils/fileUtils.ts',
  '/services/geminiService.ts',
  '/components/Icon.tsx',
  '/components/DossierPanel.tsx',
  'https://cdn.tailwindcss.com',
  'https://aistudiocdn.com/@google/genai@^1.29.1',
  'https://aistudiocdn.com/react@^19.2.0',
  'https://aistudiocdn.com/react-dom@^19.2.0/',
  'https://cdn.jsdelivr.net/npm/marked/marked.min.js',
  'https://unpkg.com/html-docx-js-typescript@1.8.0/dist/html-docx.js',
  'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/2.16.105/pdf.min.js',
  'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/2.16.105/pdf.worker.min.js'
];

self.addEventListener('install', event => {
  // Perform install steps
  event.waitUntil(
    caches.open(CACHE_NAME)
      .then(cache => {
        console.log('Opened cache');
        return cache.addAll(urlsToCache);
      })
  );
});

self.addEventListener('fetch', event => {
  event.respondWith(
    caches.match(event.request)
      .then(response => {
        // Cache hit - return response
        if (response) {
          return response;
        }
        return fetch(event.request);
      }
    )
  );
});