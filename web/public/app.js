/* ═══════════════════════════════════════════════════════════════════
   NexusChat Web — Client-Side Application Logic
   ═══════════════════════════════════════════════════════════════════ */

'use strict';

// ─── Socket ───────────────────────────────────────────────────────────────────
const socket = io();

// ─── State ────────────────────────────────────────────────────────────────────
let currentUser     = null;   // { username, full_name }
let activeTab       = 'group'; // 'group' | 'private'
let privateWindows  = {};     // { username: WindowObject }
let activePrivate   = null;   // username of current private chat
let unreadCounts    = {};     // { username: count }
let onlineUsernames = [];

// ─── DOM Refs ─────────────────────────────────────────────────────────────────
const screens  = document.querySelectorAll('.screen');
const msgInput = document.getElementById('msg-input');
const msgsList = document.getElementById('messages');

// ─── Utility: Show Screen ─────────────────────────────────────────────────────
function showScreen(id) {
  screens.forEach(s => {
    s.classList.remove('active', 'fade-in');
    s.style.display = 'none';
  });
  const target = document.getElementById('screen-' + id);
  target.style.display = 'flex';
  target.classList.add('active', 'fade-in');
  if (id !== 'chat') msgsList.innerHTML = '';
}

// ─── Utility: Toast ──────────────────────────────────────────────────────────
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

// ─── Utility: Format time ────────────────────────────────────────────────────
function fmtTime(dateStr) {
  const d = new Date(dateStr);
  return d.toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit', hour12: true });
}
function fmtDate(dateStr) {
  const d   = new Date(dateStr);
  const now = new Date();
  if (d.toDateString() === now.toDateString()) return 'Today';
  const yest = new Date(now); yest.setDate(now.getDate() - 1);
  if (d.toDateString() === yest.toDateString()) return 'Yesterday';
  return d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
}

// ─── Utility: Avatar letter ──────────────────────────────────────────────────
function avatarLetter(name) {
  return (name || '?')[0].toUpperCase();
}

// ─── Utility: Scroll to bottom ───────────────────────────────────────────────
function scrollToBottom() {
  const wrap = document.querySelector('.messages-wrap');
  if (wrap) wrap.scrollTop = wrap.scrollHeight;
}

// ─── Welcome screen ──────────────────────────────────────────────────────────
socket.on('connect', () => {
  const ws = document.getElementById('welcome-status');
  if (ws) ws.innerHTML = '<span class="dot dot-online"></span> Server connected';
});
socket.on('disconnect', () => {
  const ws = document.getElementById('welcome-status');
  if (ws) ws.innerHTML = '<span class="dot dot-offline"></span> Disconnected';
});

// ─── Navigation ──────────────────────────────────────────────────────────────
document.getElementById('btn-go-login').onclick    = () => showScreen('login');
document.getElementById('btn-go-register').onclick = () => showScreen('register');
document.getElementById('btn-back-login').onclick  = () => showScreen('welcome');
document.getElementById('btn-back-register').onclick = () => showScreen('welcome');
document.getElementById('btn-go-register2').onclick = () => showScreen('register');
document.getElementById('btn-go-login2').onclick    = () => showScreen('login');

// ─── Register ────────────────────────────────────────────────────────────────
// Send
document.getElementById('btn-send').onclick = () => {
  try {
    const input = document.getElementById('msg-input');
    const txt   = input.value.trim();
    if (txt) {
      socket.emit('group_msg', { group_id: activeGroupId, message: txt });
      input.value = '';
      input.focus();
    }
  } catch (e) {
    toast('Send error: ' + e.message, 'error', 10000);
  }
};
document.getElementById('msg-input').onkeyup = (e) => {
  if (e.key === 'Enter') document.getElementById('btn-send').click();
};
document.getElementById('btn-register').onclick = async () => {
  const btn  = document.getElementById('btn-register');
  const err  = document.getElementById('reg-error');
  const full = document.getElementById('reg-fullname').value.trim();
  const phone= document.getElementById('reg-phone').value.trim();
  const user = document.getElementById('reg-username').value.trim();
  const pass = document.getElementById('reg-password').value;

  err.classList.add('hidden');
  if (!full || !user || !pass) { err.textContent = 'Full Name, Username and Password are required.'; err.classList.remove('hidden'); return; }

  btn.classList.add('loading');
  try {
    const res  = await fetch('/api/register', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ full_name: full, phone, username: user, password: pass })
    });
    const data = await res.json();
    if (!res.ok) { err.textContent = data.error; err.classList.remove('hidden'); return; }
    toast('✓ Account created! You can now log in.', 'success');
    showScreen('login');
    document.getElementById('login-username').value = user;
  } catch (e) {
    err.textContent = 'Network error. Is the server running?'; err.classList.remove('hidden');
  } finally {
    btn.classList.remove('loading');
  }
};

