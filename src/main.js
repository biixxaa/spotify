import './style.css';
import { initDB, addTrack, getAllTracks, deleteTrack, updateTrackRating, toggleTrackFavorite, addToHistory, getHistory, clearHistory } from './db.js';
import { player, extractYouTubeId } from './player.js';
import { visualizer } from './visualizer.js';

// Application state variables
let queue = []; // Stores the current track queue (active view list)
let originalQueue = []; // Backup for unshuffling
let currentIndex = -1;
let repeatMode = 'none'; // 'none', 'one', 'all'
let isShuffle = false;
let isVideoMode = false; // Video Panel display toggle
let activeView = 'home';
const localFileRegistry = new Map(); // Cache local files in memory during browser session

// Cache DOM elements
const DOM = {
  app: document.getElementById('app'),
  navItems: document.querySelectorAll('.nav-item'),
  viewPanels: document.querySelectorAll('.view-panel'),
  sidebarImportBtn: document.getElementById('sidebar-import-btn'),
  
  // Views
  viewHome: document.getElementById('view-home'),
  viewLibrary: document.getElementById('view-library'),
  viewFavorites: document.getElementById('view-favorites'),
  viewHistory: document.getElementById('view-history'),

  // YouTube Loader
  ytForm: document.getElementById('yt-form'),
  ytInput: document.getElementById('yt-url-input'),
  ytError: document.getElementById('yt-error'),

  // Local Storage Imports
  dropZone: document.getElementById('drop-zone'),
  fileInput: document.getElementById('local-file-input'),
  browseBtn: document.getElementById('browse-btn'),
  importProgress: document.getElementById('import-progress-container'),
  importProgressBar: document.getElementById('import-progress-bar'),
  importProgressText: document.getElementById('import-progress-text'),

  // Lists Container
  recentsGrid: document.getElementById('recent-tracks-grid'),
  libraryTableBody: document.getElementById('library-table-body'),
  favoritesGrid: document.getElementById('favorites-grid'),
  historyList: document.getElementById('history-list'),
  clearHistoryBtn: document.getElementById('clear-history-btn'),

  // Bottom Player Bar
  playerTitle: document.getElementById('player-title'),
  playerArtist: document.getElementById('player-artist'),
  playerArt: document.getElementById('player-art'),
  playerFavBtn: document.getElementById('player-fav-btn'),
  playerPlayBtn: document.getElementById('player-play-btn'),
  playerPrevBtn: document.getElementById('player-prev-btn'),
  playerNextBtn: document.getElementById('player-next-btn'),
  playerShuffleBtn: document.getElementById('player-shuffle-btn'),
  playerRepeatBtn: document.getElementById('player-repeat-btn'),
  playerProgress: document.getElementById('player-progress'),
  playerCurrentTime: document.getElementById('player-current-time'),
  playerTotalTime: document.getElementById('player-total-time'),
  playerStars: document.getElementById('player-stars'),
  playerVideoToggleBtn: document.getElementById('player-video-toggle-btn'),
  playerStageToggleBtn: document.getElementById('player-stage-toggle-btn'),
  volumeBtn: document.getElementById('player-volume-btn'),
  volumeSlider: document.getElementById('player-volume-slider'),
  volumeHighIcon: document.getElementById('volume-high-icon'),
  volumeMuteIcon: document.getElementById('volume-mute-icon'),

  // Right Stage
  stagePanel: document.getElementById('stage-panel'),
  toggleStageView: document.getElementById('toggle-stage-view'),
  visualizerContainer: document.getElementById('visualizer-container'),
  visualizerCanvas: document.getElementById('visualizer-canvas'),
  visualizerVinyl: document.getElementById('visualizer-vinyl'),
  visualizerAlbumArt: document.getElementById('visualizer-album-art'),
  videoContainer: document.getElementById('video-container'),
  stageTrackTitle: document.getElementById('stage-track-title'),
  stageTrackArtist: document.getElementById('stage-track-artist'),
  stageStars: document.getElementById('stage-stars'),

  // Theme & Mobile layout elements
  themeToggleBtn: document.getElementById('theme-toggle-btn'),
  mobileThemeToggleBtn: document.getElementById('mobile-theme-toggle-btn'),
  mobileMenuBtn: document.getElementById('mobile-menu-btn'),
  mobileStageToggleBtn: document.getElementById('mobile-stage-toggle-btn'),
  sidebarOverlay: document.getElementById('sidebar-overlay'),
  sidebar: document.querySelector('.sidebar'),
  playerTrackInfo: document.querySelector('.player-track-info'),
};

// Initialize Application
async function init() {
  // Initialize IndexedDB
  await initDB();
  
  // Initialize Player
  player.init();
  
  // Initialize Visualizer canvas
  visualizer.init(DOM.visualizerCanvas);

  // Set up listeners
  setupTheme();
  setupNavigation();
  setupImports();
  setupPlayerControls();
  setupStateCallbacks();

  // Load Initial View Data
  await loadViews();
}

