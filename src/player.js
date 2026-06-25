let ytPlayer = null;
let ytPlayerReady = false;
let onYTReadyCallback = null;

// Attach standard YT player callback to window
window.onYouTubeIframeAPIReady = () => {
  ytPlayer = new YT.Player('youtube-player-placeholder', {
    height: '100%',
    width: '100%',
    videoId: '',
    playerVars: {
      autoplay: 0,
      controls: 1, // Let users seek on the iframe if they want
      disablekb: 0,
      fs: 1,
      modestbranding: 1,
      rel: 0,
      showinfo: 0,
      iv_load_policy: 3
    },
    events: {
      onReady: () => {
        ytPlayerReady = true;
        console.log('YouTube Player ready');
        if (onYTReadyCallback) {
          onYTReadyCallback();
        }
      },
      onStateChange: (event) => {
        handleYTStateChange(event.data);
      }
    }
  });
};

// Player states
let activeSource = null; // 'local-audio', 'local-video', 'youtube'
let currentTrack = null;
let volume = 80; // 0 to 100
let isMuted = false;
let progressInterval = null;
let currentObjectUrl = null;

// HTML Elements
let audioEl = null;
let videoEl = null;

// Event Listeners
const listeners = {
  timeUpdate: [],
  trackStart: [],
  stateChange: [],
  trackEnd: []
};

export const player = {
  init() {
    audioEl = document.getElementById('local-audio-player');
    videoEl = document.getElementById('local-video-player');

    if (!audioEl || !videoEl) {
      console.error('Player elements not found in DOM');
      return;
    }

    // Bind HTML5 events
    audioEl.addEventListener('timeupdate', handleHTML5TimeUpdate);
    audioEl.addEventListener('ended', handleTrackEnded);
    audioEl.addEventListener('play', () => fire('stateChange', true));
    audioEl.addEventListener('pause', () => fire('stateChange', false));

    videoEl.addEventListener('timeupdate', handleHTML5TimeUpdate);
    videoEl.addEventListener('ended', handleTrackEnded);
    videoEl.addEventListener('play', () => fire('stateChange', true));
    videoEl.addEventListener('pause', () => fire('stateChange', false));

    // Start progress poller for YouTube (since YT doesn't have a direct 'timeupdate' event)
    startYTProgressPoller();
  },

  on(event, callback) {
    if (listeners[event]) {
      listeners[event].push(callback);
    }
  },

  setYTReadyCallback(cb) {
    onYTReadyCallback = cb;
    if (ytPlayerReady) cb();
  },

  isYTReady() {
    return ytPlayerReady;
  },

  play(track) {
    if (!track) return;
    
    // Stop any active playing element
    this.stop();
    currentTrack = track;
    fire('trackStart', track);

    if (track.type === 'youtube') {
      activeSource = 'youtube';
      
      // Extract video ID from URL or use the ID directly
      const videoId = extractYouTubeId(track.url) || track.url;
      
      if (ytPlayerReady && ytPlayer && ytPlayer.loadVideoById) {
        ytPlayer.loadVideoById({
          videoId: videoId,
          startSeconds: 0
        });
        ytPlayer.setVolume(isMuted ? 0 : volume);
        fire('stateChange', true);
      } else {
        console.warn('YouTube Player API not ready yet. Retrying in 1s...');
        setTimeout(() => this.play(track), 1000);
      }
    } else if (track.type === 'local') {
      // Local media: Check MIME type to split audio/video
      const isVideo = track.file && track.file.type.startsWith('video/');
      cleanupObjectUrl();
      
      currentObjectUrl = URL.createObjectURL(track.file);

      if (isVideo) {
        activeSource = 'local-video';
        videoEl.src = currentObjectUrl;
        videoEl.volume = isMuted ? 0 : volume / 100;
        videoEl.play().catch(console.error);
      } else {
        activeSource = 'local-audio';
        audioEl.src = currentObjectUrl;
        audioEl.volume = isMuted ? 0 : volume / 100;
        audioEl.play().catch(console.error);
      }
    }
  },

  togglePlay() {
    if (!currentTrack) return;

    if (this.isPlaying()) {
      this.pause();
    } else {
      this.resume();
    }
  },

  pause() {
    if (activeSource === 'youtube' && ytPlayerReady && ytPlayer.pauseVideo) {
      ytPlayer.pauseVideo();
      fire('stateChange', false);
    } else if (activeSource === 'local-audio') {
      audioEl.pause();
    } else if (activeSource === 'local-video') {
      videoEl.pause();
    }
  },

  resume() {
    if (activeSource === 'youtube' && ytPlayerReady && ytPlayer.playVideo) {
      ytPlayer.playVideo();
      fire('stateChange', true);
    } else if (activeSource === 'local-audio') {
      audioEl.play().catch(console.error);
    } else if (activeSource === 'local-video') {
      videoEl.play().catch(console.error);
    }
  },

  stop() {
    this.pause();
    
    if (activeSource === 'youtube' && ytPlayerReady && ytPlayer.stopVideo) {
      ytPlayer.stopVideo();
    }
    
    cleanupObjectUrl();
    if (audioEl) audioEl.src = '';
    if (videoEl) videoEl.src = '';
    
    activeSource = null;
  },

  seek(percent) {
    const duration = this.getDuration();
    if (!duration) return;
    
    const seconds = (percent / 100) * duration;

    if (activeSource === 'youtube' && ytPlayerReady && ytPlayer.seekTo) {
      ytPlayer.seekTo(seconds, true);
    } else if (activeSource === 'local-audio') {
      audioEl.currentTime = seconds;
    } else if (activeSource === 'local-video') {
      videoEl.currentTime = seconds;
    }
  },

  setVolume(val) {
    volume = Math.max(0, Math.min(100, val));
    
    if (activeSource === 'youtube' && ytPlayerReady && ytPlayer.setVolume) {
      ytPlayer.setVolume(isMuted ? 0 : volume);
    }
    
    const decimalVolume = isMuted ? 0 : volume / 100;
    if (audioEl) audioEl.volume = decimalVolume;
    if (videoEl) videoEl.volume = decimalVolume;
  },

  getVolume() {
    return volume;
  },

  toggleMute() {
    isMuted = !isMuted;
    this.setVolume(volume);
    return isMuted;
  },

  isMuted() {
    return isMuted;
  },

  isPlaying() {
    if (activeSource === 'youtube' && ytPlayerReady && ytPlayer.getPlayerState) {
      return ytPlayer.getPlayerState() === 1; // 1 = PLAYING
    } else if (activeSource === 'local-audio') {
      return !audioEl.paused;
    } else if (activeSource === 'local-video') {
      return !videoEl.paused;
    }
    return false;
  },

  getCurrentTime() {
    if (activeSource === 'youtube' && ytPlayerReady && ytPlayer.getCurrentTime) {
      return ytPlayer.getCurrentTime() || 0;
    } else if (activeSource === 'local-audio') {
      return audioEl.currentTime || 0;
    } else if (activeSource === 'local-video') {
      return videoEl.currentTime || 0;
    }
    return 0;
  },

  getDuration() {
    if (activeSource === 'youtube' && ytPlayerReady && ytPlayer.getDuration) {
      return ytPlayer.getDuration() || 0;
    } else if (activeSource === 'local-audio') {
      return audioEl.duration || 0;
    } else if (activeSource === 'local-video') {
      return videoEl.duration || 0;
    }
    return 0;
  },

  getActiveSource() {
    return activeSource;
  },

  getCurrentTrack() {
    return currentTrack;
  },

  getAudioElement() {
    return audioEl;
  }
};

