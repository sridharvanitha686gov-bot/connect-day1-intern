import React, { useRef, useState } from 'react';
import { Camera, Check, KeyRound, Save } from 'lucide-react';
import Avatar from './Avatar';
import { api } from '../lib/api';
import { getSocket } from '../lib/socket';

export default function ProfileView({ user, onUserUpdated }) {
  const [fullName, setFullName] = useState(user.full_name || '');
  const [department, setDepartment] = useState(user.department || 'General');
  const [bio, setBio] = useState(user.bio || '');
  const [presenceStatus, setPresenceStatus] = useState(user.presence_preference || 'online');
  const [saving, setSaving] = useState(false);
  const [profileMsg, setProfileMsg] = useState('');
  const [profileErr, setProfileErr] = useState('');

  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [pwMsg, setPwMsg] = useState('');
  const [pwErr, setPwErr] = useState('');

  const avatarInputRef = useRef(null);

  const handleSaveProfile = async (e) => {
    e.preventDefault();
    setSaving(true);
    setProfileMsg('');
    setProfileErr('');
    try {
      const updated = await api.updateProfile({
        full_name: fullName,
        department,
        bio,
        presence_status: presenceStatus,
      });
      const socket = getSocket();
      if (socket && socket.connected) {
        socket.emit('set_presence', { status: presenceStatus });
      }
      onUserUpdated(updated);
      setProfileMsg('Profile saved.');
    } catch (err) {
      setProfileErr(err.message);
    } finally {
      setSaving(false);
    }
  };

  const handleAvatarUpload = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setProfileErr('');
    setProfileMsg('');
    try {
      const updated = await api.uploadAvatar(file);
      onUserUpdated(updated);
      setProfileMsg('Avatar updated.');
    } catch (err) {
      setProfileErr(err.message);
    }
    e.target.value = '';
  };

  const handleChangePassword = async (e) => {
    e.preventDefault();
    setPwMsg('');
    setPwErr('');
    try {
      await api.changePassword({ current_password: currentPassword, new_password: newPassword });
      setCurrentPassword('');
      setNewPassword('');
      setPwMsg('Password updated successfully.');
    } catch (err) {
      setPwErr(err.message);
    }
  };

  return (
    <div className="max-w-2xl space-y-5">
      <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 p-5 sm:p-6 shadow-sm">
        <div className="flex flex-wrap items-center gap-4 pb-5 border-b border-slate-100 dark:border-slate-800">
          <div className="relative">
            <Avatar user={user} size="xl" />
            <input
              ref={avatarInputRef}
              type="file"
              accept="image/*"
              onChange={handleAvatarUpload}
              className="hidden"
            />
            <button
              type="button"
              onClick={() => avatarInputRef.current?.click()}
              title="Upload avatar"
              className="absolute -bottom-1 -right-1 p-2 rounded-full bg-indigo-600 hover:bg-indigo-700 text-white shadow-md transition"
            >
              <Camera className="w-3.5 h-3.5" />
            </button>
          </div>
          <div>
            <h2 className="text-lg font-bold text-slate-900 dark:text-white">{user.full_name}</h2>
            <p className="text-sm text-slate-500 dark:text-slate-400">
              @{user.username} • <span className="capitalize">{user.role}</span>
            </p>
            <p className="text-xs text-slate-400 mt-0.5">
              Click the camera icon to upload a local PNG/JPG/WEBP avatar (max 5 MB).
            </p>
          </div>
        </div>

        <form onSubmit={handleSaveProfile} className="mt-5 space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400 mb-1.5">
                Full Name
              </label>
              <input
                type="text"
                required
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                className="w-full px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400 mb-1.5">
                Department / Tag
              </label>
              <input
                type="text"
                value={department}
                onChange={(e) => setDepartment(e.target.value)}
                className="w-full px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400 mb-1.5">
              Presence Status
            </label>
            <div className="flex gap-2">
              {['online', 'away'].map((st) => (
                <button
                  key={st}
                  type="button"
                  onClick={() => setPresenceStatus(st)}
                  className={`px-3.5 py-1.5 rounded-xl text-xs font-semibold capitalize border transition ${
                    presenceStatus === st
                      ? 'bg-indigo-600 text-white border-indigo-600'
                      : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
                  }`}
                >
                  {st}
                </button>
              ))}
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400 mb-1.5">
              Bio
            </label>
            <textarea
              rows={3}
              value={bio}
              onChange={(e) => setBio(e.target.value)}
              placeholder="What do you work on?"
              className="w-full px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm"
            />
          </div>

          {profileMsg && (
            <p className="text-xs text-emerald-600 dark:text-emerald-400 font-medium flex items-center gap-1">
              <Check className="w-3.5 h-3.5" /> {profileMsg}
            </p>
          )}
          {profileErr && <p className="text-xs text-rose-600 dark:text-rose-400">{profileErr}</p>}

          <button
            type="submit"
            disabled={saving}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white text-sm font-semibold transition"
          >
            <Save className="w-4 h-4" /> {saving ? 'Saving...' : 'Save Profile'}
          </button>
        </form>
      </div>

      {/* Password Change */}
      <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 p-5 sm:p-6 shadow-sm">
        <h3 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2 mb-4">
          <KeyRound className="w-4 h-4 text-indigo-600" /> Change Password
        </h3>
        <form onSubmit={handleChangePassword} className="space-y-3">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <input
              type="password"
              required
              value={currentPassword}
              onChange={(e) => setCurrentPassword(e.target.value)}
              placeholder="Current password"
              className="px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm"
            />
            <input
              type="password"
              required
              minLength={6}
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              placeholder="New password (min 6 chars)"
              className="px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm"
            />
          </div>
          {pwMsg && <p className="text-xs text-emerald-600 dark:text-emerald-400">{pwMsg}</p>}
          {pwErr && <p className="text-xs text-rose-600 dark:text-rose-400">{pwErr}</p>}
          <button
            type="submit"
            className="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-900 dark:bg-slate-700 dark:hover:bg-slate-600 text-white text-xs font-semibold transition"
          >
            Update Password
          </button>
        </form>
      </div>
    </div>
  );
}
