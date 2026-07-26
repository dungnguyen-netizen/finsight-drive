/**
 * FinSight Drive – Drive Scanner & Deduplication Engine
 * Recursive folder scan + SHA-256 hash comparison
 */

import Auth from './auth.js';

const Scanner = (() => {

  let _onProgress = null;
  let _onComplete = null;

  // ─── SHA-256 via Web Crypto API ──────────────────────
  async function hashContent(text) {
    const encoder = new TextEncoder();
    const data = encoder.encode(text);
    const hashBuffer = await crypto.subtle.digest('SHA-256', data);
    const hashArray = Array.from(new Uint8Array(hashBuffer));
    return hashArray.map(b => b.toString(16).padStart(2, '0')).join('');
  }

  // ─── Progress Callback ────────────────────────────────
  function onProgress(fn) { _onProgress = fn; }
  function onComplete(fn) { _onComplete = fn; }

  function _emit(message, pct) {
    if (_onProgress) _onProgress({ message, pct });
  }

  // ─── Deep Scan Google Drive Folder ───────────────────
  async function deepScan(folderId) {
    _emit('Đang quét thư mục Drive...', 5);
    const allFiles = [];

    await _scanRecursive(folderId, allFiles);

    _emit(`Tìm thấy ${allFiles.length} file CSV`, 40);
    return allFiles;
  }

  async function _scanRecursive(folderId, allFiles) {
    // Get CSV files in this folder
    const files = await Auth.listFilesInFolder(folderId, 'text/csv');
    allFiles.push(...files);

    // Get subfolders
    const subfolders = await Auth.listSubfolders(folderId);
    for (const folder of subfolders) {
      await _scanRecursive(folder.id, allFiles);
    }
  }

  // ─── Deduplication ────────────────────────────────────
  async function deduplicateFiles(files, fileContents) {
    /**
     * fileContents: Map<fileId, string>
     * Returns: { unique: FileInfo[], duplicates: FileInfo[], hashMap: Map<hash, FileInfo> }
     */

    _emit('Đang tính SHA-256 hash cho tất cả file...', 50);

    const hashMap = new Map(); // hash -> first file seen
    const unique = [];
    const duplicates = [];

    for (let i = 0; i < files.length; i++) {
      const file = files[i];
      const content = fileContents.get(file.id);

      if (!content) continue;

      // Normalize before hashing (remove BOM, normalize line endings)
      const normalized = content
        .replace(/^\uFEFF/, '')
        .replace(/\r\n/g, '\n')
        .trim();

      const hash = await hashContent(normalized);
      file._hash = hash;
      file._normalizedContent = normalized;

      if (hashMap.has(hash)) {
        // Duplicate found
        duplicates.push(file);
        console.log(`[Dedup] Duplicate: "${file.name}" matches "${hashMap.get(hash).name}"`);
      } else {
        hashMap.set(hash, file);
        unique.push(file);
      }

      _emit(
        `Kiểm tra hash: ${i + 1}/${files.length} file...`,
        50 + Math.round((i / files.length) * 20)
      );
    }

    return { unique, duplicates, hashMap };
  }

  // ─── Trash Duplicates ─────────────────────────────────
  async function trashDuplicates(duplicates) {
    if (!duplicates.length) return { trashed: 0, errors: [] };

    _emit(`Đang chuyển ${duplicates.length} file trùng vào Thùng rác...`, 72);

    const errors = [];
    let trashed = 0;

    for (const file of duplicates) {
      try {
        await Auth.trashFile(file.id);
        trashed++;
        console.log(`[Dedup] Trashed: "${file.name}"`);
      } catch (err) {
        errors.push({ file, error: err.message });
        console.error(`[Dedup] Could not trash "${file.name}":`, err.message);
      }
    }

    return { trashed, errors };
  }

  // ─── Scan Demo Mode ───────────────────────────────────
  async function scanDemo(files) {
    /**
     * files: Array of { name, content } from local upload
     * Returns processed file list with hash info
     */
    _emit('Đang xử lý file tải lên...', 30);

    const fileMap = new Map();
    const processed = [];

    for (let i = 0; i < files.length; i++) {
      const f = files[i];
      const content = await _readFileAsText(f);
      const normalized = content.replace(/^\uFEFF/, '').replace(/\r\n/g, '\n').trim();
      const hash = await hashContent(normalized);

      const fileInfo = {
        id: `local_${i}_${f.name}`,
        name: f.name,
        size: f.size,
        _hash: hash,
        _normalizedContent: normalized,
        webViewLink: null,
        modifiedTime: new Date(f.lastModified).toISOString()
      };

      fileMap.set(fileInfo.id, content);
      processed.push({ fileInfo, content: normalized, hash });

      _emit(`Đọc file: ${f.name}`, 30 + Math.round((i / files.length) * 20));
    }

    // Deduplicate
    const hashSeen = new Map();
    const unique = [];
    const duplicates = [];

    for (const { fileInfo, content, hash } of processed) {
      if (hashSeen.has(hash)) {
        duplicates.push(fileInfo);
      } else {
        hashSeen.set(hash, fileInfo);
        unique.push(fileInfo);
      }
    }

    _emit(`Hoàn tất: ${unique.length} file duy nhất, ${duplicates.length} file trùng`, 55);

    return {
      unique,
      duplicates,
      contentsMap: new Map(processed.map(({ fileInfo, content }) => [fileInfo.id, content]))
    };
  }

  function _readFileAsText(file) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = e => resolve(e.target.result);
      reader.onerror = () => reject(new Error('Failed to read file'));
      reader.readAsText(file, 'UTF-8');
    });
  }

  // ─── Download Drive Files ─────────────────────────────
  async function downloadAllFiles(files) {
    _emit('Đang tải nội dung file từ Drive...', 42);
    const contentsMap = new Map();

    for (let i = 0; i < files.length; i++) {
      const file = files[i];
      try {
        const content = await Auth.downloadFile(file.id);
        contentsMap.set(file.id, content);
      } catch (err) {
        console.error(`Failed to download "${file.name}":`, err.message);
        contentsMap.set(file.id, '');
      }

      _emit(
        `Tải xuống: ${i + 1}/${files.length}...`,
        42 + Math.round((i / files.length) * 8)
      );
    }

    return contentsMap;
  }

  // ─── Classify File Type ───────────────────────────────
  function classifyFile(filename) {
    const lower = filename.toLowerCase();
    if (lower.includes('credit') || lower.includes('card') || lower.includes('cc')) {
      return 'credit_card';
    }
    if (lower.includes('check') || lower.includes('bank') || lower.includes('saving') || lower.includes('deposit')) {
      return 'checking';
    }
    // Try to detect by structure later in parser
    return 'unknown';
  }

  return {
    onProgress,
    onComplete,
    deepScan,
    deduplicateFiles,
    trashDuplicates,
    scanDemo,
    downloadAllFiles,
    classifyFile
  };
})();

export default Scanner;
