const express    = require('express');
const http       = require('http');
const { Server } = require('socket.io');
const { MongoClient, ObjectId } = require('mongodb');
const path       = require('path');
const multer     = require('multer');

const app    = express();
const server = http.createServer(app);
const io     = new Server(server, { cors: { origin: '*' } });

const MONGO_URI = 'mongodb+srv://Utkarsh1201:Utkarsh1201@cluster0.6h3vl0k.mongodb.net/chatapp?retryWrites=true&w=majority&appName=Cluster0';
const DB_NAME   = 'chatapp';

let colUsers, colGroupMsgs, colPrivateMsgs, colGroups;

async function connectDB() {
  const client = new MongoClient(MONGO_URI);
  await client.connect();
  const db    = client.db(DB_NAME);
  colUsers       = db.collection('users');
  colGroupMsgs   = db.collection('group_messages');
  colPrivateMsgs = db.collection('private_messages');
  colGroups      = db.collection('groups');
  await colUsers.createIndex({ username: 1 }, { unique: true });
  await colGroups.createIndex({ invite_code: 1 }, { unique: true, sparse: true });
  await colGroupMsgs.createIndex({ sent_at: 1 });
  await colGroupMsgs.createIndex({ group_id: 1 });
  await colPrivateMsgs.createIndex({ sender_username: 1, receiver_username: 1, sent_at: 1 });
  console.log('✅  Connected to MongoDB Atlas');
}

app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));

// Configure Multer for local storage
const storage = multer.diskStorage({
  destination: (req, file, cb) => cb(null, path.join(__dirname, 'public', 'uploads')),
  filename: (req, file, cb) => {
    const ext = path.extname(file.originalname) || '';
    const uniqueSuffix = Date.now() + '-' + Math.round(Math.random() * 1E9);
    cb(null, file.fieldname + '-' + uniqueSuffix + ext);
  }
});
const upload = multer({ storage });

// ─── REST ─────────────────────────────────────────────────────────────────────
app.post('/api/register', async (req, res) => {
  const { full_name, phone, username, password } = req.body;
  if (!full_name || !username || !password)
    return res.status(400).json({ error: 'Full Name, Username & Password are required.' });
  try {
    const existing = await colUsers.findOne({ username });
    if (existing) return res.status(409).json({ error: 'Username already taken.' });
    await colUsers.insertOne({ full_name, phone: phone || '', username, password, is_online: false, created_at: new Date() });
    res.json({ success: true });
  } catch (e) {
    if (e.code === 11000) return res.status(409).json({ error: 'Username already taken.' });
    res.status(500).json({ error: e.message });
  }
});

app.post('/api/login', async (req, res) => {
  const { username, password } = req.body;
  if (!username || !password) return res.status(400).json({ error: 'Missing fields.' });
  const user = await colUsers.findOne({ username, password });
  if (!user) return res.status(401).json({ error: 'Invalid username or password.' });
  res.json({ success: true, username: user.username, full_name: user.full_name });
});

app.post('/api/upload', upload.single('media'), (req, res) => {
  if (!req.file) return res.status(400).json({ error: 'No file uploaded.' });
  // The file is saved in public/uploads, return the relative URL
  const fileUrl = '/uploads/' + req.file.filename;
  res.json({ success: true, file_url: fileUrl, originalname: req.file.originalname });
});

// ─── Helper: emit to all sockets of a user ────────────────────────────────────
function emitToUser(username, event, data, exceptSocketId = null) {
  io.sockets.sockets.forEach(s => {
    if (s.username === username && s.id !== exceptSocketId) {
      s.emit(event, data);
    }
  });
}

function getOnlineUsernames() {
  const seen = new Set();
  io.sockets.sockets.forEach(s => { if (s.username) seen.add(s.username); });
  return [...seen];
}