// ─── Login ────────────────────────────────────────────────────────────────────
async function doLogin() {
  const btn  = document.getElementById('btn-login');
  const err  = document.getElementById('login-error');
  const user = document.getElementById('login-username').value.trim();
  const pass = document.getElementById('login-password').value;

  err.classList.add('hidden');
  if (!user || !pass) { err.textContent = 'Please enter username and password.'; err.classList.remove('hidden'); return; }

  btn.classList.add('loading');
  try {
    const res  = await fetch('/api/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username: user, password: pass })
    });
    const data = await res.json();
    if (!res.ok) { err.textContent = data.error; err.classList.remove('hidden'); return; }

    currentUser = { username: data.username, full_name: data.full_name };
    // Save session so private popup windows can read it
    localStorage.setItem('sc_user', JSON.stringify(currentUser));
    openChat();
  } catch (e) {
    err.textContent = 'Network error. Is the server running?'; err.classList.remove('hidden');
  } finally {
    btn.classList.remove('loading');
  }
}
document.getElementById('btn-login').onclick = doLogin;
document.getElementById('login-password').addEventListener('keydown', e => { if (e.key === 'Enter') doLogin(); });
document.getElementById('login-username').addEventListener('keydown', e => { if (e.key === 'Enter') doLogin(); });

// ─── Open Chat ────────────────────────────────────────────────────────────────
function openChat() {
  showScreen('chat');
  document.getElementById('header-fullname').textContent = currentUser.full_name;
  document.getElementById('header-username').textContent = currentUser.username;
  document.getElementById('header-avatar').textContent   = avatarLetter(currentUser.full_name);
  msgInput.focus();
  socket.emit('user_join', { username: currentUser.username, full_name: currentUser.full_name });
  switchTab('group');
}

// ─── Logout ──────────────────────────────────────────────────────────────────
document.getElementById('btn-logout').onclick = () => {
  // Close all open private windows
  Object.values(privateWindows).forEach(w => { try { w.close(); } catch(e){} });
  privateWindows = {};
  socket.disconnect();
  currentUser  = null;
  unreadCounts = {};
  myGroups     = [];
  activeGroupId = 'global';
  msgsList.innerHTML = '';
  localStorage.removeItem('sc_user');
  setTimeout(() => {
    socket.connect();
    showScreen('welcome');
  }, 200);
};

// Check for invite code in URL
const urlParams = new URLSearchParams(window.location.search);
const inviteCode = urlParams.get('invite');
if (inviteCode) {
  // We'll process this after login
}

// ─── Tab Switching ────────────────────────────────────────────────────────────
document.getElementById('tab-group').onclick   = () => switchTab('group');
document.getElementById('tab-private').onclick = () => switchTab('private');

function switchTab(tab) {
  activeTab = tab;
  document.getElementById('tab-group').classList.toggle('active', tab === 'group');
  document.getElementById('tab-private').classList.toggle('active', tab === 'private');
  document.getElementById('sidebar-group').classList.toggle('hidden', tab !== 'group');
  document.getElementById('sidebar-private').classList.toggle('hidden', tab !== 'private');

  if (tab === 'group') {
    renderGroupHeader();
    renderGroupHistory();
  } else {
    document.getElementById('header-chat-label').style.display = 'none';
    socket.emit('get_users');
    // Show hint in main area — actual chat opens in popup
    msgsList.innerHTML = `
      <div class="empty-state">
        <div class="es-icon">🔒</div>
        <div class="es-text">Click any user on the left<br>to open a private chat window</div>
      </div>`;
    document.getElementById('sub-avatar').textContent = '🔒';
    document.getElementById('sub-name').textContent   = 'Private Chat';
    document.getElementById('sub-status').textContent = 'Opens in a separate window';
  }
}