// Theme Setup and Toggling
function setupTheme() {
  // Check localStorage and initialize
  const savedTheme = localStorage.getItem('theme');
  if (savedTheme === 'light') {
    document.body.classList.add('light-theme');
  } else {
    document.body.classList.remove('light-theme');
  }

  const toggleTheme = () => {
    document.body.classList.toggle('light-theme');
    const currentTheme = document.body.classList.contains('light-theme') ? 'light' : 'dark';
    localStorage.setItem('theme', currentTheme);
  };

  if (DOM.themeToggleBtn) {
    DOM.themeToggleBtn.addEventListener('click', toggleTheme);
  }
  if (DOM.mobileThemeToggleBtn) {
    DOM.mobileThemeToggleBtn.addEventListener('click', toggleTheme);
  }
}

// Nav Menu Views Toggling & Mobile Drawers
function setupNavigation() {
  // Navigation tabs click listeners
  DOM.navItems.forEach(btn => {
    btn.addEventListener('click', () => {
      const view = btn.dataset.view;
      switchView(view);
      // Close sidebar drawer on mobile after navigation
      if (DOM.sidebar) DOM.sidebar.classList.remove('mobile-open');
      if (DOM.sidebarOverlay) DOM.sidebarOverlay.classList.remove('active');
    });
  });

  DOM.sidebarImportBtn.addEventListener('click', () => {
    switchView('home');
    DOM.fileInput.click();
    // Close sidebar drawer on mobile
    if (DOM.sidebar) DOM.sidebar.classList.remove('mobile-open');
    if (DOM.sidebarOverlay) DOM.sidebarOverlay.classList.remove('active');
  });

  // Mobile menu drawer open button
  if (DOM.mobileMenuBtn) {
    DOM.mobileMenuBtn.addEventListener('click', () => {
      if (DOM.sidebar) DOM.sidebar.classList.add('mobile-open');
      if (DOM.sidebarOverlay) DOM.sidebarOverlay.classList.add('active');
    });
  }

  // Mobile sidebar overlay close click
  if (DOM.sidebarOverlay) {
    DOM.sidebarOverlay.addEventListener('click', () => {
      if (DOM.sidebar) DOM.sidebar.classList.remove('mobile-open');
      DOM.sidebarOverlay.classList.remove('active');
    });
  }

  // Stage close drawer button (Desktop/General)
  DOM.toggleStageView.addEventListener('click', () => {
    DOM.app.classList.toggle('stage-collapsed');
    DOM.playerStageToggleBtn.classList.toggle('active', !DOM.app.classList.contains('stage-collapsed'));
  });

  // Stage open button (Desktop footer)
  DOM.playerStageToggleBtn.addEventListener('click', () => {
    DOM.app.classList.toggle('stage-collapsed');
    DOM.playerStageToggleBtn.classList.toggle('active', !DOM.app.classList.contains('stage-collapsed'));
  });

  // Mobile stage toggle button (header)
  if (DOM.mobileStageToggleBtn) {
    DOM.mobileStageToggleBtn.addEventListener('click', () => {
      DOM.app.classList.toggle('stage-collapsed');
      DOM.playerStageToggleBtn.classList.toggle('active', !DOM.app.classList.contains('stage-collapsed'));
    });
  }

  // Expand stage drawer on mobile when clicking player track info in bottom bar
  if (DOM.playerTrackInfo) {
    DOM.playerTrackInfo.addEventListener('click', () => {
      if (window.innerWidth <= 768) {
        DOM.app.classList.remove('stage-collapsed');
        DOM.playerStageToggleBtn.classList.add('active');
      }
    });
  }
}

function switchView(viewName) {
  activeView = viewName;
  DOM.navItems.forEach(btn => {
    btn.classList.toggle('active', btn.dataset.view === viewName);
  });
  DOM.viewPanels.forEach(panel => {
    panel.classList.toggle('active', panel.id === `view-${viewName}`);
  });
  loadViewData(viewName);
}

// Load data corresponding to selected view
async function loadViewData(viewName) {
  const tracks = await getAllTracks();
  
  if (viewName === 'home') {
    renderRecents(tracks.slice(0, 8));
  } else if (viewName === 'library') {
    renderLibraryTable(tracks);
    // Update queue to match library
    updateQueue(tracks);
  } else if (viewName === 'favorites') {
    const favorites = tracks.filter(t => t.isFavorite);
    renderFavorites(favorites);
    updateQueue(favorites);
  } else if (viewName === 'history') {
    const history = await getHistory();
    renderHistory(history);
  }
}

async function loadViews() {
  await loadViewData(activeView);
}

