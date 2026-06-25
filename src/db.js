const DB_NAME = 'BeatStreamDB';
const DB_VERSION = 1;

let dbInstance = null;

export function initDB() {
  return new Promise((resolve, reject) => {
    if (dbInstance) {
      resolve(dbInstance);
      return;
    }

    const request = indexedDB.open(DB_NAME, DB_VERSION);

    request.onerror = (event) => {
      console.error('Database failed to open:', event.target.error);
      reject(event.target.error);
    };

    request.onsuccess = (event) => {
      dbInstance = event.target.result;
      console.log('Database opened successfully');
      resolve(dbInstance);
    };

    request.onupgradeneeded = (event) => {
      const db = event.target.result;

      // Tracks Object Store
      if (!db.objectStoreNames.contains('tracks')) {
        const trackStore = db.createObjectStore('tracks', { keyPath: 'id' });
        trackStore.createIndex('type', 'type', { unique: false });
        trackStore.createIndex('isFavorite', 'isFavorite', { unique: false });
        trackStore.createIndex('rating', 'rating', { unique: false });
        trackStore.createIndex('addedAt', 'addedAt', { unique: false });
      }

      // History Object Store
      if (!db.objectStoreNames.contains('history')) {
        const historyStore = db.createObjectStore('history', { keyPath: 'id', autoIncrement: true });
        historyStore.createIndex('trackId', 'trackId', { unique: false });
        historyStore.createIndex('playedAt', 'playedAt', { unique: false });
      }
    };
  });
}

// Helper to execute operations with transaction promise wrapping
function getStore(storeName, mode = 'readonly') {
  return initDB().then((db) => {
    const tx = db.transaction(storeName, mode);
    const store = tx.objectStore(storeName);
    return { store, tx };
  });
}

export function addTrack(track) {
  return new Promise((resolve, reject) => {
    const defaultTrack = {
      rating: 0,
      isFavorite: false,
      addedAt: Date.now(),
      playCount: 0,
      lastPlayed: 0,
      ...track
    };

    // Do not store binary file Blobs in IndexedDB
    const trackToSave = { ...defaultTrack };
    delete trackToSave.file;

    getStore('tracks', 'readwrite')
      .then(({ store, tx }) => {
        const request = store.put(trackToSave);
        
        request.onsuccess = () => {
          resolve(defaultTrack);
        };
        request.onerror = (e) => {
          reject(e.target.error);
        };
      })
      .catch(reject);
  });
}

export function getTrack(id) {
  return new Promise((resolve, reject) => {
    getStore('tracks', 'readonly')
      .then(({ store }) => {
        const request = store.get(id);
        request.onsuccess = () => resolve(request.result);
        request.onerror = (e) => reject(e.target.error);
      })
      .catch(reject);
  });
}

export function getAllTracks() {
  return new Promise((resolve, reject) => {
    getStore('tracks', 'readonly')
      .then(({ store }) => {
        const request = store.getAll();
        request.onsuccess = () => {
          // Sort tracks by addedAt descending
          const tracks = request.result || [];
          tracks.sort((a, b) => b.addedAt - a.addedAt);
          resolve(tracks);
        };
        request.onerror = (e) => reject(e.target.error);
      })
      .catch(reject);
  });
}

export function deleteTrack(id) {
  return new Promise((resolve, reject) => {
    getStore('tracks', 'readwrite')
      .then(({ store }) => {
        const request = store.delete(id);
        request.onsuccess = () => resolve(true);
        request.onerror = (e) => reject(e.target.error);
      })
      .catch(reject);
  });
}

export function updateTrackRating(id, rating) {
  return new Promise((resolve, reject) => {
    getStore('tracks', 'readwrite')
      .then(({ store }) => {
        const getRequest = store.get(id);
        getRequest.onsuccess = () => {
          const track = getRequest.result;
          if (!track) {
            reject(new Error('Track not found'));
            return;
          }
          track.rating = rating;
          const updateRequest = store.put(track);
          updateRequest.onsuccess = () => resolve(track);
          updateRequest.onerror = (e) => reject(e.target.error);
        };
        getRequest.onerror = (e) => reject(e.target.error);
      })
      .catch(reject);
  });
}

export function toggleTrackFavorite(id) {
  return new Promise((resolve, reject) => {
    getStore('tracks', 'readwrite')
      .then(({ store }) => {
        const getRequest = store.get(id);
        getRequest.onsuccess = () => {
          const track = getRequest.result;
          if (!track) {
            reject(new Error('Track not found'));
            return;
          }
          track.isFavorite = !track.isFavorite;
          const updateRequest = store.put(track);
          updateRequest.onsuccess = () => resolve(track);
          updateRequest.onerror = (e) => reject(e.target.error);
        };
        getRequest.onerror = (e) => reject(e.target.error);
      })
      .catch(reject);
  });
}

export function addToHistory(trackId) {
  return new Promise((resolve, reject) => {
    // 1. Add entry to history store
    // 2. Increment playCount and update lastPlayed in tracks store
    initDB().then((db) => {
      const tx = db.transaction(['tracks', 'history'], 'readwrite');
      const trackStore = tx.objectStore('tracks');
      const historyStore = tx.objectStore('history');

      const playedAt = Date.now();
      const historyEntry = { trackId, playedAt };

      historyStore.add(historyEntry);

      const getRequest = trackStore.get(trackId);
      getRequest.onsuccess = () => {
        const track = getRequest.result;
        if (track) {
          track.playCount = (track.playCount || 0) + 1;
          track.lastPlayed = playedAt;
          trackStore.put(track);
        }
      };

      tx.oncomplete = () => {
        resolve(playedAt);
      };

      tx.onerror = (e) => {
        reject(tx.error);
      };
    }).catch(reject);
  });
}

export function getHistory() {
  return new Promise((resolve, reject) => {
    initDB().then((db) => {
      const tx = db.transaction(['tracks', 'history'], 'readonly');
      const trackStore = tx.objectStore('tracks');
      const historyStore = tx.objectStore('history');

      const historyRequest = historyStore.getAll();
      
      historyRequest.onsuccess = () => {
        const historyEntries = historyRequest.result || [];
        // Sort history by playedAt descending (newest first)
        historyEntries.sort((a, b) => b.playedAt - a.playedAt);

        // Fetch tracks metadata for history entries
        const trackRequests = historyEntries.map(entry => {
          return new Promise((res) => {
            const trackRequest = trackStore.get(entry.trackId);
            trackRequest.onsuccess = () => {
              res({
                historyId: entry.id,
                playedAt: entry.playedAt,
                track: trackRequest.result || {
                  id: entry.trackId,
                  title: 'Unknown Track (Deleted)',
                  artist: 'Unknown Artist',
                  type: 'unknown',
                  duration: 0,
                  rating: 0,
                  isFavorite: false
                }
              });
            };
            trackRequest.onerror = () => {
              res({
                historyId: entry.id,
                playedAt: entry.playedAt,
                track: {
                  id: entry.trackId,
                  title: 'Unknown Track (Deleted)',
                  artist: 'Unknown Artist',
                  type: 'unknown',
                  duration: 0,
                  rating: 0,
                  isFavorite: false
                }
              });
            };
          });
        });

        Promise.all(trackRequests).then(resolve);
      };

      historyRequest.onerror = (e) => reject(e.target.error);
    }).catch(reject);
  });
}

export function clearHistory() {
  return new Promise((resolve, reject) => {
    getStore('history', 'readwrite')
      .then(({ store }) => {
        const request = store.clear();
        request.onsuccess = () => resolve(true);
        request.onerror = (e) => reject(e.target.error);
      })
      .catch(reject);
  });
}