// ─── Group Chat ───────────────────────────────────────────────────────────────
let groupMessages = [];
let selectedMessages = new Set(); // store message IDs
let isSelectionMode = false;
let activeGroupId = 'global';
let myGroups = [];

socket.on('group_history', msgs => {
  if (activeGroupId === 'global') {
    groupMessages = msgs;
    if (activeTab === 'group') renderGroupHistory();
  }
});

socket.on('group_history_res', ({ group_id, history }) => {
  if (activeGroupId === group_id) {
    groupMessages = history;
    if (activeTab === 'group') renderGroupHistory();
  }
});

socket.on('group_msg', msg => {
  if (msg.group_id === activeGroupId) {
    groupMessages.push(msg);
    if (activeTab === 'group') {
      appendGroupMsg(msg);
      scrollToBottom();
    }
  } else if (msg.sender_username !== currentUser?.username) {
    const groupName = msg.group_id === 'global' ? 'Global' : (myGroups.find(g => g._id === msg.group_id)?.name || 'Group');
    toast(`💬 [${groupName}] ${msg.sender_username}: ${msg.message.slice(0, 50) || 'Media'}`, 'info', 4000);
  }
});

socket.on('msg_deleted', ({ id, type }) => {
  if (type === 'group') {
    const el = document.querySelector(`.msg-row[data-id="${id}"]`);
    if (el) {
      const bubble = el.querySelector('.bubble');
      if (bubble) {
        bubble.className = 'bubble deleted';
        bubble.textContent = 'This message was deleted';
      }
    }
    const idx = groupMessages.findIndex(m => m._id === id);
    if (idx !== -1) groupMessages[idx].is_deleted = true;
  }
});

function renderGroupHistory() {
  msgsList.innerHTML = '';
  if (groupMessages.length === 0) {
    msgsList.innerHTML = '<div class="empty-state"><div class="es-icon">💬</div><div class="es-text">No messages yet. Say hello!</div></div>';
    return;
  }
  let lastDay = null;
  groupMessages.forEach(msg => {
    const day = fmtDate(msg.sent_at);
    if (day !== lastDay) { appendDivider(day); lastDay = day; }
    appendGroupMsg(msg);
  });
  scrollToBottom();
}

function appendGroupMsg(msg) {
  const me   = msg.sender_username === currentUser?.username;
  const row  = document.createElement('div');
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

  
  // Remove empty state if present
  const es = msgsList.querySelector('.empty-state');
  if (es) es.remove();
  msgsList.appendChild(row);

  if (msg.is_deleted) return;

  // Add event listeners for Context Menu and Actions
  const bubble = row.querySelector('.bubble');
  
  // Hover delete button
  const delBtn = row.querySelector('.msg-action-btn.del');
  if (delBtn) {
    delBtn.onclick = (e) => {
      e.stopPropagation();
      if (confirm('Delete this message for everyone?')) {
        socket.emit('delete_group_msg', { id: msg._id });
        bubble.className = 'bubble deleted';
        bubble.textContent = 'This message was deleted';
        delBtn.remove();
      }
    };
  }

  // Right-click context menu
  bubble.oncontextmenu = (e) => {
    e.preventDefault();
    showContextMenu(e.pageX, e.pageY, msg, row, 'group');
  };

  // Selection mode click
  row.onclick = () => {
    if (isSelectionMode) {
      if (selectedMessages.has(msg._id)) {
        selectedMessages.delete(msg._id);
        row.classList.remove('selected');
      } else {
        selectedMessages.add(msg._id);
        row.classList.add('selected');
      }
      updateSelectionBar();
    }
  };
}

