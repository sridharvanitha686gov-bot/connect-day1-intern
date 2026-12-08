import React from 'react';
import { getAvatarColor, getInitials } from '../lib/format';

function Avatar({ user, size = 'md', showPresence = true }) {
  const sizeMap = {
    xs: 'w-7 h-7 text-xs',
    sm: 'w-8 h-8 text-xs',
    md: 'w-10 h-10 text-sm',
    lg: 'w-14 h-14 text-lg',
    xl: 'w-20 h-20 text-2xl',
  };
  const dotMap = {
    xs: 'w-2 h-2',
    sm: 'w-2.5 h-2.5',
    md: 'w-3 h-3',
    lg: 'w-3.5 h-3.5',
    xl: 'w-4 h-4',
  };

  const presenceColor =
    user?.presence === 'online'
      ? 'bg-emerald-500'
      : user?.presence === 'away'
      ? 'bg-amber-400'
      : 'bg-slate-400';

  return (
    <div className="relative inline-flex shrink-0">
      {user?.avatar_path ? (
        <img
          src={user.avatar_path}
          alt={user.full_name || user.username}
          loading="lazy"
          decoding="async"
          className={`${sizeMap[size]} rounded-full object-cover ring-2 ring-white dark:ring-slate-900`}
        />
      ) : (
        <div
          className={`${sizeMap[size]} ${getAvatarColor(
            user?.id
          )} rounded-full flex items-center justify-center font-semibold text-white ring-2 ring-white dark:ring-slate-900 select-none`}
        >
          {getInitials(user?.full_name || user?.username)}
        </div>
      )}
      {showPresence && user?.presence && (
        <span
          title={`Status: ${user.presence}`}
          className={`${dotMap[size]} ${presenceColor} absolute bottom-0 right-0 rounded-full ring-2 ring-white dark:ring-slate-900`}
        />
      )}
    </div>
  );
}

export default React.memo(Avatar);