// Media file importers (local and YouTube)
function setupImports() {
  // YouTube Form Submit
  DOM.ytForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    DOM.ytError.textContent = '';
    const url = DOM.ytInput.value.trim();
    const videoId = extractYouTubeId(url);

    if (!videoId) {
      DOM.ytError.textContent = 'Invalid YouTube Link. Please copy a watch link or youtu.be link.';
      return;
    }

    try {
      DOM.ytInput.disabled = true;
      const loadBtn = DOM.ytForm.querySelector('button');
      loadBtn.disabled = true;
      loadBtn.querySelector('span').textContent = 'Fetching info...';

      const metadata = await fetchYouTubeMetadata(url);
      
      const track = {
        id: `youtube_${videoId}`,
        title: metadata.title,
        artist: metadata.artist,
        duration: 0, // YouTube duration will update once loaded in iframe player
        type: 'youtube',
        url: url,
        thumbnail: metadata.thumbnail,
        file: null
      };

      await addTrack(track);
      DOM.ytInput.value = '';
      await loadViews();
    } catch (err) {
      console.error(err);
      DOM.ytError.textContent = 'Error adding YouTube video. Please try again.';
    } finally {
      DOM.ytInput.disabled = false;
      const loadBtn = DOM.ytForm.querySelector('button');
      loadBtn.disabled = false;
      loadBtn.querySelector('span').textContent = 'Load Stream';
    }
  });

  // Local Browse Click
  DOM.browseBtn.addEventListener('click', () => DOM.fileInput.click());

  // Drag and Drop events
  DOM.dropZone.addEventListener('dragover', (e) => {
    e.preventDefault();
    DOM.dropZone.classList.add('dragover');
  });

  DOM.dropZone.addEventListener('dragleave', () => {
    DOM.dropZone.classList.remove('dragover');
  });

  DOM.dropZone.addEventListener('drop', async (e) => {
    e.preventDefault();
    DOM.dropZone.classList.remove('dragover');
    const files = e.dataTransfer.files;
    if (files.length > 0) {
      await handleLocalFiles(files);
    }
  });

  DOM.fileInput.addEventListener('change', async (e) => {
    const files = e.target.files;
    if (files.length > 0) {
      await handleLocalFiles(files);
      DOM.fileInput.value = ''; // Reset input
    }
  });
}

// Processes dropped/selected local media files
async function handleLocalFiles(files) {
  DOM.importProgress.classList.remove('hidden');
  const total = files.length;
  
  for (let i = 0; i < total; i++) {
    const file = files[i];
    DOM.importProgressText.textContent = `Importing file ${i + 1}/${total}: ${file.name}...`;
    DOM.importProgressBar.style.width = `${((i) / total) * 100}%`;

    try {
      const duration = await getLocalMediaDuration(file);
      
      const track = {
        id: `local_${Date.now()}_${Math.random().toString(36).substr(2, 5)}`,
        title: file.name.substring(0, file.name.lastIndexOf('.')) || file.name,
        artist: file.type.startsWith('video/') ? 'Local Video' : 'Local Audio',
        duration: duration,
        type: 'local',
        file: file,
        thumbnail: 'https://images.unsplash.com/photo-1511671782779-c97d3d27a1d4?w=200&auto=format&fit=crop&q=60',
        url: null
      };

      const savedTrack = await addTrack(track);
      localFileRegistry.set(savedTrack.id, file);
    } catch (e) {
      console.error('Error importing file:', file.name, e);
    }
  }

  DOM.importProgressBar.style.width = '100%';
  DOM.importProgressText.textContent = 'Import completed!';
  setTimeout(() => {
    DOM.importProgress.classList.add('hidden');
    DOM.importProgressBar.style.width = '0%';
  }, 1500);

  await loadViews();
}

// Get video/audio duration on client side using in-memory elements
function getLocalMediaDuration(file) {
  return new Promise((resolve) => {
    const isVideo = file.type.startsWith('video/');
    const el = document.createElement(isVideo ? 'video' : 'audio');
    const url = URL.createObjectURL(file);
    
    el.src = url;
    
    el.addEventListener('loadedmetadata', () => {
      URL.revokeObjectURL(url);
      resolve(el.duration || 0);
    });

    el.addEventListener('error', () => {
      URL.revokeObjectURL(url);
      resolve(0);
    });
  });
}

// Fetch YouTube oEmbed details via CORS-friendly noembed
async function fetchYouTubeMetadata(videoUrl) {
  try {
    const response = await fetch(`https://noembed.com/embed?url=${encodeURIComponent(videoUrl)}`);
    if (response.ok) {
      const data = await response.json();
      return {
        title: data.title || 'YouTube Music Link',
        artist: data.author_name || 'YouTube Artist',
        thumbnail: data.thumbnail_url || 'https://images.unsplash.com/photo-1511671782779-c97d3d27a1d4?w=200&auto=format&fit=crop&q=60'
      };
    }
  } catch (err) {
    console.warn('Could not load YouTube oEmbed metadata:', err);
  }
  return {
    title: 'YouTube Track',
    artist: 'Online Stream',
    thumbnail: 'https://images.unsplash.com/photo-1511671782779-c97d3d27a1d4?w=200&auto=format&fit=crop&q=60'
  };
}

// Queue Management
function updateQueue(tracks) {
  originalQueue = [...tracks];
  if (isShuffle) {
    queue = shuffleArray([...originalQueue]);
  } else {
    queue = [...originalQueue];
  }
  
  // Find new index of current playing track
  const current = player.getCurrentTrack();
  if (current) {
    currentIndex = queue.findIndex(t => t.id === current.id);
  } else {
    currentIndex = -1;
  }
}