// ─── Private Chat ─────────────────────────────────────────────────────────────
let privateMessages = {}; // { username: [msgs] }

function openPrivateWith(username) {
  // Clear unread badge
  unreadCounts[username] = 0;
  updateUserBadge(username);

  // If window already open, focus it
  if (privateWindows[username] && !privateWindows[username].closed) {
    privateWindows[username].focus();
    return;
  }

  // Open dedicated popup window
  const w = window.open(
    `/private.html?with=${encodeURIComponent(username)}`,
    `sc_private_${username}`,
    'width=480,height=660,resizable=yes,scrollbars=no,location=no,menubar=no,toolbar=no'
  );
  if (w) {
    privateWindows[username] = w;
    w.addEventListener('unload', () => { delete privateWindows[username]; });
  } else {
    toast('Popup blocked! Please allow popups for this site.', 'error', 5000);
  }
}

// Private messages in main window are now handled by popup windows.
// Main window only shows toast notifications for incoming private messages.
socket.on('private_msg', msg => {
  if (!currentUser) return;
  const other = msg.sender_username === currentUser.username
    ? msg.receiver_username
    : msg.sender_username;

  // If popup already open for this user, it handles display itself
  if (privateWindows[other] && !privateWindows[other].closed) return;

  // Show unread badge + toast if it's an incoming message
  if (msg.sender_username !== currentUser.username) {
    unreadCounts[other] = (unreadCounts[other] || 0) + 1;
    updateUserBadge(other);
    toast(`🔒 ${msg.sender_username}: ${msg.message.slice(0, 60)}`, 'info', 5000);
  }
});

// ─── Online Users ─────────────────────────────────────────────────────────────
socket.on('online_update', usernames => {
  onlineUsernames = usernames;
  renderOnlineList();
  // Update status dots in user list
  document.querySelectorAll('.user-item').forEach(el => {
    const u    = el.dataset.username;
    const dot  = el.querySelector('.status-dot');
    if (dot) {
      dot.className = 'status-dot ' + (onlineUsernames.includes(u) ? 'dot-online' : 'dot-offline');
    }
    const statusEl = el.querySelector('.ufull');
    if (statusEl) statusEl.textContent = onlineUsernames.includes(u) ? '🟢 Online' : '⚫ Offline';
  });
  // Update private chat status header
  if (activePrivate) {
    const isOnline = onlineUsernames.includes(activePrivate);
    document.getElementById('sub-status').textContent = isOnline ? '🟢 Online' : '⚫ Offline';
  }
});

function renderOnlineList() {
  const list    = document.getElementById('online-list');
  const others  = onlineUsernames.filter(u => u !== currentUser?.username);
  if (others.length === 0) {
    list.innerHTML = '<div class="sys-msg" style="padding:8px;font-size:12px;">No one else online</div>';
    return;
  }
  list.innerHTML = others.map(u => `
    <div class="online-chip">
      <div class="av">${avatarLetter(u)}</div>
      <span class="name">${esc(u)}</span>
      <span class="dot dot-online" style="margin-left:auto"></span>
    </div>`).join('');
}

// ─── Users List (Private) ─────────────────────────────────────────────────────
let allKnownUsers = [];
socket.on('users_list', users => {
  allKnownUsers = users;
  const list = document.getElementById('users-list');
  if (users.length === 0) {
    list.innerHTML = '<div class="sys-msg" style="padding:8px;font-size:12px;">No other users found</div>';
    return;
  }
  list.innerHTML = '';
  users.forEach(u => {
    const isOnline = onlineUsernames.includes(u.username);
    const unread   = unreadCounts[u.username] || 0;
    const item     = document.createElement('div');
    item.className = 'user-item' + (activePrivate === u.username ? ' active' : '');
    item.dataset.username = u.username;
    item.innerHTML = `
      <div class="av">${avatarLetter(u.full_name || u.username)}
        <span class="status-dot ${isOnline ? 'dot-online' : 'dot-offline'}"></span>
      </div>
      <div class="uinfo">
        <div class="uname">${esc(u.username)}</div>
        <div class="ufull">${isOnline ? '🟢 Online' : '⚫ Offline'}</div>
      </div>
      ${unread > 0 ? `<span class="badge">${unread}</span>` : ''}`;
    item.onclick = () => openPrivateWith(u.username);
    list.appendChild(item);
  });
});