// Event emitter helper
function fire(event, ...args) {
  if (listeners[event]) {
    listeners[event].forEach(cb => cb(...args));
  }
}

// Local HTML5 progress handlers
function handleHTML5TimeUpdate(event) {
  const el = event.target;
  fire('timeUpdate', el.currentTime, el.duration || 0);
}

// Track end handlers
function handleTrackEnded() {
  fire('trackEnd');
}

// YouTube progress poller (since YT has no timeupdate event)
function startYTProgressPoller() {
  if (progressInterval) clearInterval(progressInterval);
  
  progressInterval = setInterval(() => {
    if (activeSource === 'youtube' && ytPlayerReady && ytPlayer.getCurrentTime) {
      const cur = ytPlayer.getCurrentTime() || 0;
      const dur = ytPlayer.getDuration() || 0;
      if (ytPlayer.getPlayerState() === 1) { // Only update UI when playing
        fire('timeUpdate', cur, dur);
      }
    }
  }, 250);
}

// YouTube state change mapper
function handleYTStateChange(state) {
  // YT.PlayerState.ENDED = 0
  // YT.PlayerState.PLAYING = 1
  // YT.PlayerState.PAUSED = 2
  
  if (state === 0) {
    handleTrackEnded();
  } else if (state === 1) {
    fire('stateChange', true);
  } else if (state === 2) {
    fire('stateChange', false);
  }
}

// Utility: Extract YouTube ID from link
export function extractYouTubeId(url) {
  if (!url) return null;
  const regExp = /^.*(youtu.be\/|v\/|u\/\w\/|embed\/|watch\?v=|\&v=)([^#\&\?]*).*/;
  const match = url.match(regExp);
  return (match && match[2].length === 11) ? match[2] : null;
}

function cleanupObjectUrl() {
  if (currentObjectUrl) {
    URL.revokeObjectURL(currentObjectUrl);
    currentObjectUrl = null;
  }
}