function shuffleArray(array) {
  for (let i = array.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [array[i], array[j]] = [array[j], array[i]];
  }
  return array;
}

// Play state & bar controls setup
function setupPlayerControls() {
  // Play/Pause toggle click
  DOM.playerPlayBtn.addEventListener('click', () => {
    const track = player.getCurrentTrack();
    if (!track && queue.length > 0) {
      // Play first song in queue
      playTrackAt(0);
    } else {
      player.togglePlay();
    }
  });

  // Prev track
  DOM.playerPrevBtn.addEventListener('click', () => {
    if (queue.length === 0) return;
    
    // If more than 3 seconds in, restart track
    if (player.getCurrentTime() > 3) {
      player.seek(0);
      return;
    }

    let prevIdx = currentIndex - 1;
    if (prevIdx < 0) {
      prevIdx = repeatMode === 'all' ? queue.length - 1 : 0;
    }
    playTrackAt(prevIdx);
  });

  // Next track
  DOM.playerNextBtn.addEventListener('click', () => {
    playNextTrack();
  });

  // Shuffle toggle
  DOM.playerShuffleBtn.addEventListener('click', () => {
    isShuffle = !isShuffle;
    DOM.playerShuffleBtn.classList.toggle('active', isShuffle);
    DOM.playerShuffleBtn.title = isShuffle ? 'Shuffle (On)' : 'Shuffle';
    
    // Save current track and update list
    const current = player.getCurrentTrack();
    updateQueue(originalQueue);
  });

  // Repeat Mode Toggle
  DOM.playerRepeatBtn.addEventListener('click', () => {
    if (repeatMode === 'none') {
      repeatMode = 'all';
      DOM.playerRepeatBtn.classList.add('active');
      DOM.playerRepeatBtn.title = 'Repeat (All)';
      // Optional visual: add repeating badge/overlay if desired
    } else if (repeatMode === 'all') {
      repeatMode = 'one';
      DOM.playerRepeatBtn.classList.add('active');
      DOM.playerRepeatBtn.title = 'Repeat (One)';
      // Visual feedback: replace icon inner text or keep svg with dynamic colors
    } else {
      repeatMode = 'none';
      DOM.playerRepeatBtn.classList.remove('active');
      DOM.playerRepeatBtn.title = 'Repeat (Off)';
    }
    
    // Change svg class/color depending on mode
    updateRepeatUI();
  });

  // Scrubber scrubber slider
  DOM.playerProgress.addEventListener('input', (e) => {
    const val = parseFloat(e.target.value);
    player.seek(val);
  });

  // Volume control slider
  DOM.volumeSlider.addEventListener('input', (e) => {
    const val = parseInt(e.target.value);
    player.setVolume(val);
    updateVolumeUI(val, player.isMuted());
  });

  DOM.volumeBtn.addEventListener('click', () => {
    const isMute = player.toggleMute();
    updateVolumeUI(player.getVolume(), isMute);
  });

  // Star Rating Widget click bindings (mini stars & big stars)
  setupStarsWidget(DOM.playerStars, async (trackId, val) => {
    await updateTrackRating(trackId, val);
    refreshActiveTrackRating(val);
    await loadViews();
  });

  setupStarsWidget(DOM.stageStars, async (trackId, val) => {
    await updateTrackRating(trackId, val);
    refreshActiveTrackRating(val);
    await loadViews();
  });

  // Favorites toggle click in bottom bar
  DOM.playerFavBtn.addEventListener('click', async () => {
    const track = player.getCurrentTrack();
    if (!track) return;
    
    const updated = await toggleTrackFavorite(track.id);
    DOM.playerFavBtn.classList.toggle('active', updated.isFavorite);
    await loadViews();
  });

  // Clear History
  DOM.clearHistoryBtn.addEventListener('click', async () => {
    if (confirm('Are you sure you want to clear your play history?')) {
      await clearHistory();
      await loadViews();
    }
  });

  // Video Clip display toggler
  DOM.playerVideoToggleBtn.addEventListener('click', () => {
    isVideoMode = !isVideoMode;
    DOM.playerVideoToggleBtn.classList.toggle('active', isVideoMode);
    DOM.playerVideoToggleBtn.title = isVideoMode ? 'Video clips (On)' : 'Video clips';
    
    updateMediaDisplayPanel();
  });
}

function updateRepeatUI() {
  if (repeatMode === 'none') {
    DOM.playerRepeatBtn.classList.remove('active');
    DOM.playerRepeatBtn.style.color = '';
  } else if (repeatMode === 'all') {
    DOM.playerRepeatBtn.classList.add('active');
    DOM.playerRepeatBtn.style.color = 'var(--primary)';
  } else if (repeatMode === 'one') {
    DOM.playerRepeatBtn.classList.add('active');
    DOM.playerRepeatBtn.style.color = 'var(--accent-pink)';
  }
}