function updateUserBadge(username) {
  const el = document.querySelector(`.user-item[data-username="${username}"] .badge`);
  const count = unreadCounts[username] || 0;
  if (el) {
    if (count > 0) { el.textContent = count; el.style.display = ''; }
    else el.remove();
  } else if (count > 0) {
    const item = document.querySelector(`.user-item[data-username="${username}"]`);
    if (item) {
      const badge = document.createElement('span');
      badge.className = 'badge';
      badge.textContent = count;
      item.appendChild(badge);
    }
  }
}

// ─── Refresh users button ─────────────────────────────────────────────────────
document.getElementById('btn-refresh-users').onclick = () => {
  socket.emit('get_users');
};

// (Removed duplicate sendMessage logic)

// ─── Day Divider ─────────────────────────────────────────────────────────────
function appendDivider(label) {
  const d = document.createElement('div');
  d.className = 'day-divider';
  d.textContent = label;
  msgsList.appendChild(d);
}

// ─── HTML escape ─────────────────────────────────────────────────────────────
function esc(str) {
  return String(str)
    .replace(/&/g,'&amp;')
    .replace(/</g,'&lt;')
    .replace(/>/g,'&gt;')
    .replace(/"/g,'&quot;');
}

// ─── Initial screen ──────────────────────────────────────────────────────────
showScreen('welcome');

// ─── Context Menu & Selection Logic ───────────────────────────────────────────
let ctxMenu = null;
let selBar = null;

function showContextMenu(x, y, msg, rowEl, type) {
  closeContextMenu();
  const me = msg.sender_username === currentUser?.username;
  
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

  // Position it
  const ww = window.innerWidth, wh = window.innerHeight;
  const cw = ctxMenu.offsetWidth, ch = ctxMenu.offsetHeight;
  ctxMenu.style.left = (x + cw > ww ? x - cw : x) + 'px';
  ctxMenu.style.top  = (y + ch > wh ? y - ch : y) + 'px';

  // Actions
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
      navigator.share({ title: 'NexusChat', text: msg.message })
        .catch(console.error);
    } else {
      navigator.clipboard.writeText(msg.message);
      toast('Copied to clipboard (Share not supported)', 'info');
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

function updateSelectionBar(type = 'group') {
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
    if (!confirm(`Delete ${selectedMessages.size} messages for everyone? (Only your messages will be deleted)`)) return;
    
    // Find selected rows that belong to me or I have admin right
    let amIAdmin = false;
    if (activeGroupId !== 'global') {
      const currentGroup = myGroups.find(g => g._id === activeGroupId);
      if (currentGroup && currentGroup.admins.includes(currentUser.username)) amIAdmin = true;
    }

    document.querySelectorAll('.msg-row.selected').forEach(row => {
      if (row.classList.contains('me') || amIAdmin) {
        socket.emit(`delete_${type}_msg`, { id: row.dataset.id, group_id: activeGroupId });
        row.querySelector('.bubble').className = 'bubble deleted';
        row.querySelector('.bubble').textContent = 'This message was deleted';
        const actions = row.querySelector('.msg-actions');
        if (actions) actions.remove();
      }
    });
    selectedMessages.clear();
    updateSelectionBar();
  };
}

// ─── Media Uploads (Group) ──────────────────────────────────────────────────
const fileInput = document.getElementById('file-input');
const btnAttach = document.getElementById('btn-attach');
const btnMic    = document.getElementById('btn-mic');

btnAttach.onclick = () => fileInput.click();

fileInput.onchange = async () => {
  const file = fileInput.files[0];
  if (!file) return;
  fileInput.value = '';
  await uploadMediaGroup(file);
};

async function uploadMediaGroup(file) {
  if (activeTab !== 'group') return;
  const fd = new FormData();
  fd.append('media', file);
  try {
    const res = await fetch('/api/upload', { method: 'POST', body: fd });
    const data = await res.json();
    if (!res.ok) { toast(data.error || 'Upload failed', 'error'); return; }
    
    const isImage = file.type.startsWith('image/');
    const isAudio = file.type.startsWith('audio/');
    const msgType = isImage ? 'image' : (isAudio ? 'audio' : 'file');
    
    socket.emit('group_msg', { group_id: activeGroupId, message: data.originalname, type: msgType, file_url: data.file_url });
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
      await uploadMediaGroup(file);
    };
    mediaRecorder.start();
    btnMic.classList.add('recording');
  } catch (e) {
    toast('Microphone access denied', 'error');
  }
};

