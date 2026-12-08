import React, { useEffect, useRef, useState } from 'react';
import {
  Check,
  Copy,
  HardDrive,
  Hash,
  Network,
  Plus,
  RefreshCw,
  Shield,
  Trash2,
  Upload,
  UserPlus,
  Users,
} from 'lucide-react';
import { api } from '../lib/api';
import { formatBytes } from '../lib/format';
import QrCodeCard from './QrCodeCard';

export default function AdminPanelView({ channels, onChannelsChanged, onUsersChanged }) {
  const [stats, setStats] = useState(null);
  const [netInfo, setNetInfo] = useState(null);
  const [users, setUsers] = useState([]);
  const [copiedUrl, setCopiedUrl] = useState('');
  const [cleanupMsg, setCleanupMsg] = useState('');

  // Create User Form
  const [newUsername, setNewUsername] = useState('');
  const [newFullName, setNewFullName] = useState('');
  const [newDept, setNewDept] = useState('General');
  const [newRole, setNewRole] = useState('member');
  const [newPassword, setNewPassword] = useState('');
  const [userFormMsg, setUserFormMsg] = useState('');
  const [userFormErr, setUserFormErr] = useState('');

  // Create Channel Form
  const [chName, setChName] = useState('');
  const [chDesc, setChDesc] = useState('');
  const [chAnnouncement, setChAnnouncement] = useState(false);
  const [chErr, setChErr] = useState('');

  // CSV Import
  const [csvResult, setCsvResult] = useState(null);
  const csvInputRef = useRef(null);

  const loadAll = async () => {
    try {
      const [s, n, u] = await Promise.all([
        api.adminStats(),
        api.adminNetworkInfo(),
        api.adminListUsers(),
      ]);
      setStats(s);
      setNetInfo(n);
      setUsers(u);
    } catch (err) {
      console.error(err);
    }
  };

  useEffect(() => {
    loadAll();
  }, []);

  const handleCopy = (url) => {
    navigator.clipboard?.writeText(url);
    setCopiedUrl(url);
    setTimeout(() => setCopiedUrl(''), 1800);
  };

  const handleCreateUser = async (e) => {
    e.preventDefault();
    setUserFormErr('');
    setUserFormMsg('');
    try {
      await api.adminCreateUser({
        username: newUsername,
        full_name: newFullName,
        department: newDept,
        role: newRole,
        password: newPassword,
      });
      setNewUsername('');
      setNewFullName('');
      setNewDept('General');
      setNewRole('member');
      setNewPassword('');
      setUserFormMsg('User created.');
      await loadAll();
      onUsersChanged && onUsersChanged();
    } catch (err) {
      setUserFormErr(err.message);
    }
  };

  const handleToggleRole = async (u) => {
    const nextRole = u.role === 'admin' ? 'member' : 'admin';
    try {
      await api.adminUpdateUser(u.id, { role: nextRole });
      await loadAll();
      onUsersChanged && onUsersChanged();
    } catch (err) {
      alert(err.message);
    }
  };

  const handleToggleActive = async (u) => {
    try {
      await api.adminUpdateUser(u.id, { is_active: !u.is_active });
      await loadAll();
      onUsersChanged && onUsersChanged();
    } catch (err) {
      alert(err.message);
    }
  };

  const handleResetPassword = async (u) => {
    const pw = window.prompt(`Enter new password for @${u.username} (min 6 chars):`);
    if (!pw || pw.length < 6) return;
    try {
      await api.adminResetPassword(u.id, pw);
      alert(`Password updated for @${u.username}`);
    } catch (err) {
      alert(err.message);
    }
  };

  const handleCsvUpload = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const res = await api.adminImportCsv(file);
      setCsvResult(res);
      await loadAll();
      onUsersChanged && onUsersChanged();
    } catch (err) {
      alert(err.message);
    }
    e.target.value = '';
  };

  const downloadCsvTemplate = () => {
    const sample =
      'username,full_name,department,role,password\njdoe,Jane Doe,Engineering,member,Welcome123!\nmsmith,Mark Smith,Operations,member,Welcome123!\n';
    const blob = new Blob([sample], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'connect_users_template.csv';
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleCreateChannel = async (e) => {
    e.preventDefault();
    setChErr('');
    try {
      await api.createChannel({
        name: chName,
        description: chDesc,
        is_announcement: chAnnouncement,
      });
      setChName('');
      setChDesc('');
      setChAnnouncement(false);
      onChannelsChanged && onChannelsChanged();
      await loadAll();
    } catch (err) {
      setChErr(err.message);
    }
  };

  const handleDeleteChannel = async (id) => {
    try {
      await api.deleteChannel(id);
      onChannelsChanged && onChannelsChanged();
      await loadAll();
    } catch (err) {
      alert(err.message);
    }
  };

  const handleCleanup = async () => {
    try {
      const res = await api.adminStorageCleanup();
      setCleanupMsg(
        `Removed ${res.removed_count} stale file(s), freed ${formatBytes(res.freed_bytes)}.`
      );
      await loadAll();
    } catch (err) {
      alert(err.message);
    }
  };

  return (
    <div className="space-y-6">
      {/* Network Info & Overview Stats */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <div className="lg:col-span-1 bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 p-4 shadow-sm">
          <h3 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2 mb-2">
            <Network className="w-4 h-4 text-emerald-500" /> LAN Access URLs
          </h3>
          <p className="text-xs text-slate-500 dark:text-slate-400 mb-3">
            Share these local URLs with anyone connected to the same Wi-Fi or Ethernet:
          </p>
          <div className="space-y-2">
            {(netInfo?.urls || [`http://localhost:${netInfo?.port || 8000}`]).map((url) => (
              <div
                key={url}
                className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700"
              >
                <code className="text-xs font-semibold text-indigo-600 dark:text-indigo-400 truncate">
                  {url}
                </code>
                <button
                  type="button"
                  onClick={() => handleCopy(url)}
                  className="p-1 rounded-lg text-slate-500 hover:text-indigo-600"
                  title="Copy URL"
                >
                  {copiedUrl === url ? (
                    <Check className="w-3.5 h-3.5 text-emerald-500" />
                  ) : (
                    <Copy className="w-3.5 h-3.5" />
                  )}
                </button>
              </div>
            ))}
          </div>

          {/* QR code for one-tap phone connection */}
          {netInfo?.urls?.[0] && <QrCodeCard value={netInfo.urls[0]} title="Scan with phone camera to open" />}
        </div>

        <div className="lg:col-span-2 grid grid-cols-2 sm:grid-cols-3 gap-3">
          {[
            { label: 'Total Users', value: stats?.users_total ?? '—' },
            { label: 'Online Now', value: stats?.online_now ?? '—' },
            { label: 'Channels', value: stats?.channels_total ?? '—' },
            { label: 'Posts', value: stats?.posts_total ?? '—' },
            { label: 'Direct Messages', value: stats?.messages_total ?? '—' },
            {
              label: 'Local Storage Used',
              value: stats ? formatBytes(stats.storage?.total_bytes) : '—',
            },
          ].map((card) => (
            <div
              key={card.label}
              className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 p-4 shadow-sm flex flex-col justify-between"
            >
              <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
                {card.label}
              </span>
              <span className="text-2xl font-bold text-slate-900 dark:text-white mt-1">
                {card.value}
              </span>
            </div>
          ))}
        </div>
      </div>

      {/* Storage Metrics & Cleanup */}
      <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 p-5 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
          <div>
            <h3 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
              <HardDrive className="w-4 h-4 text-indigo-600" /> Local Storage & Stale Media Cleanup
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Total files: {stats?.storage?.total_files ?? 0} • Orphaned / stale files:{' '}
              {stats?.storage?.stale_count ?? 0} (
              {formatBytes(stats?.storage?.stale_bytes ?? 0)})
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={loadAll}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-medium hover:bg-slate-50 dark:hover:bg-slate-800"
            >
              <RefreshCw className="w-3.5 h-3.5" /> Refresh
            </button>
            <button
              type="button"
              onClick={handleCleanup}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-xs font-semibold transition"
            >
              <Trash2 className="w-3.5 h-3.5" /> Clean Up Stale Media
            </button>
          </div>
        </div>
        {cleanupMsg && (
          <p className="mb-3 text-xs font-medium text-emerald-600 dark:text-emerald-400">
            {cleanupMsg}
          </p>
        )}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          {['avatars', 'posts', 'documents'].map((folder) => {
            const info = stats?.storage?.by_folder?.[folder] || { files: 0, bytes: 0 };
            return (
              <div
                key={folder}
                className="px-3.5 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200/70 dark:border-slate-700"
              >
                <p className="text-xs font-semibold capitalize text-slate-700 dark:text-slate-200">
                  ./uploads/{folder}/
                </p>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  {info.files} files • {formatBytes(info.bytes)}
                </p>
              </div>
            );
          })}
        </div>
      </div>

      {/* Channels Management */}
      <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 p-5 shadow-sm">
        <h3 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2 mb-3">
          <Hash className="w-4 h-4 text-indigo-600" /> Manage Channels
        </h3>
        <form onSubmit={handleCreateChannel} className="grid grid-cols-1 sm:grid-cols-4 gap-2 mb-4">
          <input
            type="text"
            required
            value={chName}
            onChange={(e) => setChName(e.target.value)}
            placeholder="channel-slug"
            className="px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs"
          />
          <input
            type="text"
            value={chDesc}
            onChange={(e) => setChDesc(e.target.value)}
            placeholder="Channel description"
            className="sm:col-span-2 px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs"
          />
          <button
            type="submit"
            className="inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold"
          >
            <Plus className="w-3.5 h-3.5" /> Add Channel
          </button>
        </form>
        <label className="inline-flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300 mb-3 cursor-pointer">
          <input
            type="checkbox"
            checked={chAnnouncement}
            onChange={(e) => setChAnnouncement(e.target.checked)}
            className="rounded border-slate-300 text-indigo-600"
          />
          Mark as announcement channel
        </label>
        {chErr && <p className="text-xs text-rose-500 mb-2">{chErr}</p>}

        <div className="divide-y divide-slate-100 dark:divide-slate-800">
          {channels.map((ch) => (
            <div key={ch.id} className="py-2.5 flex items-center justify-between gap-2 text-xs">
              <div>
                <span className="font-semibold text-slate-900 dark:text-white">#{ch.name}</span>
                {ch.is_announcement && (
                  <span className="ml-2 px-1.5 py-0.5 rounded bg-indigo-50 text-indigo-700 dark:bg-indigo-950 dark:text-indigo-300 text-[10px]">
                    Announcements
                  </span>
                )}
                <p className="text-slate-500 dark:text-slate-400">{ch.description}</p>
              </div>
              {ch.name !== 'general' && ch.name !== 'announcements' && (
                <button
                  type="button"
                  onClick={() => handleDeleteChannel(ch.id)}
                  className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40"
                  title="Delete channel"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              )}
            </div>
          ))}
        </div>
      </div>

      {/* User Management & Bulk CSV Import */}
      <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 p-5 shadow-sm space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h3 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
            <Users className="w-4 h-4 text-indigo-600" /> User Provisioning & Directory
          </h3>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={downloadCsvTemplate}
              className="px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-medium hover:bg-slate-50 dark:hover:bg-slate-800"
            >
              Download CSV Template
            </button>
            <input
              ref={csvInputRef}
              type="file"
              accept=".csv,text/csv"
              onChange={handleCsvUpload}
              className="hidden"
            />
            <button
              type="button"
              onClick={() => csvInputRef.current?.click()}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold"
            >
              <Upload className="w-3.5 h-3.5" /> Bulk CSV Import
            </button>
          </div>
        </div>

        {csvResult && (
          <div className="p-3 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-900 text-xs">
            Imported <strong>{csvResult.created_count}</strong> user(s). Skipped:{' '}
            {csvResult.skipped.length}. Errors: {csvResult.errors.length}.
          </div>
        )}

        <form onSubmit={handleCreateUser} className="grid grid-cols-1 sm:grid-cols-6 gap-2">
          <input
            type="text"
            required
            value={newUsername}
            onChange={(e) => setNewUsername(e.target.value)}
            placeholder="username"
            className="px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs"
          />
          <input
            type="text"
            required
            value={newFullName}
            onChange={(e) => setNewFullName(e.target.value)}
            placeholder="Full Name"
            className="px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs"
          />
          <input
            type="text"
            value={newDept}
            onChange={(e) => setNewDept(e.target.value)}
            placeholder="Department"
            className="px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs"
          />
          <select
            value={newRole}
            onChange={(e) => setNewRole(e.target.value)}
            className="px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs"
          >
            <option value="member">member</option>
            <option value="admin">admin</option>
          </select>
          <input
            type="password"
            required
            minLength={6}
            value={newPassword}
            onChange={(e) => setNewPassword(e.target.value)}
            placeholder="Temp password"
            className="px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs"
          />
          <button
            type="submit"
            className="inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold"
          >
            <UserPlus className="w-3.5 h-3.5" /> Create
          </button>
        </form>
        {userFormMsg && <p className="text-xs text-emerald-600">{userFormMsg}</p>}
        {userFormErr && <p className="text-xs text-rose-600">{userFormErr}</p>}

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="text-slate-500 dark:text-slate-400 border-b border-slate-200 dark:border-slate-800">
              <tr>
                <th className="py-2 pr-3">User</th>
                <th className="py-2 pr-3">Department</th>
                <th className="py-2 pr-3">Role</th>
                <th className="py-2 pr-3">Status</th>
                <th className="py-2 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {users.map((u) => (
                <tr key={u.id}>
                  <td className="py-2.5 pr-3">
                    <div className="font-semibold text-slate-900 dark:text-white">{u.full_name}</div>
                    <div className="text-slate-400">@{u.username}</div>
                  </td>
                  <td className="py-2.5 pr-3">{u.department}</td>
                  <td className="py-2.5 pr-3">
                    <span
                      className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full font-semibold ${
                        u.role === 'admin'
                          ? 'bg-indigo-50 text-indigo-700 dark:bg-indigo-950 dark:text-indigo-300'
                          : 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300'
                      }`}
                    >
                      {u.role === 'admin' && <Shield className="w-3 h-3" />}
                      {u.role}
                    </span>
                  </td>
                  <td className="py-2.5 pr-3">
                    <span
                      className={`px-2 py-0.5 rounded-full font-medium ${
                        u.is_active
                          ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300'
                          : 'bg-rose-50 text-rose-700 dark:bg-rose-950 dark:text-rose-300'
                      }`}
                    >
                      {u.is_active ? 'Active' : 'Disabled'}
                    </span>
                  </td>
                  <td className="py-2.5 text-right space-x-1.5">
                    <button
                      type="button"
                      onClick={() => handleToggleRole(u)}
                      className="px-2 py-1 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800"
                    >
                      Toggle Role
                    </button>
                    <button
                      type="button"
                      onClick={() => handleToggleActive(u)}
                      className="px-2 py-1 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800"
                    >
                      {u.is_active ? 'Disable' : 'Enable'}
                    </button>
                    <button
                      type="button"
                      onClick={() => handleResetPassword(u)}
                      className="px-2 py-1 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800"
                    >
                      Reset PW
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