function updateVolumeUI(val, isMute) {
  DOM.volumeSlider.value = val;
  const isActuallyMute = isMute || val === 0;
  
  DOM.volumeHighIcon.classList.toggle('hidden', isActuallyMute);
  DOM.volumeMuteIcon.classList.toggle('hidden', !isActuallyMute);
}

// Media display toggling (video iframe/video vs. canvas visualizer)
function updateMediaDisplayPanel() {
  const current = player.getCurrentTrack();
  if (!current) return;

  const source = player.getActiveSource();
  const hasVideo = current.type === 'youtube' || (current.type === 'local' && source === 'local-video');

  if (isVideoMode && hasVideo) {
    // Show video player
    DOM.videoContainer.classList.remove('hidden');
    DOM.visualizerContainer.classList.add('hidden');

    const localVideo = document.getElementById('local-video-player');
    const ytPlaceholder = document.getElementById('youtube-player-placeholder');

    if (source === 'local-video') {
      localVideo.style.display = 'block';
      ytPlaceholder.style.display = 'none';
    } else if (source === 'youtube') {
      localVideo.style.display = 'none';
      ytPlaceholder.style.display = 'block';
    }
  } else {
    // Show canvas visualizer or album art fallback
    DOM.videoContainer.classList.add('hidden');
    DOM.visualizerContainer.classList.remove('hidden');
  }
}

function playTrackAt(idx) {
  if (idx < 0 || idx >= queue.length) return;
  currentIndex = idx;
  const track = queue[currentIndex];
  resolveAndPlay(track);
}

function playNextTrack() {
  if (queue.length === 0) return;
  
  let nextIdx = currentIndex + 1;
  if (nextIdx >= queue.length) {
    if (repeatMode === 'all') {
      nextIdx = 0;
    } else {
      player.stop();
      return;
    }
  }
  playTrackAt(nextIdx);
}

// Binds rating widgets events
function setupStarsWidget(container, onSetRating) {
  const stars = container.querySelectorAll('.star');
  
  stars.forEach(star => {
    star.addEventListener('mouseenter', () => {
      const val = parseInt(star.dataset.value);
      highlightStars(stars, val);
    });

    star.addEventListener('mouseleave', () => {
      const currentVal = parseInt(container.dataset.rating || 0);
      highlightStars(stars, currentVal);
    });

    star.addEventListener('click', () => {
      const trackId = container.dataset.trackId;
      if (!trackId) return;
      const val = parseInt(star.dataset.value);
      container.dataset.rating = val;
      onSetRating(trackId, val);
    });
  });
}

function highlightStars(starsList, rating) {
  starsList.forEach(s => {
    const val = parseInt(s.dataset.value);
    s.classList.toggle('active', val <= rating);
    s.classList.toggle('hovered', val <= rating);
  });
}

function refreshActiveTrackRating(rating) {
  DOM.playerStars.dataset.rating = rating;
  DOM.stageStars.dataset.rating = rating;
  highlightStars(DOM.playerStars.querySelectorAll('.star'), rating);
  highlightStars(DOM.stageStars.querySelectorAll('.star'), rating);
}

// Binds player callbacks to update UI
function setupStateCallbacks() {
  // 1. Time Update callback
  player.on('timeUpdate', (current, duration) => {
    // If Youtube metadata was missing duration, update database once duration is fetched
    const activeTrack = player.getCurrentTrack();
    if (activeTrack && activeTrack.type === 'youtube' && activeTrack.duration === 0 && duration > 0) {
      activeTrack.duration = duration;
      addTrack(activeTrack).then(() => loadViews());
    }

    if (duration > 0) {
      const percent = (current / duration) * 100;
      DOM.playerProgress.value = percent;
      DOM.playerCurrentTime.textContent = formatTime(current);
      DOM.playerTotalTime.textContent = formatTime(duration);
    } else {
      DOM.playerProgress.value = 0;
      DOM.playerCurrentTime.textContent = formatTime(current);
      DOM.playerTotalTime.textContent = '--:--';
    }
  });

  // 2. Track play start
  player.on('trackStart', async (track) => {
    // Update player panel metadata
    DOM.playerTitle.textContent = track.title;
    DOM.playerArtist.textContent = track.artist;
    DOM.playerFavBtn.classList.toggle('active', track.isFavorite);
    
    // Set active values for rating widgets
    DOM.playerStars.dataset.trackId = track.id;
    DOM.playerStars.dataset.rating = track.rating || 0;
    highlightStars(DOM.playerStars.querySelectorAll('.star'), track.rating || 0);

    DOM.stageStars.dataset.trackId = track.id;
    DOM.stageStars.dataset.rating = track.rating || 0;
    highlightStars(DOM.stageStars.querySelectorAll('.star'), track.rating || 0);

    // Update Right Stage Info
    DOM.stageTrackTitle.textContent = track.title;
    DOM.stageTrackArtist.textContent = track.artist;
    
    // Set artwork
    const artUrl = track.thumbnail || 'https://images.unsplash.com/photo-1511671782779-c97d3d27a1d4?w=500&auto=format&fit=crop&q=60';
    DOM.playerArt.src = artUrl;
    DOM.visualizerAlbumArt.src = artUrl;

    // Save playing event to history
    await addToHistory(track.id);
    
    // Auto expand Stage drawer if closed and user starts a song (great UX!)
    if (DOM.app.classList.contains('stage-collapsed')) {
      DOM.app.classList.remove('stage-collapsed');
      DOM.playerStageToggleBtn.classList.add('active');
    }

    // Refresh view states
    await loadViews();

    // Toggle active playing track highlight row in library list
    const rows = DOM.libraryTableBody.querySelectorAll('tr');
    rows.forEach(r => {
      r.classList.toggle('active-track', r.dataset.trackId === track.id);
    });

    // Determine and load appropriate video screen/visualizer
    updateMediaDisplayPanel();

    // Start Canvas animations
    visualizer.start(player);
  });

  // 3. Play state changes (play/pause toggle icon)
  player.on('stateChange', (isPlaying) => {
    DOM.playerPlayBtn.querySelector('#play-icon').classList.toggle('hidden', isPlaying);
    DOM.playerPlayBtn.querySelector('#pause-icon').classList.toggle('hidden', !isPlaying);
    
    DOM.visualizerVinyl.classList.toggle('playing', isPlaying);
  });

  // 4. Track ended
  player.on('trackEnd', () => {
    if (repeatMode === 'one') {
      player.play(player.getCurrentTrack());
    } else {
      playNextTrack();
    }
  });

  // YouTube API listener
  player.setYTReadyCallback(() => {
    console.log('Main: YouTube integration online');
  });
}