btnMic.onmouseup = () => stopRecordingGroup();
btnMic.onmouseleave = () => stopRecordingGroup();

function stopRecordingGroup() {
  if (mediaRecorder && mediaRecorder.state !== 'inactive') {
    mediaRecorder.stop();
    mediaRecorder.stream.getTracks().forEach(t => t.stop());
  }
  btnMic.classList.remove('recording');
}

// ─── Custom Group Management ──────────────────────────────────────────────────
function renderGroupHeader() {
  if (activeGroupId === 'global') {
    document.getElementById('sub-avatar').textContent = '🌐';
    document.getElementById('sub-name').textContent   = 'Global Room';
    document.getElementById('sub-status').textContent = 'All members';
    document.getElementById('header-chat-label').textContent = 'Global Room';
    document.getElementById('header-chat-label').style.display = '';
  } else {
    const g = myGroups.find(x => x._id === activeGroupId);
    if (!g) return;
    document.getElementById('sub-avatar').textContent = g.name.charAt(0).toUpperCase();
    document.getElementById('sub-name').textContent   = g.name;
    document.getElementById('sub-status').innerHTML   = `${g.members.length} members <button class="btn-icon" id="btn-group-info" title="Group Info">ℹ️</button>`;
    document.getElementById('header-chat-label').textContent = g.name;
    document.getElementById('header-chat-label').style.display = '';

    document.getElementById('btn-group-info').onclick = () => openGroupInfoModal(g);
  }
}

socket.on('my_groups', groups => {
  myGroups = groups;
  renderMyGroups();
  
  if (inviteCode) {
    socket.emit('join_group_via_link', { invite_code: inviteCode });
  }
});

socket.on('new_group', g => {
  if (!myGroups.find(x => x._id === g._id)) myGroups.push(g);
  renderMyGroups();
});

socket.on('group_updated', g => {
  const idx = myGroups.findIndex(x => x._id === g._id);
  if (idx !== -1) myGroups[idx] = g;
  if (activeGroupId === g._id) renderGroupHeader();
  
  // Re-render info modal if it's open for this group
  if (!document.getElementById('modal-group-info').classList.contains('hidden') && 
      document.getElementById('modal-group-info').dataset.id === g._id) {
    openGroupInfoModal(g);
  }
});

function renderMyGroups() {
  const list = document.getElementById('my-groups-list');
  list.innerHTML = `
    <div class="user-row ${activeGroupId === 'global' ? 'active' : ''}" data-group="global">
      <div class="avatar" style="background:#58a6ff">🌐</div>
      <div class="user-row-info">
        <div class="user-row-name">Global Room</div>
      </div>
    </div>
  `;
  
  myGroups.forEach(g => {
    const el = document.createElement('div');
    el.className = `user-row ${activeGroupId === g._id ? 'active' : ''}`;
    el.dataset.group = g._id;
    el.innerHTML = `
      <div class="avatar" style="background:var(--accent-g)">${g.name.charAt(0).toUpperCase()}</div>
      <div class="user-row-info">
        <div class="user-row-name">${esc(g.name)}</div>
        <div class="user-row-msg">${g.members.length} members</div>
      </div>
    `;
    list.appendChild(el);
  });

  list.querySelectorAll('.user-row').forEach(row => {
    row.onclick = () => {
      const gid = row.dataset.group;
      if (activeGroupId === gid) return;
      
      list.querySelectorAll('.user-row').forEach(r => r.classList.remove('active'));
      row.classList.add('active');
      
      activeGroupId = gid;
      groupMessages = [];
      msgsList.innerHTML = '';
      renderGroupHeader();
      
      if (gid === 'global') {
        socket.emit('user_join', { username: currentUser.username, full_name: currentUser.full_name }); // re-fetch global
      } else {
        socket.emit('fetch_group_history', { group_id: gid });
      }
    };
  });
}

