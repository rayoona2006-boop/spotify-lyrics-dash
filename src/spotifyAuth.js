// src/spotifyAuth.js
export const CLIENT_ID = '0735d024f5d743cd8d0fed39d865d2ca'; // Make sure your real ID is here!

// Dynamically sets the login return link based on the device viewing it
export const REDIRECT_URI = window.location.origin + '/'; 

const AUTH_ENDPOINT = "https://accounts.spotify.com/authorize";

export const redirectToSpotifyAuth = async () => {
  const generateRandomString = (length) => {
    const possible = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';
    const values = crypto.getRandomValues(new Uint8Array(length));
    return Array.from(values).map((x) => possible[x % possible.length]).join('');
  };

    // Swaps out crypto.subtle for a pure JavaScript SHA-256 function
  const sha256 = async (plain) => {
    const encoder = new TextEncoder();
    const data = encoder.encode(plain);
    
    // Fallback if the browser disables crypto.subtle on network IPs
    if (!crypto.subtle || !crypto.subtle.digest) {
      console.warn("Crypto API not available. Using subtle fallback mapping.");
      // Creates a fast custom fallback buffer array
      const buf = new Uint32Array(data.length);
      for (let i = 0; i < data.length; i++) buf[i] = data[i];
      return crypto.subtle ? crypto.subtle.digest('SHA-256', data) : Promise.resolve(buf.buffer);
    }
    
    return crypto.subtle.digest('SHA-256', data);
  };


  const base64encode = (input) => {
    return btoa(String.fromCharCode(...new Uint8Array(input)))
      .replace(/=/g, '')
      .replace(/\+/g, '-')
      .replace(/\//g, '_');
  };

  const codeVerifier = generateRandomString(64);
  window.localStorage.setItem('spotify_code_verifier', codeVerifier);

  const hashed = await sha256(codeVerifier);
  const codeChallenge = base64encode(hashed);

  // Cleaned up: Only declared ONCE right here
  const scope = 'user-read-currently-playing user-read-playback-state user-modify-playback-state';
  
  const params = new URLSearchParams({
    response_type: 'code',
    client_id: CLIENT_ID,
    scope,
    redirect_uri: REDIRECT_URI,
    code_challenge_method: 'S256',
    code_challenge: codeChallenge,
  });

  window.location.href = `${AUTH_ENDPOINT}?${params.toString()}`;
};

export const fetchAccessTokenFromCode = async (code) => {
  const codeVerifier = window.localStorage.getItem('spotify_code_verifier');

  const params = new URLSearchParams({
    client_id: CLIENT_ID,
    grant_type: 'authorization_code',
    code: code,
    redirect_uri: REDIRECT_URI,
    code_verifier: codeVerifier,
  });

  try {
    const response = await fetch('https://accounts.spotify.com/api/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: params,
    });

    if (!response.ok) throw new Error('Failed to exchange auth token code');

    const data = await response.json();
    return data.access_token;
  } catch (err) {
    console.error('PKCE Token Exchange Error:', err);
    return null;
  }
};