// Lists Builders & HTML Templates

// 1. Recents cards grid builder
function renderRecents(tracks) {
  DOM.recentsGrid.innerHTML = '';
  
  if (tracks.length === 0) {
    DOM.recentsGrid.innerHTML = `
      <div class="empty-state">
        <p>No tracks imported yet. Load some music to populate this list.</p>
      </div>
    `;
    return;
  }

  tracks.forEach(track => {
    const card = document.createElement('div');
    card.className = 'track-card';
    card.dataset.trackId = track.id;

    const current = player.getCurrentTrack();
    const isCurrent = current && current.id === track.id;

    card.innerHTML = `
      <div class="track-card-art">
        <img src="${track.thumbnail || 'https://images.unsplash.com/photo-1511671782779-c97d3d27a1d4?w=200&auto=format&fit=crop&q=60'}" alt="">
        <button class="track-card-play-btn" title="Play">
          <svg viewBox="0 0 24 24" fill="currentColor" width="18" height="18">
            <polygon points="5 3 19 12 5 21 5 3"/>
          </svg>
        </button>
      </div>
      <div class="track-card-info">
        <div class="track-card-title ${isCurrent ? 'gradient-text' : ''}">${escapeHTML(track.title)}</div>
        <div class="track-card-artist">${escapeHTML(track.artist)}</div>
        <div class="track-card-meta">
          <span class="source-badge ${track.type === 'youtube' ? 'youtube' : 'local'}">${track.type}</span>
          <span>${formatTime(track.duration)}</span>
        </div>
      </div>
    `;

    // Click play card
    card.addEventListener('click', (e) => {
      // Don't play if they clicked a button on the card if any
      if (e.target.closest('.track-card-play-btn')) {
        playTrack(track, tracks);
        return;
      }
      playTrack(track, tracks);
    });

    DOM.recentsGrid.appendChild(card);
  });
}

// 2. Library tracks table builder
function renderLibraryTable(tracks) {
  DOM.libraryTableBody.innerHTML = '';
  
  if (tracks.length === 0) {
    DOM.libraryTableBody.innerHTML = `
      <tr>
        <td colspan="6" class="empty-state">
          <p>Your library is empty. Import media or stream from YouTube above.</p>
        </td>
      </tr>
    `;
    return;
  }

  const current = player.getCurrentTrack();

  tracks.forEach((track, index) => {
    const tr = document.createElement('tr');
    tr.dataset.trackId = track.id;
    if (current && current.id === track.id) {
      tr.className = 'active-track';
    }

    tr.innerHTML = `
      <td>${index + 1}</td>
      <td class="table-track-title-cell">
        <img class="table-track-art" src="${track.thumbnail || 'https://images.unsplash.com/photo-1511671782779-c97d3d27a1d4?w=80&auto=format&fit=crop&q=60'}">
        <div class="table-track-title-info">
          <span class="table-track-title">${escapeHTML(track.title)}</span>
          <span class="table-track-artist">${escapeHTML(track.artist)}</span>
        </div>
      </td>
      <td>
        <span class="source-badge ${track.type === 'youtube' ? 'youtube' : 'local'}">${track.type}</span>
      </td>
      <td>
        <div class="star-rating static-stars" data-rating="${track.rating}">
          ${getStaticStarsHTML(track.rating)}
        </div>
      </td>
      <td>${formatTime(track.duration)}</td>
      <td>
        <div style="display: flex; gap: 8px;">
          <button class="btn-icon favorite-btn ${track.isFavorite ? 'active' : ''}" title="Favorite">
            <svg viewBox="0 0 24 24" fill="${track.isFavorite ? 'currentColor' : 'none'}" stroke="currentColor" stroke-width="2" width="16" height="16">
              <path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z"/>
            </svg>
          </button>
          <button class="btn-icon trash-btn" title="Delete Track">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" width="16" height="16"><polyline points="3 6 5 6 21 6"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/><line x1="10" y1="11" x2="10" y2="17"/><line x1="14" y1="11" x2="14" y2="17"/></svg>
          </button>
        </div>
      </td>
    `;

    // Row play click
    tr.addEventListener('click', (e) => {
      // Ignore click if user clicks specific button
      if (e.target.closest('.favorite-btn')) {
        handleRowFavoriteToggle(track.id);
        return;
      }
      if (e.target.closest('.trash-btn')) {
        handleRowDelete(track.id, track.title);
        return;
      }
      playTrack(track, tracks);
    });

    DOM.libraryTableBody.appendChild(tr);
  });
}

