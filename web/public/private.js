'use strict';

/* ═══════════════════════════════════════════════════════════════════
   NexusChat — Private Chat Window
   Reads user session from localStorage, opens dedicated socket
   ═══════════════════════════════════════════════════════════════════ */

// ─── Read session from localStorage (set by main window on login) ─────────────
const scUser   = JSON.parse(localStorage.getItem('sc_user') || 'null');
const params   = new URLSearchParams(window.location.search);
const chatWith = params.get('with');

// ─── Validate ─────────────────────────────────────────────────────────────────
if (!scUser || !chatWith) {
  document.getElementById('priv-messages').innerHTML =
    '<div class="priv-loading"><div style="font-size:32px">⚠️</div><span>Session expired. Please log in again from the main window.</span></div>';
  throw new Error('No session');
}

// ─── DOM ──────────────────────────────────────────────────────────────────────
const avEl      = document.getElementById('priv-av');
const nameEl    = document.getElementById('priv-name');
const statusEl  = document.getElementById('priv-status');
const msgsEl    = document.getElementById('priv-messages');
const inputEl   = document.getElementById('priv-input');
const sendBtn   = document.getElementById('priv-send');
const loadingEl = document.getElementById('priv-loading');

// ─── Init header ──────────────────────────────────────────────────────────────
avEl.textContent   = chatWith[0].toUpperCase();
nameEl.textContent = chatWith;
document.title     = `Chat with ${chatWith} — NexusChat`;

// ─── Socket ───────────────────────────────────────────────────────────────────
const socket = io();

socket.on('connect', () => {
  statusEl.textContent = 'Connecting…';
  socket.emit('user_join', { username: scUser.username, full_name: scUser.full_name });
  socket.emit('load_private', { other: chatWith });
});

socket.on('disconnect', () => {
  statusEl.textContent = '⚫ Disconnected';
  setInputEnabled(false);
});

// ─── Online status ────────────────────────────────────────────────────────────
socket.on('online_update', usernames => {
  const isOnline = usernames.includes(chatWith);
  statusEl.innerHTML = isOnline
    ? '<span style="color:#3fb950">🟢 Online</span>'
    : '<span style="color:#6e7681">⚫ Offline</span>';
});

// ─── History ──────────────────────────────────────────────────────────────────
socket.on('private_history', ({ other, messages }) => {
  if (other !== chatWith) return;
  if (loadingEl) loadingEl.remove();
  msgsEl.innerHTML = '';

  if (messages.length === 0) {
    msgsEl.innerHTML = `
      <div class="empty-state">
        <div class="es-icon">💬</div>
        <div class="es-text">No messages yet. Say hello!</div>
      </div>`;
  } else {
    let lastDay = null;
    messages.forEach(msg => {
      const day = fmtDate(msg.sent_at);
      if (day !== lastDay) { appendDivider(day); lastDay = day; }
      appendMsg(msg);
    });
    scrollBottom();
  }
  setInputEnabled(true);
});

// ─── Incoming message ─────────────────────────────────────────────────────────
let selectedMessages = new Set();
let isSelectionMode = false;

socket.on('private_msg', msg => {
  const isRelevant =
    (msg.sender_username === scUser.username && msg.receiver_username === chatWith) ||
    (msg.sender_username === chatWith && msg.receiver_username === scUser.username);
  if (!isRelevant) return;

  // Remove empty state if present
  const es = msgsEl.querySelector('.empty-state, .sys-msg');
  if (es) es.remove();

  appendMsg(msg);
  scrollBottom();

  // Flash title if window not focused
  if (!document.hasFocus()) {
    const orig = document.title;
    document.title = `🔔 New message — ${chatWith}`;
    window.addEventListener('focus', () => { document.title = orig; }, { once: true });
  }
});

socket.on('private_msg_deleted', ({ id }) => {
  const el = document.querySelector(`.msg-row[data-id="${id}"]`);
  if (el) {
    const bubble = el.querySelector('.bubble');
    if (bubble) {
      bubble.className = 'bubble deleted';
      bubble.textContent = 'This message was deleted';
    }
  }
});