// Modals
const cgModal = document.getElementById('modal-create-group');
const giModal = document.getElementById('modal-group-info');

document.getElementById('btn-create-group').onclick = () => {
  cgModal.classList.remove('hidden');
  document.getElementById('cg-name').value = '';
  const mList = document.getElementById('cg-members-list');
  mList.innerHTML = '';
  
  // fetch all users to select from
  socket.emit('get_users');
  setTimeout(() => {
    allKnownUsers.forEach(u => {
      const un = u.username;
      const fn = u.full_name || u.username;
      const item = document.createElement('label');
      item.className = 'cg-member-item';
      item.innerHTML = `<input type="checkbox" value="${un}" /> <span>${esc(fn)} (@${esc(un)})</span>`;
      mList.appendChild(item);
    });
  }, 200);
};

document.getElementById('btn-cg-cancel').onclick = () => cgModal.classList.add('hidden');
document.getElementById('btn-cg-create').onclick = () => {
  const name = document.getElementById('cg-name').value;
  const cb = document.getElementById('cg-members-list').querySelectorAll('input:checked');
  const members = Array.from(cb).map(x => x.value);
  if (!name.trim()) return toast('Please enter a group name', 'error');
  socket.emit('create_group', { name, members });
  cgModal.classList.add('hidden');
};

document.getElementById('btn-gi-close').onclick = () => giModal.classList.add('hidden');
document.getElementById('btn-gi-copy').onclick = () => {
  const link = document.getElementById('gi-invite-link');
  link.select();
  document.execCommand('copy');
  toast('Invite link copied!', 'success');
};

function openGroupInfoModal(g) {
  try {
    giModal.classList.remove('hidden');
    giModal.dataset.id = g._id;
    document.getElementById('gi-name').textContent = g.name;
    
    const linkUrl = window.location.origin + window.location.pathname + '?invite=' + g.invite_code;
    document.getElementById('gi-invite-link').value = linkUrl;

    const mList = document.getElementById('gi-members-list');
    mList.innerHTML = '';
    const amIAdmin = g.admins && g.admins.includes(currentUser.username);

    g.members.forEach(m => {
      const isAdmin = g.admins && g.admins.includes(m);
      const isCreator = g.created_by === m;
      const item = document.createElement('div');
      item.className = 'gi-member-item';
      
      let actionBtn = '';
      if (amIAdmin && m !== currentUser.username && !isCreator) {
        if (isAdmin) {
          actionBtn = `<button class="btn btn-outline btn-demote-admin" data-un="${m}">Demote</button>`;
        } else {
          actionBtn = `<button class="btn btn-outline btn-make-admin" data-un="${m}">Make Admin</button>`;
        }
      }

      item.innerHTML = `
        <span>@${m} ${m === currentUser.username ? '(You)' : ''} ${isCreator ? '<span style="font-size:10px;color:var(--primary);margin-left:5px;">[Creator]</span>' : ''}</span>
        ${isAdmin ? '<span class="admin-badge">Admin</span>' : ''}
        ${actionBtn}
      `;
      mList.appendChild(item);
    });

    mList.querySelectorAll('.btn-make-admin').forEach(btn => {
      btn.onclick = () => socket.emit('make_admin', { group_id: g._id, target_username: btn.dataset.un });
    });
    
    mList.querySelectorAll('.btn-demote-admin').forEach(btn => {
      btn.onclick = () => socket.emit('demote_admin', { group_id: g._id, target_username: btn.dataset.un });
    });
  } catch (e) {
    toast('Modal Error: ' + e.message, 'error', 10000);
  }
}