// 3. Favorites tracks builder
function renderFavorites(tracks) {
  DOM.favoritesGrid.innerHTML = '';
  
  if (tracks.length === 0) {
    DOM.favoritesGrid.innerHTML = `
      <div class="empty-state">
        <p>No favorites yet. Tap the heart button in the player bar on any song to add it here!</p>
      </div>
    `;
    return;
  }

  tracks.forEach(track => {
    const card = document.createElement('div');
    card.className = 'track-card';
    card.dataset.trackId = track.id;

    const current = player.getCurrentTrack();
    const isCurrent = current && current.id === track.id;

    card.innerHTML = `
      <div class="track-card-art">
        <img src="${track.thumbnail || 'https://images.unsplash.com/photo-1511671782779-c97d3d27a1d4?w=200&auto=format&fit=crop&q=60'}" alt="">
        <button class="track-card-play-btn" title="Play">
          <svg viewBox="0 0 24 24" fill="currentColor" width="18" height="18">
            <polygon points="5 3 19 12 5 21 5 3"/>
          </svg>
        </button>
      </div>
      <div class="track-card-info">
        <div class="track-card-title ${isCurrent ? 'gradient-text' : ''}">${escapeHTML(track.title)}</div>
        <div class="track-card-artist">${escapeHTML(track.artist)}</div>
        <div class="track-card-meta">
          <span class="source-badge ${track.type === 'youtube' ? 'youtube' : 'local'}">${track.type}</span>
          <span>${formatTime(track.duration)}</span>
        </div>
      </div>
    `;

    card.addEventListener('click', (e) => {
      playTrack(track, tracks);
    });

    DOM.favoritesGrid.appendChild(card);
  });
}

// 4. History view list builder
function renderHistory(historyEntries) {
  DOM.historyList.innerHTML = '';
  
  if (historyEntries.length === 0) {
    DOM.historyList.innerHTML = `
      <div class="empty-state">
        <p>No play history. Start listening to build a timeline of your favorite tracks!</p>
      </div>
    `;
    return;
  }

  historyEntries.forEach(entry => {
    const item = document.createElement('div');
    item.className = 'history-item';
    item.dataset.trackId = entry.track.id;

    const timeString = formatHistoryTimestamp(entry.playedAt);

    item.innerHTML = `
      <div class="history-item-left">
        <img class="history-item-art" src="${entry.track.thumbnail || 'https://images.unsplash.com/photo-1511671782779-c97d3d27a1d4?w=80&auto=format&fit=crop&q=60'}">
        <div class="history-item-details">
          <span class="history-item-title">${escapeHTML(entry.track.title)}</span>
          <span class="history-item-artist">${escapeHTML(entry.track.artist)}</span>
        </div>
      </div>
      <div class="history-item-right">
        <span class="source-badge ${entry.track.type === 'youtube' ? 'youtube' : 'local'}">${entry.track.type}</span>
        <span class="history-item-time" title="${new Date(entry.playedAt).toLocaleString()}">${timeString}</span>
      </div>
    `;

    item.addEventListener('click', () => {
      // Replay if available
      if (entry.track.type !== 'unknown') {
        // Find in full tracks list to make sure we have file Blob
        getAllTracks().then(tracks => {
          const track = tracks.find(t => t.id === entry.track.id);
          if (track) {
            playTrack(track, tracks);
          } else {
            alert('Source file has been deleted from library.');
          }
        });
      } else {
        alert('This file is no longer in your library.');
      }
    });

    DOM.historyList.appendChild(item);
  });
}

// Table row quick buttons actions
async function handleRowFavoriteToggle(id) {
  const updated = await toggleTrackFavorite(id);
  const current = player.getCurrentTrack();
  if (current && current.id === id) {
    DOM.playerFavBtn.classList.toggle('active', updated.isFavorite);
  }
  await loadViews();
}

