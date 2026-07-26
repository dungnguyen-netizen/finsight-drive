/**
 * FinSight Drive – Auth Module
 * Google Identity Services OAuth 2.0 + Drive API v3
 */

const Auth = (() => {
  const CLIENT_ID = '139113265174-g9g61ln8s72kc47ka00lrj8rc13hna9k.apps.googleusercontent.com';
  const SCOPES = [
    'https://www.googleapis.com/auth/drive.readonly',
    'https://www.googleapis.com/auth/drive.file'
  ].join(' ');

  const DRIVE_API = 'https://www.googleapis.com/drive/v3';

  let _token = null;
  let _tokenClient = null;
  let _userInfo = null;
  let _demoMode = false;

  // ─── Initialize GIS ─────────────────────────────────
  function init() {
    if (CLIENT_ID.startsWith('YOUR_GOOGLE')) {
      console.warn('[Auth] No OAuth Client ID configured – Demo Mode only');
      return false;
    }

    _tokenClient = google.accounts.oauth2.initTokenClient({
      client_id: CLIENT_ID,
      scope: SCOPES,
      callback: _handleTokenResponse,
    });
    return true;
  }

  // ─── Sign In ─────────────────────────────────────────
  function signIn() {
    return new Promise((resolve, reject) => {
      if (_demoMode) { resolve({ demo: true }); return; }

      if (!_tokenClient) {
        reject(new Error('OAuth not initialized. Use Demo Mode instead.'));
        return;
      }

      _tokenClient._resolveRef = resolve;
      _tokenClient._rejectRef = reject;

      if (_token && Date.now() < _token.expiresAt) {
        resolve(_token);
      } else {
        _tokenClient.requestAccessToken({ prompt: '' });
      }
    });
  }

  function _handleTokenResponse(response) {
    if (response.error) {
      if (_tokenClient._rejectRef) _tokenClient._rejectRef(new Error(response.error));
      return;
    }
    _token = {
      access_token: response.access_token,
      expiresAt: Date.now() + (response.expires_in - 60) * 1000
    };
    if (_tokenClient._resolveRef) _tokenClient._resolveRef(_token);
  }

  // ─── Sign Out ─────────────────────────────────────────
  async function signOut() {
    if (_token) {
      google.accounts.oauth2.revoke(_token.access_token);
    }
    _token = null;
    _userInfo = null;
    _demoMode = false;
  }

  // ─── Demo Mode ────────────────────────────────────────
  function enableDemoMode() {
    _demoMode = true;
    _userInfo = {
      name: 'Demo User',
      email: 'demo@finsightdrive.com',
      picture: null
    };
  }

  function isDemoMode() { return _demoMode; }

  function getUserInfo() { return _userInfo; }

  // ─── Drive API Helpers ────────────────────────────────
  async function driveRequest(path, options = {}) {
    if (_demoMode) throw new Error('Drive API not available in Demo Mode');

    const token = _token?.access_token;
    if (!token) throw new Error('Not authenticated');

    const res = await fetch(`${DRIVE_API}${path}`, {
      ...options,
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
        ...(options.headers || {})
      }
    });

    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.error?.message || `Drive API error: ${res.status}`);
    }

    return res.json();
  }

  // List files in a folder (recursive)
  async function listFilesInFolder(folderId, mimeFilter = 'text/csv', allFiles = []) {
    let pageToken = null;

    do {
      const params = new URLSearchParams({
        q: `'${folderId}' in parents and mimeType='${mimeFilter}' and trashed=false`,
        fields: 'nextPageToken,files(id,name,size,md5Checksum,webViewLink,modifiedTime,parents)',
        pageSize: '1000',
        ...(pageToken ? { pageToken } : {})
      });

      const data = await driveRequest(`/files?${params}`);
      allFiles.push(...(data.files || []));
      pageToken = data.nextPageToken;
    } while (pageToken);

    return allFiles;
  }

  // List subfolders
  async function listSubfolders(folderId) {
    const params = new URLSearchParams({
      q: `'${folderId}' in parents and mimeType='application/vnd.google-apps.folder' and trashed=false`,
      fields: 'files(id,name)',
      pageSize: '100'
    });

    const data = await driveRequest(`/files?${params}`);
    return data.files || [];
  }

  // Download file content as text
  async function downloadFile(fileId) {
    if (_demoMode) throw new Error('Not available in Demo Mode');

    const token = _token?.access_token;
    const res = await fetch(`${DRIVE_API}/files/${fileId}?alt=media`, {
      headers: { Authorization: `Bearer ${token}` }
    });

    if (!res.ok) throw new Error(`Download failed: ${res.status}`);
    return res.text();
  }

  // Move file to trash
  async function trashFile(fileId) {
    return driveRequest(`/files/${fileId}`, {
      method: 'PATCH',
      body: JSON.stringify({ trashed: true })
    });
  }

  // Get Drive storage quota
  async function getStorageInfo() {
    return driveRequest('/about?fields=storageQuota,user');
  }

  // Get folder metadata
  async function getFolderInfo(folderId) {
    return driveRequest(`/files/${folderId}?fields=id,name,webViewLink`);
  }

  return {
    init,
    signIn,
    signOut,
    enableDemoMode,
    isDemoMode,
    getUserInfo,
    listFilesInFolder,
    listSubfolders,
    downloadFile,
    trashFile,
    getStorageInfo,
    getFolderInfo
  };
})();

export default Auth;
