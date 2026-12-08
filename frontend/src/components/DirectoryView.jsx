import React, { useMemo, useState } from 'react';
import { MessageSquare, Search, Users } from 'lucide-react';
import Avatar from './Avatar';

export default function DirectoryView({ users, currentUser, onMessageUser }) {
  const [filter, setFilter] = useState('');
  const [dept, setDept] = useState('All');

  const departments = useMemo(() => {
    const set = new Set(users.map((u) => u.department || 'General'));
    return ['All', ...Array.from(set).sort()];
  }, [users]);

  const filtered = useMemo(() => {
    const q = filter.trim().toLowerCase();
    return users.filter((u) => {
      const matchesDept = dept === 'All' || (u.department || 'General') === dept;
      const matchesQ =
        !q ||
        u.full_name.toLowerCase().includes(q) ||
        u.username.toLowerCase().includes(q) ||
        (u.department || '').toLowerCase().includes(q);
      return matchesDept && matchesQ;
    });
  }, [users, filter, dept]);

  return (
    <div className="space-y-4">
      <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
            <Users className="w-4 h-4 text-indigo-600" />
            LAN Team Directory ({filtered.length})
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Browse colleagues on your local network and start a direct message.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={filter}
              onChange={(e) => setFilter(e.target.value)}
              placeholder="Filter teammates..."
              className="pl-8 pr-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs focus:outline-none focus:ring-2 focus:ring-indigo-500"
            />
          </div>
          <select
            value={dept}
            onChange={(e) => setDept(e.target.value)}
            className="px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs"
          >
            {departments.map((d) => (
              <option key={d} value={d}>
                {d}
              </option>
            ))}
          </select>
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
        {filtered.map((u) => (
          <div
            key={u.id}
            className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 p-4 flex flex-col justify-between gap-3 shadow-sm"
          >
            <div className="flex items-start gap-3">
              <Avatar user={u} size="lg" />
              <div className="min-w-0">
                <div className="flex items-center gap-1.5">
                  <h3 className="font-semibold text-sm text-slate-900 dark:text-white truncate">
                    {u.full_name}
                  </h3>
                  {u.role === 'admin' && (
                    <span className="px-1.5 py-0.5 rounded text-[10px] font-semibold bg-indigo-50 text-indigo-700 dark:bg-indigo-950 dark:text-indigo-300">
                      Admin
                    </span>
                  )}
                </div>
                <p className="text-xs text-slate-500 dark:text-slate-400">@{u.username}</p>
                <span className="mt-1 inline-block px-2 py-0.5 rounded-full text-[11px] font-medium bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300">
                  {u.department || 'General'}
                </span>
              </div>
            </div>

            {u.bio && (
              <p className="text-xs text-slate-600 dark:text-slate-300 line-clamp-2">{u.bio}</p>
            )}

            <div className="flex items-center justify-between pt-2 border-t border-slate-100 dark:border-slate-800">
              <span className="text-[11px] capitalize text-slate-500 dark:text-slate-400">
                {u.presence || 'offline'}
              </span>
              {u.id !== currentUser.id && (
                <button
                  type="button"
                  onClick={() => onMessageUser(u.id)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-indigo-50 hover:bg-indigo-100 text-indigo-700 dark:bg-indigo-950/60 dark:hover:bg-indigo-900/70 dark:text-indigo-300 text-xs font-semibold transition"
                >
                  <MessageSquare className="w-3.5 h-3.5" /> Message
                </button>
              )}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
