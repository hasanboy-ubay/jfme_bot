import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const dataDir = path.join(__dirname, 'data');
const usersFilePath = path.join(dataDir, 'users.json');

if (!fs.existsSync(dataDir)) {
  fs.mkdirSync(dataDir, { recursive: true });
}

function loadUsers() {
  try {
    if (fs.existsSync(usersFilePath)) {
      const data = fs.readFileSync(usersFilePath, 'utf-8');
      return JSON.parse(data);
    }
  } catch (e) {
    console.error('Error loading users.json:', e);
  }
  return {};
}

function saveUsers(users) {
  try {
    fs.writeFileSync(usersFilePath, JSON.stringify(users, null, 2), 'utf-8');
  } catch (e) {
    console.error('Error saving users.json:', e);
  }
}

export const storage = {
  getUser(userId) {
    const users = loadUsers();
    return users[userId] || null;
  },

  registerUser(user) {
    const users = loadUsers();
    if (!users[user.id]) {
      users[user.id] = {
        id: user.id,
        firstName: user.first_name || '',
        lastName: user.last_name || '',
        username: user.username || '',
        status: 'pending', // pending, approved, rejected
        registeredAt: new Date().toISOString(),
      };
      saveUsers(users);
      return { isNew: true, user: users[user.id] };
    }
    return { isNew: false, user: users[user.id] };
  },

  approveUser(userId) {
    const users = loadUsers();
    if (users[userId]) {
      users[userId].status = 'approved';
      users[userId].approvedAt = new Date().toISOString();
      saveUsers(users);
      return users[userId];
    }
    return null;
  },

  rejectUser(userId) {
    const users = loadUsers();
    if (users[userId]) {
      users[userId].status = 'rejected';
      users[userId].rejectedAt = new Date().toISOString();
      saveUsers(users);
      return users[userId];
    }
    return null;
  },

  banUser(userId) {
    const users = loadUsers();
    if (users[userId]) {
      users[userId].status = 'banned';
      users[userId].bannedAt = new Date().toISOString();
      saveUsers(users);
      return users[userId];
    }
    users[userId] = {
      id: Number(userId) || userId,
      status: 'banned',
      bannedAt: new Date().toISOString(),
    };
    saveUsers(users);
    return users[userId];
  },

  removeUser(userId) {
    const users = loadUsers();
    if (users[userId]) {
      const removed = users[userId];
      delete users[userId];
      saveUsers(users);
      return removed;
    }
    return null;
  },

  isApproved(userId, adminIds = []) {
    const adminList = Array.isArray(adminIds) ? adminIds.map(String) : [String(adminIds)];
    if (adminList.includes(String(userId))) {
      return true;
    }
    const user = this.getUser(userId);
    return user && user.status === 'approved';
  },

  getAllUsers() {
    return loadUsers();
  },

  getStats(adminIds = []) {
    const adminList = Array.isArray(adminIds) ? adminIds.map(String) : [String(adminIds)];
    const users = loadUsers();
    const list = Object.values(users);
    const nonAdminList = list.filter(u => !adminList.includes(String(u.id)));
    
    const total = nonAdminList.length;
    const approved = nonAdminList.filter(u => u.status === 'approved').length;
    const pending = nonAdminList.filter(u => u.status === 'pending').length;
    const rejected = nonAdminList.filter(u => u.status === 'rejected' || u.status === 'banned').length;

    return { total, approved, pending, rejected, users: nonAdminList };
  }
};