async function handleRowDelete(id, title) {
  if (confirm(`Remove "${title}" from your library? This will delete the file data from browser storage.`)) {
    const current = player.getCurrentTrack();
    if (current && current.id === id) {
      player.stop();
    }
    await deleteTrack(id);
    await loadViews();
  }
}

// Utility: Trigger queue updating and starts play
function playTrack(track, tracksSourceList) {
  updateQueue(tracksSourceList);
  
  // Find playing index in the current active queue
  currentIndex = queue.findIndex(t => t.id === track.id);
  if (currentIndex !== -1) {
    resolveAndPlay(queue[currentIndex]);
  }
}

function resolveAndPlay(track) {
  if (track.type === 'local') {
    const file = localFileRegistry.get(track.id);
    if (file) {
      track.file = file;
      player.play(track);
    } else {
      promptForLocalFile(track);
    }
  } else {
    player.play(track);
  }
}

function promptForLocalFile(track) {
  // Create modal elements dynamically
  const modal = document.createElement('div');
  modal.className = 'modal-overlay';
  modal.style.cssText = `
    position: fixed;
    top: 0;
    left: 0;
    width: 100vw;
    height: 100vh;
    background: rgba(6, 4, 10, 0.85);
    backdrop-filter: blur(12px);
    display: flex;
    align-items: center;
    justify-content: center;
    z-index: 1000;
    animation: fadeIn 0.3s ease;
  `;

  const modalContent = document.createElement('div');
  modalContent.className = 'card glass-card';
  modalContent.style.cssText = `
    max-width: 480px;
    width: 90%;
    padding: 32px;
    display: flex;
    flex-direction: column;
    gap: 20px;
    align-items: center;
    text-align: center;
    border: 1px solid var(--border-color);
    box-shadow: 0 20px 40px rgba(0,0,0,0.6);
  `;

  modalContent.innerHTML = `
    <div class="card-icon-container local-bg" style="width: 64px; height: 64px; border-radius: 50%; display: flex; align-items: center; justify-content: center; background: rgba(6, 182, 212, 0.1); color: var(--secondary);">
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" width="28" height="28">
        <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/>
        <polyline points="17 8 12 3 7 8"/>
        <line x1="12" y1="3" x2="12" y2="15"/>
      </svg>
    </div>
    <h2 class="gradient-text" style="font-size: 24px; margin-top: 4px;">Offline Permission Required</h2>
    <p style="color: var(--text-muted); font-size: 14px; line-height: 1.5; margin: 0;">
      To play <strong>"${escapeHTML(track.title)}"</strong> offline, please select the original file from your local storage. BeatStream does not store your files on browser disk.
    </p>
    <input type="file" id="modal-file-picker" accept="audio/*,video/*" style="display: none;" />
    <div style="display: flex; gap: 12px; width: 100%; margin-top: 8px;">
      <button class="btn btn-secondary" id="modal-cancel-btn" style="flex: 1;">Cancel</button>
      <button class="btn btn-primary" id="modal-select-btn" style="flex: 1;">Select File</button>
    </div>
  `;

  modal.appendChild(modalContent);
  document.body.appendChild(modal);

  const picker = modal.querySelector('#modal-file-picker');
  const cancelBtn = modal.querySelector('#modal-cancel-btn');
  const selectBtn = modal.querySelector('#modal-select-btn');

  selectBtn.addEventListener('click', () => picker.click());
  cancelBtn.addEventListener('click', () => {
    document.body.removeChild(modal);
  });

  picker.addEventListener('change', (e) => {
    const file = e.target.files[0];
    if (file) {
      localFileRegistry.set(track.id, file);
      track.file = file;
      document.body.removeChild(modal);
      player.play(track);
    }
  });
}

// Helpers

function formatTime(seconds) {
  if (isNaN(seconds) || seconds === null) return '0:00';
  const mins = Math.floor(seconds / 60);
  const secs = Math.floor(seconds % 60);
  return `${mins}:${secs.toString().padStart(2, '0')}`;
}

function formatHistoryTimestamp(playedAt) {
  const diffMs = Date.now() - playedAt;
  const diffMins = Math.floor(diffMs / 60000);
  
  if (diffMins < 1) return 'Just now';
  if (diffMins < 60) return `${diffMins}m ago`;
  
  const diffHours = Math.floor(diffMins / 60);
  if (diffHours < 24) return `${diffHours}h ago`;

  const date = new Date(playedAt);
  return date.toLocaleDateString(undefined, { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' });
}

function escapeHTML(str) {
  if (!str) return '';
  return str.replace(/[&<>'"]/g, 
    tag => ({
      '&': '&amp;',
      '<': '&lt;',
      '>': '&gt;',
      "'": '&#39;',
      '"': '&quot;'
    }[tag] || tag)
  );
}

function getStaticStarsHTML(rating) {
  let html = '';
  for (let i = 1; i <= 5; i++) {
    html += `<span class="star ${i <= rating ? 'active' : ''}">&#9733;</span>`;
  }
  return html;
}

// Run init when DOM is loaded
window.addEventListener('DOMContentLoaded', init);