// ─── Socket.io ────────────────────────────────────────────────────────────────
io.on('connection', socket => {

  socket.on('user_join', async ({ username, full_name }) => {
    socket.username  = username;
    socket.full_name = full_name;
    await colUsers.updateOne({ username }, { $set: { is_online: true } });

    // Join the global room
    socket.join('global');

    // Fetch and join custom groups
    let myGroups = await colGroups.find({ members: username }).toArray();
    myGroups = myGroups.map(g => {
      g._id = g._id.toString();
      return g;
    });
    myGroups.forEach(g => socket.join(g._id));

    // Global room history
    const history = await colGroupMsgs.find({ group_id: 'global' }).sort({ sent_at: 1 }).limit(150).toArray();
    
    // For backwards compatibility, if old messages don't have group_id, fetch them too or just fetch all if group_id is null/global
    const legacyHistory = await colGroupMsgs.find({ group_id: { $exists: false } }).sort({ sent_at: 1 }).limit(150).toArray();
    const fullHistory = [...legacyHistory, ...history].sort((a,b) => a.sent_at - b.sent_at).slice(-150);

    socket.emit('group_history', fullHistory);
    socket.emit('my_groups', myGroups);

    const onlineSet = new Set(getOnlineUsernames());
    const users = await colUsers.find({ username: { $ne: username } }).sort({ username: 1 }).toArray();
    socket.emit('users_list', users.map(u => ({ username: u.username, full_name: u.full_name, is_online: onlineSet.has(u.username) })));

    io.emit('online_update', getOnlineUsernames());
  });

  // ── Custom Groups Management ──────────────────────────────────────────────
  socket.on('create_group', async ({ name, members }) => {
    if (!socket.username) return;
    const allMembers = [...new Set([...members, socket.username])];
    const inviteCode = Math.random().toString(36).substring(2, 10) + Date.now().toString(36);
    
    const doc = {
      name: name.trim() || 'New Group',
      created_by: socket.username,
      members: allMembers,
      admins: [socket.username],
      invite_code: inviteCode,
      created_at: new Date()
    };
    
    const res = await colGroups.insertOne(doc);
    doc._id = res.insertedId.toString();

    // Make all online members join the new socket room and receive the group
    allMembers.forEach(memberUsername => {
      io.sockets.sockets.forEach(s => {
        if (s.username === memberUsername) {
          s.join(doc._id);
          s.emit('new_group', doc);
        }
      });
    });
  });

  socket.on('make_admin', async ({ group_id, target_username }) => {
    if (!socket.username) return;
    const group = await colGroups.findOne({ _id: new ObjectId(group_id) });
    if (!group || !group.admins.includes(socket.username)) return; // Must be admin
    
    if (!group.admins.includes(target_username)) {
      await colGroups.updateOne({ _id: new ObjectId(group_id) }, { $push: { admins: target_username } });
      const updatedGroup = await colGroups.findOne({ _id: new ObjectId(group_id) });
      if (updatedGroup) updatedGroup._id = updatedGroup._id.toString();
      io.to(group_id).emit('group_updated', updatedGroup);
    }
  });

  // ── Demote admin ─────────────────────────────────────────────────────────
  socket.on('demote_admin', async ({ group_id, target_username }) => {
    if (!socket.username || group_id === 'global') return;
    const group = await colGroups.findOne({ _id: new ObjectId(group_id) });
    if (!group) return;
    
    // Only current admins can demote others, and cannot demote the creator
    if (!group.admins.includes(socket.username)) return;
    if (group.created_by === target_username) return; // Creator cannot be demoted

    if (group.admins.includes(target_username)) {
      await colGroups.updateOne({ _id: new ObjectId(group_id) }, { $pull: { admins: target_username } });
      const updatedGroup = await colGroups.findOne({ _id: new ObjectId(group_id) });
      if (updatedGroup) updatedGroup._id = updatedGroup._id.toString();
      io.to(group_id).emit('group_updated', updatedGroup);
    }
  });

  socket.on('join_group_via_link', async ({ invite_code }) => {
    if (!socket.username) return;
    const group = await colGroups.findOne({ invite_code });
    if (!group) {
      socket.emit('toast', { msg: 'Invalid or expired invite link.', type: 'error' });
      return;
    }
    
    if (!group.members.includes(socket.username)) {
      await colGroups.updateOne({ _id: group._id }, { $push: { members: socket.username } });
      group.members.push(socket.username);
    }
    
    socket.join(group._id.toString());
    group._id = group._id.toString();
    socket.emit('new_group', group);
    io.to(group._id).emit('group_updated', group);
    socket.emit('toast', { msg: `Joined group: ${group.name}`, type: 'success' });
  });

  socket.on('fetch_group_history', async ({ group_id }) => {
    if (!socket.username) return;
    const history = await colGroupMsgs.find({ group_id }).sort({ sent_at: 1 }).limit(150).toArray();
    socket.emit('group_history_res', { group_id, history });
  });

  // ── Group message ─────────────────────────────────────────────────────────
  socket.on('group_msg', async ({ group_id = 'global', message, type = 'text', file_url = null }) => {
    if (!socket.username || (!message.trim() && !file_url)) return;
    
    // Check if user is in the group (if not global)
    if (group_id !== 'global') {
      const group = await colGroups.findOne({ _id: new ObjectId(group_id) });
      if (!group || !group.members.includes(socket.username)) return;
    }

    const doc = { 
      group_id,
      sender_username: socket.username, 
      full_name: socket.full_name, 
      message: message.trim(), 
      type, 
      file_url,
      sent_at: new Date() 
    };
    const result = await colGroupMsgs.insertOne(doc);
    doc._id = result.insertedId;
    io.to(group_id).emit('group_msg', doc);
  });

  // ── Private message ───────────────────────────────────────────────────────
  socket.on('private_msg', async ({ receiver, message, type = 'text', file_url = null }) => {
    if (!socket.username || (!message.trim() && !file_url)) return;
    const doc = {
      sender_username:   socket.username,
      receiver_username: receiver,
      message:           message.trim(),
      type,
      file_url,
      sent_at:           new Date(),
      is_read:           false
    };
    const result = await colPrivateMsgs.insertOne(doc);
    doc._id = result.insertedId;

    // Deliver to sender (all their sockets)
    emitToUser(socket.username, 'private_msg', doc);
    // Deliver to receiver (all their sockets)
    emitToUser(receiver, 'private_msg', doc);
  });

  // ── Load private history ──────────────────────────────────────────────────
  socket.on('load_private', async ({ other }) => {
    if (!socket.username) return;
    const msgs = await colPrivateMsgs.find({
      $or: [
        { sender_username: socket.username,   receiver_username: other },
        { sender_username: other, receiver_username: socket.username }
      ]
    }).sort({ sent_at: 1 }).limit(200).toArray();
    socket.emit('private_history', { other, messages: msgs });
  });

  // ── Get users ─────────────────────────────────────────────────────────────
  socket.on('get_users', async () => {
    if (!socket.username) return;
    const onlineSet = new Set(getOnlineUsernames());
    const users = await colUsers.find({ username: { $ne: socket.username } }).sort({ username: 1 }).toArray();
    socket.emit('users_list', users.map(u => ({ username: u.username, full_name: u.full_name, is_online: onlineSet.has(u.username) })));
  });

  // ── Delete group message ──────────────────────────────────────────────────
  socket.on('delete_group_msg', async ({ id, group_id = 'global' }) => {
    try {
      const msg = await colGroupMsgs.findOne({ _id: new ObjectId(id) });
      if (!msg) return;

      let isAllowed = msg.sender_username === socket.username;
      if (!isAllowed && group_id !== 'global') {
        // Check if admin
        const group = await colGroups.findOne({ _id: new ObjectId(group_id) });
        if (group && group.admins.includes(socket.username)) {
          isAllowed = true;
        }
      }

      if (isAllowed) {
        await colGroupMsgs.updateOne({ _id: new ObjectId(id) }, { $set: { is_deleted: true, message: '', file_url: null } });
        io.to(group_id).emit('msg_deleted', { id, type: 'group' });
      }
    } catch (e) { console.error('delete_group_msg error:', e.message); }
  });

  // ── Delete private message ────────────────────────────────────────────────
  socket.on('delete_private_msg', async ({ id }) => {
    if (!socket.username) return;
    try {
      const msg = await colPrivateMsgs.findOne({ _id: new ObjectId(id) });
      if (!msg || msg.sender_username !== socket.username) return;
      await colPrivateMsgs.deleteOne({ _id: new ObjectId(id) });
      // Notify both parties
      emitToUser(socket.username,        'private_msg_deleted', { id });
      emitToUser(msg.receiver_username,  'private_msg_deleted', { id });
    } catch (e) { console.error('delete_private_msg error:', e.message); }
  });

  // ── Disconnect ────────────────────────────────────────────────────────────
  socket.on('disconnect', async () => {
    if (!socket.username) return;
    const stillOnline = [...io.sockets.sockets.values()].some(s => s.username === socket.username && s.id !== socket.id);
    if (!stillOnline) await colUsers.updateOne({ username: socket.username }, { $set: { is_online: false } });
    io.emit('online_update', getOnlineUsernames());
  });
});

const PORT = process.env.PORT || 3000;
connectDB().then(() => {
  server.listen(PORT, () => console.log(`\n🚀  NexusChat Web  →  http://localhost:${PORT}\n`));
}).catch(err => { console.error('❌  MongoDB error:', err.message); process.exit(1); });