// ─── Send ─────────────────────────────────────────────────────────────────────
function sendMsg() {
  const text = inputEl.value.trim();
  if (!text) return;
  inputEl.value = '';
  inputEl.focus();
  socket.emit('private_msg', { receiver: chatWith, message: text });
}

sendBtn.onclick = sendMsg;
inputEl.addEventListener('keydown', e => {
  if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); sendMsg(); }
});

// ─── Render helpers ───────────────────────────────────────────────────────────
function appendMsg(msg) {
  const me  = msg.sender_username === scUser.username;
  const row = document.createElement('div');
  row.className = 'msg-row ' + (me ? 'me' : 'them');
  if (msg._id) row.dataset.id = msg._id;
  
  let content = '';
  let bubbleClass = 'bubble';

  if (msg.is_deleted) {
    bubbleClass += ' deleted';
    content = 'This message was deleted';
  } else {
    if (msg.type === 'image') {
      bubbleClass += ' media-img';
      content = `<img src="${esc(msg.file_url)}" alt="Image" />`;
    } else if (msg.type === 'audio') {
      bubbleClass += ' media-audio';
      content = `<span>🎤</span> <audio controls src="${esc(msg.file_url)}"></audio>`;
    } else if (msg.type === 'file') {
      bubbleClass += ' media-file';
      const fname = msg.message || 'Download File';
      content = `<a href="${esc(msg.file_url)}" download="${esc(fname)}" target="_blank">
                   <svg width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"></path><polyline points="7 10 12 15 17 10"></polyline><line x1="12" y1="15" x2="12" y2="3"></line></svg>
                   ${esc(fname)}
                 </a>`;
    } else {
      content = esc(msg.message);
    }
  }

  row.innerHTML = `
    ${me && !msg.is_deleted ? `
    <div class="msg-actions">
      <div class="msg-action-btn del" title="Delete">🗑️</div>
    </div>` : ''}
    <div class="msg-meta">
      ${!me ? `<span class="sender">${esc(msg.sender_username)}</span>` : ''}
      <span>${fmtTime(msg.sent_at)}</span>
    </div>
    <div class="${bubbleClass}">${content}</div>`;

  msgsEl.appendChild(row);

  if (msg.is_deleted) return;

  const bubble = row.querySelector('.bubble');
  
  const delBtn = row.querySelector('.msg-action-btn.del');
  if (delBtn) {
    delBtn.onclick = (e) => {
      e.stopPropagation();
      if (confirm('Delete this message for everyone?')) {
        socket.emit('delete_private_msg', { id: msg._id });
        bubble.className = 'bubble deleted';
        bubble.textContent = 'This message was deleted';
        delBtn.remove();
      }
    };
  }

  bubble.oncontextmenu = (e) => {
    e.preventDefault();
    showContextMenu(e.pageX, e.pageY, msg, row, 'private');
  };

  row.onclick = () => {
    if (isSelectionMode) {
      if (selectedMessages.has(msg._id)) {
        selectedMessages.delete(msg._id);
        row.classList.remove('selected');
      } else {
        selectedMessages.add(msg._id);
        row.classList.add('selected');
      }
      updateSelectionBar('private');
    }
  };
}

function appendDivider(label) {
  const d = document.createElement('div');
  d.className = 'day-divider';
  d.textContent = label;
  msgsEl.appendChild(d);
}

function scrollBottom() {
  const wrap = document.querySelector('.priv-messages-wrap');
  if (wrap) wrap.scrollTop = wrap.scrollHeight;
}

function setInputEnabled(enabled) {
  inputEl.disabled = !enabled;
  sendBtn.disabled = !enabled;
  if (enabled) inputEl.focus();
}

