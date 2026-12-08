const TOKEN_KEY = 'intrasocial_token';

export function getToken() {
  return localStorage.getItem(TOKEN_KEY);
}

export function setToken(token) {
  if (token) {
    localStorage.setItem(TOKEN_KEY, token);
  } else {
    localStorage.removeItem(TOKEN_KEY);
  }
}

async function request(path, options = {}) {
  const token = getToken();
  const headers = new Headers(options.headers || {});
  if (token) {
    headers.set('Authorization', `Bearer ${token}`);
  }
  if (!(options.body instanceof FormData) && options.body && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }

  const res = await fetch(path, {
    ...options,
    headers,
  });

  if (res.status === 401 && !path.startsWith('/api/auth/login')) {
    setToken(null);
    window.dispatchEvent(new Event('intrasocial:unauthorized'));
  }

  const contentType = res.headers.get('content-type') || '';
  const data = contentType.includes('application/json') ? await res.json() : await res.text();
  if (!res.ok) {
    const message = (data && data.detail) || (typeof data === 'string' ? data : 'Request failed');
    throw new Error(message);
  }
  return data;
}

export const api = {
  // Auth
  health: () => request('/api/health'),
  login: (payload) => request('/api/auth/login', { method: 'POST', body: JSON.stringify(payload) }),
  register: (payload) => request('/api/auth/register', { method: 'POST', body: JSON.stringify(payload) }),
  me: () => request('/api/auth/me'),
  changePassword: (payload) =>
    request('/api/auth/change-password', { method: 'POST', body: JSON.stringify(payload) }),

  // Users
  listUsers: () => request('/api/users'),
  updateProfile: (payload) =>
    request('/api/users/me', { method: 'PATCH', body: JSON.stringify(payload) }),
  uploadAvatar: (file) => {
    const fd = new FormData();
    fd.append('file', file);
    return request('/api/users/me/avatar', { method: 'POST', body: fd });
  },

  // Channels
  listChannels: () => request('/api/channels'),
  createChannel: (payload) =>
    request('/api/channels', { method: 'POST', body: JSON.stringify(payload) }),
  deleteChannel: (id) => request(`/api/channels/${id}`, { method: 'DELETE' }),

  // Posts
  listPosts: (params = {}) => {
    const qs = new URLSearchParams();
    Object.entries(params).forEach(([k, v]) => {
      if (v !== null && v !== undefined && v !== '') qs.set(k, String(v));
    });
    const suffix = qs.toString() ? `?${qs.toString()}` : '';
    return request(`/api/posts${suffix}`);
  },
  createPost: (formData) => request('/api/posts', { method: 'POST', body: formData }),
  deletePost: (id) => request(`/api/posts/${id}`, { method: 'DELETE' }),
  toggleLike: (postId, reaction = 'like') =>
    request(`/api/posts/${postId}/like`, { method: 'POST', body: JSON.stringify({ reaction }) }),
  addComment: (postId, content) =>
    request(`/api/posts/${postId}/comments`, { method: 'POST', body: JSON.stringify({ content }) }),
  deleteComment: (postId, commentId) =>
    request(`/api/posts/${postId}/comments/${commentId}`, { method: 'DELETE' }),
  votePoll: (postId, optionId) =>
    request(`/api/posts/${postId}/poll/vote`, {
      method: 'POST',
      body: JSON.stringify({ option_id: optionId }),
    }),
  rsvpEvent: (postId, status) =>
    request(`/api/posts/${postId}/rsvp`, {
      method: 'POST',
      body: JSON.stringify({ status }),
    }),

  // Messages & Groups
  listConversations: () => request('/api/messages/conversations'),
  getDmHistory: (peerId) => request(`/api/messages/${peerId}`),
  sendDm: (peerId, content) =>
    request(`/api/messages/${peerId}`, { method: 'POST', body: JSON.stringify({ content }) }),
  markDmRead: (peerId) => request(`/api/messages/${peerId}/read`, { method: 'POST' }),
  listGroups: () => request('/api/messages/groups'),
  createGroup: (payload) =>
    request('/api/messages/groups', { method: 'POST', body: JSON.stringify(payload) }),
  getGroupMessages: (groupId) => request(`/api/messages/groups/${groupId}`),
  sendGroupMessage: (groupId, content) =>
    request(`/api/messages/groups/${groupId}`, { method: 'POST', body: JSON.stringify({ content }) }),

  // Search
  search: (q) => request(`/api/search?q=${encodeURIComponent(q)}`),

  // Admin
  adminStats: () => request('/api/admin/stats'),
  adminNetworkInfo: () => request('/api/admin/network-info'),
  adminListUsers: () => request('/api/admin/users'),
  adminCreateUser: (payload) =>
    request('/api/admin/users', { method: 'POST', body: JSON.stringify(payload) }),
  adminUpdateUser: (id, payload) =>
    request(`/api/admin/users/${id}`, { method: 'PATCH', body: JSON.stringify(payload) }),
  adminResetPassword: (id, newPassword) =>
    request(`/api/admin/users/${id}/reset-password`, {
      method: 'POST',
      body: JSON.stringify({ new_password: newPassword }),
    }),
  adminImportCsv: (file) => {
    const fd = new FormData();
    fd.append('file', file);
    return request('/api/admin/users/import-csv', { method: 'POST', body: fd });
  },
  adminStorageCleanup: () => request('/api/admin/storage/cleanup', { method: 'POST' }),
};
