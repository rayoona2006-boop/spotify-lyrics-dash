// src/App.jsx
import React, { useState, useEffect, useRef } from 'react';
import { redirectToSpotifyAuth } from './spotifyAuth';

const apiDomain = 'api.spotify.com';
const SPOTIFY_API_BASE = `https://${apiDomain}/v1/me/player`;

export default function App() {
  const [token, setToken] = useState(localStorage.getItem('spotify_access_token'));
  const [playbackState, setPlaybackState] = useState(null);
  const [lyrics, setLyrics] = useState([]);
  const [currentLineIndex, setCurrentLineIndex] = useState(-1);
  const [currentTrackId, setCurrentTrackId] = useState('');
  
  const lyricsContainerRef = useRef(null);
  const activeLineRef = useRef(null);

  // Setup local variables with safe defaults so React never reads an 'undefined' value
  const isPlaying = playbackState?.is_playing || false;
  const trackName = playbackState?.item?.name || "No Track Active";
  const artistName = playbackState?.item?.artists?.map(a => a.name).join(', ') || "Open Spotify to stream media";
  const albumCover = playbackState?.item?.album?.images[0]?.url || "https://images.unsplash.com/photo-1618005182384-a83a8bd57fbe?q=80&w=800&auto=format&fit=crop";
  const progressMs = playbackState?.progress_ms || 0;
  const durationMs = playbackState?.item?.duration_ms || 1;
  const progressPercent = (progressMs / durationMs) * 100;
  const repeatState = playbackState?.repeat_state || 'off';

  // Catch the incoming authorization code cleanly from the URL query parameters
  useEffect(() => {
    const urlParams = new URLSearchParams(window.location.search);
    const code = urlParams.get('code');
    
    if (code) {
      window.history.replaceState({}, document.title, window.location.pathname);
      
      const initializeToken = async () => {
        const { fetchAccessTokenFromCode } = await import('./spotifyAuth');
        const realAccessToken = await fetchAccessTokenFromCode(code);
        
        if (realAccessToken) {
          localStorage.setItem('spotify_access_token', realAccessToken);
          setToken(realAccessToken);
        }
      };

      initializeToken();
    }
  }, []);

  // Poll Spotify player state every 1 second
  useEffect(() => {
    if (!token) return;

    const fetchPlaybackState = async () => {
      try {
        const response = await fetch(SPOTIFY_API_BASE, {
          headers: { Authorization: `Bearer ${token}` }
        });
        if (response.status === 204) return; 
        if (response.status === 401) {
          localStorage.removeItem('spotify_access_token');
          setToken(null);
          return;
        }
        const data = await response.json();
        setPlaybackState(data);
      } catch (err) {
        console.error("Error fetching playback state:", err);
      }
    };

    fetchPlaybackState();
    const interval = setInterval(fetchPlaybackState, 1000); 
    return () => clearInterval(interval);
  }, [token]);

  // Fetch lyrics dynamically
  useEffect(() => {
    const track = playbackState?.item;
    if (!track || track.id === currentTrackId) return;

    setCurrentTrackId(track.id);
    setLyrics([]); 
    setCurrentLineIndex(-1);

    const fetchLyrics = async () => {
      try {
        const trackNameEnc = encodeURIComponent(track.name);
        const artistNameEnc = encodeURIComponent(track.artists[0].name);
        const durationSec = Math.round(track.duration_ms / 1000);

        const res = await fetch(`https://lrclib.net/api/get?artist_name=${artistNameEnc}&track_name=${trackNameEnc}&duration=${durationSec}`);
        if (!res.ok) return;
        
        const data = await res.json();
        if (data.syncedLyrics) {
          const parsedLines = data.syncedLyrics.split('\n').map(line => {
            const match = line.match(/\[(\d+):(\d+)\.(\d+)\](.*)/);
            if (!match) return null;
            const timeMs = (parseInt(match[1]) * 60 + parseInt(match[2])) * 1000 + parseInt(match[3]) * 10;
            return { time: timeMs, text: match[4].trim() };
          }).filter(Boolean);
          
          setLyrics(parsedLines);
        }
      } catch (err) {
        console.error("Could not fetch synced lyrics:", err);
      }
    };

    fetchLyrics();
  }, [playbackState, currentTrackId]);

  // Track progress line matcher
  useEffect(() => {
    if (!lyrics.length || !playbackState) return;
    const progress = playbackState.progress_ms;

    let activeIndex = -1;
    for (let i = 0; i < lyrics.length; i++) {
      if (progress >= lyrics[i].time) {
        activeIndex = i;
      } else {
        break;
      }
    }
    setCurrentLineIndex(activeIndex);
  }, [playbackState, lyrics]);

  // Auto-scroll mechanism
  useEffect(() => {
    if (activeLineRef.current && lyricsContainerRef.current) {
      activeLineRef.current.scrollIntoView({
        behavior: 'smooth',
        block: 'center'
      });
    }
  }, [currentLineIndex]);

  // --- API INTERACTIVE CONTROLS ENGINE ---
  const sendPlaybackCommand = async (endpoint, method = 'POST') => {
    if (!token) return;
    try {
      await fetch(`${SPOTIFY_API_BASE}${endpoint}`, {
        method: method,
        headers: { Authorization: `Bearer ${token}` }
      });
    } catch (err) {
      console.error(`Playback action failed on ${endpoint}:`, err);
    }
  };

  const handleSeek = async (e) => {
    if (!token || !durationMs) return;
    const newProgressMs = Number(e.target.value);
    
    // Instant local state update while dragging the timeline slider thumb
    setPlaybackState(prev => prev ? { ...prev, progress_ms: newProgressMs } : null);

    try {
      await fetch(`${SPOTIFY_API_BASE}/seek?position_ms=${newProgressMs}`, {
        method: 'PUT',
        headers: { Authorization: `Bearer ${token}` }
      });
    } catch (err) {
      console.error("Seeking failed:", err);
    }
  };

  const togglePlayPause = () => {
    if (isPlaying) {
      sendPlaybackCommand('/pause', 'PUT');
    } else {
      sendPlaybackCommand('/play', 'PUT');
    }
  };

  const skipNext = () => sendPlaybackCommand('/next', 'POST');
  const skipPrevious = () => sendPlaybackCommand('/previous', 'POST');
  
  const toggleRepeat = () => {
    const currentRepeatState = playbackState?.repeat_state || 'off';
    let nextState = 'off';
    if (currentRepeatState === 'off') nextState = 'context';
    if (currentRepeatState === 'context') nextState = 'track';
    sendPlaybackCommand(`/repeat?state=${nextState}`, 'PUT');
  };

  const handleLogout = () => {
    localStorage.clear();
    setToken(null);
    setPlaybackState(null);
  };

  const formatTime = (ms) => {
    const minutes = Math.floor(ms / 60000);
    const seconds = Math.floor((ms % 60000) / 1000);
    return `${minutes}:${seconds < 10 ? '0' : ''}${seconds}`;
  };

  if (!token) {
    return (
      <div className="login-screen">
        <button onClick={redirectToSpotifyAuth} className="login-btn">
          Connect Spotify Account
        </button>
      </div>
    );
  }

  return (
    <div className="app-container">
      <div className="blur-bg" style={{ backgroundImage: `url(${albumCover})` }} />
      <div className="dark-overlay" />

      <button onClick={handleLogout} className="disconnect-btn">
        Disconnect
      </button>

      <div className="main-layout">
        
        {/* LEFT COLUMN */}
        <div className="left-panel">
          <div className="artwork-wrapper">
            <img 
              src={albumCover} 
              alt={trackName} 
              className="album-art"
              style={{ transform: isPlaying ? 'scale(1)' : 'scale(0.96)', opacity: isPlaying ? 1 : 0.6 }} 
            />
          </div>

          <div className="track-title-container">
            <h2 className={`track-title ${trackName.length > 20 ? 'marquee' : ''}`}>
              <span>{trackName}</span>
              {trackName.length > 20 && <span>{trackName}</span>}
            </h2>
          </div>
          
          <p className="artist-name">{artistName}</p>

          {/* CONTROLS */}
          <div className="media-controls-row">
            <div className="controls-group-left">
              <button 
                onClick={() => sendPlaybackCommand(`/shuffle?state=${!playbackState?.shuffle_state}`, 'PUT')} 
                className={`control-icon ${playbackState?.shuffle_state ? 'active-indicator' : ''}`}
              >
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                  <polyline points="16 3 21 3 21 8"></polyline>
                  <line x1="4" y1="20" x2="21" y2="3"></line>
                  <polyline points="21 16 21 21 16 21"></polyline>
                  <line x1="15" y1="15" x2="21" y2="21"></line>
                  <path d="M4 4c1.25 1.25 3 2.5 5 2.5"></path>
                </svg>
              </button>
            </div>

            <div className="controls-group-center">
              <button onClick={skipPrevious} className="control-icon">
                <svg width="22" height="22" viewBox="0 0 24 24" fill="currentColor">
                  <polygon points="19 20 9 12 19 4 19 20"></polygon>
                  <line x1="5" y1="5" x2="5" y2="19" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round"></line>
                </svg>
              </button>

              <button onClick={togglePlayPause} className="control-icon play-pause-main">
                {isPlaying ? (
                  <svg width="22" height="22" viewBox="0 0 24 24" fill="currentColor">
                    <rect x="4" y="4" width="4" height="16" rx="1"></rect>
                    <rect x="16" y="4" width="4" height="16" rx="1"></rect>
                  </svg>
                ) : (
                  <svg width="22" height="22" viewBox="0 0 24 24" fill="currentColor" style={{ marginLeft: '4px' }}>
                    <polygon points="5 3 19 12 5 21 5 3"></polygon>
                  </svg>
                )}
              </button>

              <button onClick={skipNext} className="control-icon">
                <svg width="22" height="22" viewBox="0 0 24 24" fill="currentColor">
                  <polygon points="5 4 15 12 5 20 5 4"></polygon>
                  <line x1="19" y1="5" x2="19" y2="19" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round"></line>
                </svg>
              </button>
            </div>

            <div className="controls-group-right">
              <button onClick={toggleRepeat} className={`control-icon ${repeatState !== 'off' ? 'active-indicator' : ''}`}>
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                  <polyline points="17 1 21 5 17 9"></polyline>
                  <path d="M3 11V9a4 4 0 0 1 4-4h14"></path>
                  <polyline points="7 23 3 19 7 15"></polyline>
                  <path d="M21 13v2a4 4 0 0 1-4 4H3"></path>
                  {repeatState === 'track' && <circle cx="12" cy="12" r="1.5" fill="currentColor"/>}
                </svg>
              </button>
            </div>
          </div>

          {/* TIMELINE INPUT SLIDER */}
          <div className="timeline-box">
            <div className="progress-slider-container">
              <input 
                type="range"
                min="0"
                max={durationMs}
                value={progressMs}
                onChange={handleSeek}
                className="interactive-scrubber"
              />
              <div className="progress-bar-fill-overlay" style={{ width: `${progressPercent}%` }} />
            </div>
            <div className="timestamps">
              <span>{formatTime(progressMs)}</span>
              <span>-{formatTime(durationMs - progressMs)}</span>
            </div>
          </div>
        </div>

        {/* RIGHT COLUMN */}
        <div ref={lyricsContainerRef} className="right-panel">
          <div className="lyrics-scroller">
            {lyrics.length > 0 ? (
              lyrics.map((line, index) => {
                const isActive = index === currentLineIndex;
                return (
                  <p
                    key={index}
                    ref={isActive ? activeLineRef : null}
                    className={`lyric-line ${isActive ? 'active' : ''}`}
                  >
                    {line.text}
                  </p>
                );
              })
            ) : (
              <p className="lyrics-loading">Looking for synced lyrics...</p>
            )}
          </div>
        </div>

      </div>
    </div>
  );
}