// ─── Formatters ──────────────────────────────────────────────────────────────
function fmtTime(d) {
  return new Date(d).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit', hour12: true });
}
function fmtDate(d) {
  const date = new Date(d), now = new Date();
  if (date.toDateString() === now.toDateString()) return 'Today';
  const yest = new Date(now); yest.setDate(now.getDate() - 1);
  if (date.toDateString() === yest.toDateString()) return 'Yesterday';
  return date.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
}
function esc(s) {
  return String(s)
    .replace(/&/g,'&amp;').replace(/</g,'&lt;')
    .replace(/>/g,'&gt;').replace(/"/g,'&quot;');
}

// ─── Context Menu & Selection Logic ───────────────────────────────────────────
let ctxMenu = null;
let selBar = null;

// Reusing toast implementation for popup
let toastWrap = null;
function toast(msg, type = 'info', duration = 3000) {
  if (!toastWrap) {
    toastWrap = document.createElement('div');
    toastWrap.className = 'toast-wrap';
    document.body.appendChild(toastWrap);
  }
  const t = document.createElement('div');
  t.className = 'toast ' + type;
  t.textContent = msg;
  toastWrap.appendChild(t);
  setTimeout(() => t.remove(), duration);
}

function showContextMenu(x, y, msg, rowEl, type) {
  closeContextMenu();
  const me = msg.sender_username === scUser.username;
  
  ctxMenu = document.createElement('div');
  ctxMenu.className = 'ctx-menu';
  ctxMenu.innerHTML = `
    <div class="ctx-item" id="ctx-copy">
      <span class="ctx-icon">📋</span> Copy text
    </div>
    <div class="ctx-item" id="ctx-select">
      <span class="ctx-icon">☑️</span> Select message
    </div>
    <div class="ctx-item" id="ctx-share">
      <span class="ctx-icon">📤</span> Share
    </div>
    ${me ? `
    <div class="ctx-sep"></div>
    <div class="ctx-item danger" id="ctx-delete">
      <span class="ctx-icon">🗑️</span> Delete for everyone
    </div>` : ''}
  `;
  document.body.appendChild(ctxMenu);

  const ww = window.innerWidth, wh = window.innerHeight;
  const cw = ctxMenu.offsetWidth, ch = ctxMenu.offsetHeight;
  ctxMenu.style.left = (x + cw > ww ? x - cw : x) + 'px';
  ctxMenu.style.top  = (y + ch > wh ? y - ch : y) + 'px';

  document.getElementById('ctx-copy').onclick = () => {
    navigator.clipboard.writeText(msg.message).then(() => toast('Copied to clipboard', 'success'));
    closeContextMenu();
  };
  document.getElementById('ctx-select').onclick = () => {
    isSelectionMode = true;
    selectedMessages.add(msg._id);
    rowEl.classList.add('selected');
    updateSelectionBar(type);
    closeContextMenu();
  };
  document.getElementById('ctx-share').onclick = () => {
    if (navigator.share) {
      navigator.share({ title: 'NexusChat Private', text: msg.message }).catch(console.error);
    } else {
      navigator.clipboard.writeText(msg.message);
      toast('Copied to clipboard', 'info');
    }
    closeContextMenu();
  };
  if (me) {
    document.getElementById('ctx-delete').onclick = () => {
      if (confirm('Delete this message for everyone?')) {
        socket.emit(`delete_${type}_msg`, { id: msg._id });
        rowEl.querySelector('.bubble').className = 'bubble deleted';
        rowEl.querySelector('.bubble').textContent = 'This message was deleted';
        const actions = rowEl.querySelector('.msg-actions');
        if (actions) actions.remove();
      }
      closeContextMenu();
    };
  }
}

function closeContextMenu() {
  if (ctxMenu) { ctxMenu.remove(); ctxMenu = null; }
}

document.addEventListener('click', closeContextMenu);

function updateSelectionBar(type = 'private') {
  if (!selBar) {
    selBar = document.createElement('div');
    selBar.className = 'selection-bar';
    document.body.appendChild(selBar);
  }
  
  if (selectedMessages.size === 0) {
    isSelectionMode = false;
    selBar.remove();
    selBar = null;
    document.querySelectorAll('.msg-row.selected').forEach(el => el.classList.remove('selected'));
    return;
  }

  selBar.innerHTML = `
    <div class="sel-count">${selectedMessages.size} selected</div>
    <div class="sel-actions">
      <button class="sel-btn" id="sel-copy">Copy</button>
      <button class="sel-btn danger" id="sel-del">Delete</button>
      <button class="sel-btn" id="sel-cancel">Cancel</button>
    </div>
  `;

  document.getElementById('sel-cancel').onclick = () => {
    selectedMessages.clear();
    updateSelectionBar();
  };

  document.getElementById('sel-copy').onclick = () => {
    const msgs = Array.from(document.querySelectorAll('.msg-row.selected'))
      .map(row => row.querySelector('.bubble').innerText)
      .join('\\n');
    navigator.clipboard.writeText(msgs).then(() => {
      toast(`${selectedMessages.size} messages copied`, 'success');
      selectedMessages.clear();
      updateSelectionBar();
    });
  };

  document.getElementById('sel-del').onclick = () => {
    if (!confirm(`Delete ${selectedMessages.size} messages for everyone?`)) return;
    document.querySelectorAll('.msg-row.selected.me').forEach(row => {
      socket.emit(`delete_${type}_msg`, { id: row.dataset.id });
      row.querySelector('.bubble').className = 'bubble deleted';
      row.querySelector('.bubble').textContent = 'This message was deleted';
      const actions = row.querySelector('.msg-actions');
      if (actions) actions.remove();
    });
    selectedMessages.clear();
    updateSelectionBar();
  };
}

// ─── Media Uploads (Private) ──────────────────────────────────────────────────
const fileInput = document.getElementById('file-input');
const btnAttach = document.getElementById('btn-attach');
const btnMic    = document.getElementById('btn-mic');

btnAttach.onclick = () => fileInput.click();

fileInput.onchange = async () => {
  const file = fileInput.files[0];
  if (!file) return;
  fileInput.value = '';
  await uploadMediaPrivate(file);
};

async function uploadMediaPrivate(file) {
  const fd = new FormData();
  fd.append('media', file);
  try {
    const res = await fetch('/api/upload', { method: 'POST', body: fd });
    const data = await res.json();
    if (!res.ok) { toast(data.error || 'Upload failed', 'error'); return; }
    
    const isImage = file.type.startsWith('image/');
    const isAudio = file.type.startsWith('audio/');
    const msgType = isImage ? 'image' : (isAudio ? 'audio' : 'file');
    
    socket.emit('private_msg', { receiver: chatWith, message: data.originalname, type: msgType, file_url: data.file_url });
  } catch (e) {
    toast('Upload failed: ' + e.message, 'error');
  }
}

// Audio Recording
let mediaRecorder;
let audioChunks = [];

btnMic.onmousedown = async () => {
  try {
    const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    mediaRecorder = new MediaRecorder(stream);
    audioChunks = [];
    mediaRecorder.ondataavailable = e => { if (e.data.size > 0) audioChunks.push(e.data); };
    mediaRecorder.onstop = async () => {
      const audioBlob = new Blob(audioChunks, { type: 'audio/webm' });
      const file = new File([audioBlob], 'VoiceMessage.webm', { type: 'audio/webm' });
      await uploadMediaPrivate(file);
    };
    mediaRecorder.start();
    btnMic.classList.add('recording');
  } catch (e) {
    toast('Microphone access denied', 'error');
  }
};

btnMic.onmouseup = () => stopRecordingPrivate();
btnMic.onmouseleave = () => stopRecordingPrivate();

function stopRecordingPrivate() {
  if (mediaRecorder && mediaRecorder.state !== 'inactive') {
    mediaRecorder.stop();
    mediaRecorder.stream.getTracks().forEach(t => t.stop());
  }
  btnMic.classList.remove('recording');
}
