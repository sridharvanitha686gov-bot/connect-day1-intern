import React, { Suspense, lazy, useCallback, useEffect, useRef, useState } from 'react';
import {
  Bell,
  Calendar,
  Hash,
  Home,
  LogOut,
  Menu,
  MessageSquare,
  Moon,
  Network,
  Plus,
  Search,
  Shield,
  Sun,
  User as UserIcon,
  Users,
  Wifi,
  WifiOff,
  X,
} from 'lucide-react';
import AuthView from './components/AuthView';
import Avatar from './components/Avatar';
import PostComposer from './components/PostComposer';
import PostCard from './components/PostCard';
import { api, getToken, setToken } from './lib/api';
import { connectSocket, disconnectSocket } from './lib/socket';

const DirectMessagesView = lazy(() => import('./components/DirectMessagesView'));
const DirectoryView = lazy(() => import('./components/DirectoryView'));
const ProfileView = lazy(() => import('./components/ProfileView'));
const AdminPanelView = lazy(() => import('./components/AdminPanelView'));

const PAGE_SIZE = 25;

export default function App() {
  const [darkMode, setDarkMode] = useState(() => {
    const saved = localStorage.getItem('intrasocial_theme');
    if (saved) return saved === 'dark';
    return false; // default theme: light
  });

  const [booting, setBooting] = useState(true);
  const [allowRegistration, setAllowRegistration] = useState(true);
  const [currentUser, setCurrentUser] = useState(null);
  const [socketConnected, setSocketConnected] = useState(false);

  const [view, setView] = useState('feed'); // 'feed' | 'events' | 'messages' | 'directory' | 'profile' | 'admin'
  const [activeChannelId, setActiveChannelId] = useState(null);
  const [activeHashtag, setActiveHashtag] = useState('');
  const [feedTypeFilter, setFeedTypeFilter] = useState('');

  const [channels, setChannels] = useState([]);
  const [users, setUsers] = useState([]);
  const [posts, setPosts] = useState([]);
  const [loadingPosts, setLoadingPosts] = useState(false);
  const [hasMorePosts, setHasMorePosts] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);

  const activeChannelIdRef = useRef(activeChannelId);
  const viewRef = useRef(view);
  activeChannelIdRef.current = activeChannelId;
  viewRef.current = view;

  const [unreadCount, setUnreadCount] = useState(0);
  const [dmInitialPeerId, setDmInitialPeerId] = useState(null);

  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState(null);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  // Quick channel create modal for admin
  const [showChannelModal, setShowChannelModal] = useState(false);
  const [newChName, setNewChName] = useState('');
  const [newChDesc, setNewChDesc] = useState('');

  useEffect(() => {
    const root = document.documentElement;
    if (darkMode) {
      root.classList.add('dark');
      localStorage.setItem('intrasocial_theme', 'dark');
    } else {
      root.classList.remove('dark');
      localStorage.setItem('intrasocial_theme', 'light');
    }
  }, [darkMode]);

  const loadWorkspaceData = useCallback(async () => {
    try {
      const [chList, userList, convs] = await Promise.all([
        api.listChannels(),
        api.listUsers(),
        api.listConversations(),
      ]);
      setChannels(chList);
      setUsers(userList);
      setUnreadCount(convs.reduce((s, c) => s + (c.unread_count || 0), 0));
    } catch (err) {
      console.error(err);
    }
  }, []);

  const loadFeed = useCallback(async (offset = 0, append = false) => {
    if (append) {
      setLoadingMore(true);
    } else {
      setLoadingPosts(true);
    }
    try {
      const params = { limit: PAGE_SIZE, offset };
      if (view !== 'events') {
        if (activeChannelId) params.channel_id = activeChannelId;
        if (activeHashtag) params.hashtag = activeHashtag;
        if (feedTypeFilter) params.post_type = feedTypeFilter;
      }
      const list = await api.listPosts(params);
      setHasMorePosts(list.length === PAGE_SIZE);
      setPosts((prev) => {
        if (!append) return list;
        const existingIds = new Set(prev.map((p) => p.id));
        return [...prev, ...list.filter((p) => !existingIds.has(p.id))];
      });
    } catch (err) {
      console.error(err);
    } finally {
      setLoadingPosts(false);
      setLoadingMore(false);
    }
  }, [view, activeChannelId, activeHashtag, feedTypeFilter]);

  useEffect(() => {
    const handleUnauth = () => {
      disconnectSocket();
      setCurrentUser(null);
    };
    window.addEventListener('intrasocial:unauthorized', handleUnauth);
    return () => window.removeEventListener('intrasocial:unauthorized', handleUnauth);
  }, []);

  useEffect(() => {
    (async () => {
      try {
        const h = await api.health();
        setAllowRegistration(h.allow_registration !== false);
      } catch {
        // ignore
      }
      const token = getToken();
      if (token) {
        try {
          const me = await api.me();
          setCurrentUser(me);
        } catch {
          setToken(null);
        }
      }
      setBooting(false);
    })();
  }, []);

  useEffect(() => {
    if (!currentUser) return;
    loadWorkspaceData();
  }, [currentUser, loadWorkspaceData]);

  useEffect(() => {
    if (!currentUser) return;
    if (view === 'feed' || view === 'events') {
      loadFeed();
    }
  }, [currentUser, view, loadFeed]);

  // Socket.IO connection & real-time event wiring
  useEffect(() => {
    const token = getToken();
    if (!currentUser || !token) return;

    const socket = connectSocket(token);
    if (!socket) return;

    socket.on('connect', () => setSocketConnected(true));
    socket.on('disconnect', () => setSocketConnected(false));

    socket.on('new_post', (post) => {
      setPosts((prev) => {
        if (prev.some((p) => p.id === post.id)) return prev;
        const currentChannel = activeChannelIdRef.current;
        if (currentChannel && post.channel_id !== currentChannel) return prev;
        return [post, ...prev];
      });
    });

    socket.on('post_deleted', ({ post_id }) => {
      setPosts((prev) => prev.filter((p) => p.id !== post_id));
    });

    socket.on('post_liked', ({ post_id, like_count, reaction_counts }) => {
      setPosts((prev) =>
        prev.map((p) =>
          p.id === post_id ? { ...p, like_count, reaction_counts } : p
        )
      );
    });

    socket.on('new_comment', (comment) => {
      setPosts((prev) =>
        prev.map((p) => {
          if (p.id !== comment.post_id) return p;
          if ((p.comments || []).some((c) => c.id === comment.id)) return p;
          return {
            ...p,
            comments: [...(p.comments || []), comment],
            comment_count: (p.comment_count || 0) + 1,
          };
        })
      );
    });

    socket.on('comment_deleted', ({ post_id, comment_id }) => {
      setPosts((prev) =>
        prev.map((p) => {
          if (p.id !== post_id) return p;
          return {
            ...p,
            comments: (p.comments || []).filter((c) => c.id !== comment_id),
            comment_count: Math.max(0, (p.comment_count || 1) - 1),
          };
        })
      );
    });

    socket.on('poll_updated', ({ post_id, poll }) => {
      setPosts((prev) =>
        prev.map((p) => {
          if (p.id !== post_id) return p;
          return {
            ...p,
            poll: {
              ...poll,
              user_voted_option_ids: p.poll?.user_voted_option_ids || [],
            },
          };
        })
      );
    });

    socket.on('event_updated', ({ post_id, event }) => {
      setPosts((prev) =>
        prev.map((p) =>
          p.id === post_id
            ? { ...p, event: { ...event, my_rsvp: p.event?.my_rsvp } }
            : p
        )
      );
    });

    socket.on('channel_created', (ch) => {
      setChannels((prev) => (prev.some((c) => c.id === ch.id) ? prev : [...prev, ch]));
    });

    socket.on('channel_deleted', ({ id }) => {
      setChannels((prev) => prev.filter((c) => c.id !== id));
      if (activeChannelIdRef.current === id) setActiveChannelId(null);
    });

    socket.on('presence_update', ({ user_id, presence }) => {
      setUsers((prev) => prev.map((u) => (u.id === user_id ? { ...u, presence } : u)));
      setCurrentUser((prev) => (prev && prev.id === user_id ? { ...prev, presence } : prev));
    });

    socket.on('new_message', (msg) => {
      if (msg.sender_id !== currentUser.id && viewRef.current !== 'messages') {
        setUnreadCount((c) => c + 1);
      }
    });

    return () => {
      disconnectSocket();
      setSocketConnected(false);
    };
  }, [currentUser?.id]);

  // Debounced global search
  useEffect(() => {
    const q = searchQuery.trim();
    if (!q) {
      setSearchResults(null);
      return;
    }
    const timer = setTimeout(async () => {
      try {
        const res = await api.search(q);
        setSearchResults(res);
      } catch (err) {
        console.error(err);
      }
    }, 220);
    return () => clearTimeout(timer);
  }, [searchQuery]);

  const handleAuthSuccess = (token, user) => {
    setToken(token);
    setCurrentUser(user);
    setView('feed');
  };

  const handleLogout = () => {
    disconnectSocket();
    setToken(null);
    setCurrentUser(null);
  };

  const handleQuickCreateChannel = async (e) => {
    e.preventDefault();
    try {
      const ch = await api.createChannel({ name: newChName, description: newChDesc });
      setNewChName('');
      setNewChDesc('');
      setShowChannelModal(false);
      setChannels((prev) => (prev.some((c) => c.id === ch.id) ? prev : [...prev, ch]));
      setView('feed');
      setActiveChannelId(ch.id);
    } catch (err) {
      alert(err.message);
    }
  };

  const openChannel = useCallback((channelId) => {
    setView('feed');
    setActiveChannelId(channelId);
    setActiveHashtag('');
    setMobileMenuOpen(false);
    setSearchResults(null);
    setSearchQuery('');
  }, []);

  const handlePostUpdated = useCallback((updated) => {
    setPosts((prev) => prev.map((p) => (p.id === updated.id ? updated : p)));
  }, []);

  const handlePostDeleted = useCallback((deletedId) => {
    setPosts((prev) => prev.filter((p) => p.id !== deletedId));
  }, []);

  const handleHashtagClick = useCallback((tag) => {
    setView('feed');
    setActiveHashtag(tag);
  }, []);

  const openDmWithUser = (userId) => {
    setDmInitialPeerId(userId);
    setView('messages');
    setMobileMenuOpen(false);
    setSearchResults(null);
    setSearchQuery('');
  };

  if (booting) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50 dark:bg-slate-950 text-slate-500 text-sm">
        Connecting to Connect LAN...
      </div>
    );
  }

  if (!currentUser) {
    return (
      <AuthView
        onAuthSuccess={handleAuthSuccess}
        darkMode={darkMode}
        onToggleDark={() => setDarkMode((d) => !d)}
        allowRegistration={allowRegistration}
      />
    );
  }

  const displayedPosts =
    view === 'events'
      ? posts.filter((p) => p.post_type === 'announcement' || p.post_type === 'event' || p.is_pinned)
      : posts;

  const activeChannel = channels.find((c) => c.id === activeChannelId);

  const SidebarContent = (
    <div className="flex flex-col h-full">
      {/* Brand */}
      <div className="px-4 py-4 border-b border-[#D8BFD8]/70 dark:border-[#9400D3]/30 flex items-center justify-between">
        <div className="flex items-center gap-2.5">
          <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-[#9400D3] to-[#ED80E9] text-white flex items-center justify-center shadow-sm shadow-[#9400D3]/30">
            <Network className="w-5 h-5" />
          </div>
          <div>
            <h1 className="font-bold text-sm tracking-tight text-slate-900 dark:text-white">
              Connect
            </h1>
            <p className="text-[11px] text-[#9400D3] dark:text-[#ED80E9] font-medium">
              Wisteria Bloom • LAN
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => setMobileMenuOpen(false)}
          className="lg:hidden p-1 rounded-lg text-slate-400"
        >
          <X className="w-5 h-5" />
        </button>
      </div>

      {/* Main Nav */}
      <div className="flex-1 overflow-y-auto px-3 py-4 space-y-6">
        <div className="space-y-1">
          {[
            {
              id: 'feed',
              label: 'All Posts',
              icon: Home,
              onClick: () => openChannel(null),
              active: view === 'feed' && !activeChannelId,
            },
            {
              id: 'events',
              label: 'Announcements & Events',
              icon: Bell,
              onClick: () => {
                setView('events');
                setMobileMenuOpen(false);
              },
              active: view === 'events',
            },
            {
              id: 'messages',
              label: 'Direct Messages',
              icon: MessageSquare,
              badge: unreadCount > 0 ? unreadCount : null,
              onClick: () => {
                setView('messages');
                setMobileMenuOpen(false);
              },
              active: view === 'messages',
            },
            {
              id: 'directory',
              label: 'Team Directory',
              icon: Users,
              onClick: () => {
                setView('directory');
                setMobileMenuOpen(false);
              },
              active: view === 'directory',
            },
            {
              id: 'profile',
              label: 'My Profile',
              icon: UserIcon,
              onClick: () => {
                setView('profile');
                setMobileMenuOpen(false);
              },
              active: view === 'profile',
            },
            ...(currentUser.role === 'admin'
              ? [
                  {
                    id: 'admin',
                    label: 'Admin Panel',
                    icon: Shield,
                    onClick: () => {
                      setView('admin');
                      setMobileMenuOpen(false);
                    },
                    active: view === 'admin',
                  },
                ]
              : []),
          ].map((item) => {
            const Icon = item.icon;
            return (
              <button
                key={item.id}
                type="button"
                onClick={item.onClick}
                className={`w-full flex items-center justify-between px-3 py-2 rounded-xl text-sm font-medium transition ${
                  item.active
                    ? 'bg-indigo-600 text-white shadow-sm'
                    : 'text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800/70'
                }`}
              >
                <span className="flex items-center gap-2.5 truncate">
                  <Icon className="w-4 h-4 shrink-0" />
                  <span className="truncate">{item.label}</span>
                </span>
                {item.badge && (
                  <span
                    className={`px-1.5 py-0.5 rounded-full text-[10px] font-bold ${
                      item.active ? 'bg-white text-indigo-600' : 'bg-indigo-600 text-white'
                    }`}
                  >
                    {item.badge}
                  </span>
                )}
              </button>
            );
          })}
        </div>

        {/* Channels */}
        <div>
          <div className="px-3 mb-2 flex items-center justify-between">
            <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
              Channels
            </span>
            {currentUser.role === 'admin' && (
              <button
                type="button"
                onClick={() => setShowChannelModal(true)}
                title="Create Channel"
                className="p-1 rounded-lg text-slate-400 hover:text-indigo-600 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <Plus className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
          <div className="space-y-0.5">
            {channels.map((ch) => {
              const active = view === 'feed' && activeChannelId === ch.id;
              return (
                <button
                  key={ch.id}
                  type="button"
                  onClick={() => openChannel(ch.id)}
                  className={`w-full flex items-center justify-between px-3 py-2 rounded-xl text-sm transition ${
                    active
                      ? 'bg-indigo-50 text-indigo-700 dark:bg-indigo-950/60 dark:text-indigo-300 font-semibold'
                      : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800/60'
                  }`}
                >
                  <span className="flex items-center gap-2 truncate">
                    <Hash className="w-3.5 h-3.5 shrink-0 opacity-70" />
                    <span className="truncate">{ch.name}</span>
                  </span>
                  {ch.post_count > 0 && (
                    <span className="text-[11px] text-slate-400">{ch.post_count}</span>
                  )}
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* Footer User Card */}
      <div className="p-3 border-t border-slate-200/80 dark:border-slate-800 space-y-2">
        <div className="flex items-center gap-2.5 px-2 py-1.5">
          <Avatar user={currentUser} size="sm" />
          <div className="min-w-0 flex-1">
            <p className="text-xs font-semibold text-slate-900 dark:text-white truncate">
              {currentUser.full_name}
            </p>
            <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
              @{currentUser.username}
            </p>
          </div>
          <button
            type="button"
            onClick={() => setDarkMode((d) => !d)}
            title="Toggle Dark / Light Mode"
            className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            {darkMode ? <Sun className="w-4 h-4 text-amber-400" /> : <Moon className="w-4 h-4" />}
          </button>
          <button
            type="button"
            onClick={handleLogout}
            title="Sign Out"
            className="p-1.5 rounded-lg text-slate-500 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40"
          >
            <LogOut className="w-4 h-4" />
          </button>
        </div>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen flex bg-gradient-to-br from-[#D3D3FF]/45 via-[#F8F5FF] to-[#D8BFD8]/40 dark:from-[#14091E] dark:via-[#1B0D28] dark:to-[#14091E] text-slate-900 dark:text-slate-100">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:flex lg:w-64 lg:flex-col lg:fixed lg:inset-y-0 bg-white/95 dark:bg-[#1F102E] border-r border-[#D8BFD8]/80 dark:border-[#9400D3]/30 z-30">
        {SidebarContent}
      </aside>

      {/* Mobile Drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            onClick={() => setMobileMenuOpen(false)}
            className="fixed inset-0 bg-black/50 backdrop-blur-sm"
          />
          <aside className="relative w-72 max-w-[85vw] bg-white dark:bg-[#1F102E] h-full shadow-2xl z-10">
            {SidebarContent}
          </aside>
        </div>
      )}

      {/* Main Column */}
      <div className="flex-1 lg:pl-64 flex flex-col min-w-0">
        {/* Top Header */}
        <header className="sticky top-0 z-20 bg-white/85 dark:bg-[#1F102E]/85 backdrop-blur-md border-b border-[#D8BFD8]/80 dark:border-[#9400D3]/30 px-4 sm:px-6 py-3">
          <div className="max-w-5xl mx-auto flex items-center justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <button
                type="button"
                onClick={() => setMobileMenuOpen(true)}
                className="lg:hidden p-2 rounded-xl border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300"
              >
                <Menu className="w-4 h-4" />
              </button>
              <div className="min-w-0">
                <h2 className="text-sm sm:text-base font-bold text-slate-900 dark:text-white truncate">
                  {view === 'feed'
                    ? activeChannel
                      ? `#${activeChannel.name}`
                      : 'All LAN Posts'
                    : view === 'events'
                    ? 'Announcements & Events'
                    : view === 'messages'
                    ? 'Real-Time Messaging'
                    : view === 'directory'
                    ? 'Team Directory'
                    : view === 'profile'
                    ? 'My Profile'
                    : 'Admin Panel'}
                </h2>
                {view === 'feed' && activeChannel?.description && (
                  <p className="text-xs text-slate-500 dark:text-slate-400 truncate hidden sm:block">
                    {activeChannel.description}
                  </p>
                )}
              </div>
            </div>

            {/* Global Search + Socket Status */}
            <div className="flex items-center gap-2.5 flex-1 max-w-md justify-end">
              <div className="relative flex-1 max-w-xs">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search posts, #channels, people..."
                  className="w-full pl-9 pr-8 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs sm:text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
                />
                {searchQuery && (
                  <button
                    type="button"
                    onClick={() => {
                      setSearchQuery('');
                      setSearchResults(null);
                    }}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}

                {searchResults && (
                  <div className="absolute left-0 right-0 mt-2 bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-2xl p-3 max-h-[70vh] overflow-y-auto z-50 space-y-3">
                    {searchResults.users.length === 0 &&
                    searchResults.channels.length === 0 &&
                    searchResults.posts.length === 0 ? (
                      <p className="text-xs text-slate-400 text-center py-4">
                        No matches for &ldquo;{searchResults.query}&rdquo;
                      </p>
                    ) : (
                      <>
                        {searchResults.users.length > 0 && (
                          <div>
                            <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400 mb-1.5">
                              People
                            </p>
                            {searchResults.users.map((u) => (
                              <button
                                key={u.id}
                                type="button"
                                onClick={() => openDmWithUser(u.id)}
                                className="w-full flex items-center gap-2.5 p-2 rounded-xl hover:bg-slate-50 dark:hover:bg-slate-800 text-left"
                              >
                                <Avatar user={u} size="xs" />
                                <div className="min-w-0">
                                  <p className="text-xs font-semibold truncate">{u.full_name}</p>
                                  <p className="text-[11px] text-slate-400">
                                    @{u.username} • {u.department}
                                  </p>
                                </div>
                              </button>
                            ))}
                          </div>
                        )}
                        {searchResults.channels.length > 0 && (
                          <div>
                            <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400 mb-1.5">
                              Channels
                            </p>
                            {searchResults.channels.map((ch) => (
                              <button
                                key={ch.id}
                                type="button"
                                onClick={() => openChannel(ch.id)}
                                className="w-full flex items-center gap-2 p-2 rounded-xl hover:bg-slate-50 dark:hover:bg-slate-800 text-left text-xs"
                              >
                                <Hash className="w-3.5 h-3.5 text-indigo-500" />
                                <span className="font-semibold">#{ch.name}</span>
                              </button>
                            ))}
                          </div>
                        )}
                        {searchResults.posts.length > 0 && (
                          <div>
                            <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400 mb-1.5">
                              Posts
                            </p>
                            {searchResults.posts.map((p) => (
                              <button
                                key={p.id}
                                type="button"
                                onClick={() => openChannel(p.channel_id)}
                                className="w-full p-2 rounded-xl hover:bg-slate-50 dark:hover:bg-slate-800 text-left"
                              >
                                <p className="text-[11px] font-semibold text-indigo-600 dark:text-indigo-400">
                                  {p.author?.full_name} in #{p.channel_name}
                                </p>
                                <p className="text-xs text-slate-600 dark:text-slate-300 line-clamp-2">
                                  {p.content}
                                </p>
                              </button>
                            ))}
                          </div>
                        )}
                      </>
                    )}
                  </div>
                )}
              </div>

              <span
                title={socketConnected ? 'Real-time LAN WebSocket active' : 'Reconnecting...'}
                className={`hidden sm:inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-semibold ${
                  socketConnected
                    ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300'
                    : 'bg-amber-50 text-amber-700 dark:bg-amber-950/60 dark:text-amber-300'
                }`}
              >
                {socketConnected ? (
                  <Wifi className="w-3 h-3" />
                ) : (
                  <WifiOff className="w-3 h-3" />
                )}
                {socketConnected ? 'LAN Live' : 'Syncing'}
              </span>
            </div>
          </div>
        </header>

        {/* Main Workspace */}
        <main className="flex-1 px-4 sm:px-6 py-5">
          <div className="max-w-5xl mx-auto">
            {(view === 'feed' || view === 'events') && (
              <div className="space-y-5 max-w-3xl mx-auto">
                <PostComposer
                  user={currentUser}
                  channels={channels}
                  activeChannelId={activeChannelId}
                  defaultPostType={view === 'events' ? 'announcement' : 'standard'}
                  onCreated={(created) => {
                    setPosts((prev) =>
                      prev.some((p) => p.id === created.id) ? prev : [created, ...prev]
                    );
                  }}
                />

                {view === 'feed' && (
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-1.5">
                      {[
                        { id: '', label: 'All' },
                        { id: 'announcement', label: 'Announcements' },
                        { id: 'event', label: 'Events' },
                        { id: 'poll', label: 'Polls' },
                      ].map((f) => (
                        <button
                          key={f.id}
                          type="button"
                          onClick={() => setFeedTypeFilter(f.id)}
                          className={`px-3 py-1 rounded-full text-xs font-medium transition ${
                            feedTypeFilter === f.id
                              ? 'bg-slate-900 text-white dark:bg-white dark:text-slate-900'
                              : 'bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300'
                          }`}
                        >
                          {f.label}
                        </button>
                      ))}
                    </div>

                    {activeHashtag && (
                      <button
                        type="button"
                        onClick={() => setActiveHashtag('')}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-indigo-100 text-indigo-700 dark:bg-indigo-950 dark:text-indigo-300 text-xs font-semibold"
                      >
                        #{activeHashtag} <X className="w-3 h-3" />
                      </button>
                    )}
                  </div>
                )}

                {loadingPosts ? (
                  <div className="text-center py-10 text-sm text-slate-400">Loading feed...</div>
                ) : displayedPosts.length === 0 ? (
                  <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 p-10 text-center">
                    <Calendar className="w-8 h-8 mx-auto text-slate-300 dark:text-slate-600 mb-2" />
                    <p className="text-sm font-medium text-slate-700 dark:text-slate-300">
                      No posts here yet.
                    </p>
                    <p className="text-xs text-slate-400 mt-1">
                      Start the conversation above using Markdown, images, documents, or polls!
                    </p>
                  </div>
                ) : (
                  <div className="space-y-4">
                    {displayedPosts.map((post) => (
                      <PostCard
                        key={post.id}
                        post={post}
                        currentUser={currentUser}
                        onUpdated={handlePostUpdated}
                        onDeleted={handlePostDeleted}
                        onHashtagClick={handleHashtagClick}
                        onChannelClick={openChannel}
                      />
                    ))}
                    {hasMorePosts && view === 'feed' && (
                      <div className="flex justify-center pt-2">
                        <button
                          type="button"
                          disabled={loadingMore}
                          onClick={() => loadFeed(posts.length, true)}
                          className="px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-50 transition"
                        >
                          {loadingMore ? 'Loading...' : 'Load older posts'}
                        </button>
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}

            <Suspense
              fallback={
                <div className="text-center py-12 text-sm text-slate-400">Loading view...</div>
              }
            >
              {view === 'messages' && (
                <DirectMessagesView
                  currentUser={currentUser}
                  users={users}
                  initialPeerId={dmInitialPeerId}
                  onUnreadChange={setUnreadCount}
                />
              )}

              {view === 'directory' && (
                <DirectoryView
                  users={users}
                  currentUser={currentUser}
                  onMessageUser={openDmWithUser}
                />
              )}

              {view === 'profile' && (
                <ProfileView
                  user={currentUser}
                  onUserUpdated={(u) => {
                    setCurrentUser(u);
                    setUsers((prev) => prev.map((x) => (x.id === u.id ? u : x)));
                  }}
                />
              )}

              {view === 'admin' && currentUser.role === 'admin' && (
                <AdminPanelView
                  channels={channels}
                  onChannelsChanged={loadWorkspaceData}
                  onUsersChanged={loadWorkspaceData}
                />
              )}
            </Suspense>
          </div>
        </main>
      </div>

      {/* Quick Add Channel Modal */}
      {showChannelModal && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-sm flex items-center justify-center p-4">
          <form
            onSubmit={handleQuickCreateChannel}
            className="w-full max-w-sm bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-5 shadow-xl space-y-3"
          >
            <div className="flex items-center justify-between">
              <h3 className="font-bold text-sm">Create New Channel</h3>
              <button
                type="button"
                onClick={() => setShowChannelModal(false)}
                className="p-1 text-slate-400 hover:text-slate-600"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <input
              type="text"
              required
              value={newChName}
              onChange={(e) => setNewChName(e.target.value)}
              placeholder="channel-name (e.g. engineering)"
              className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm"
            />
            <input
              type="text"
              value={newChDesc}
              onChange={(e) => setNewChDesc(e.target.value)}
              placeholder="Description"
              className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm"
            />
            <button
              type="submit"
              className="w-full py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-semibold"
            >
              Create Channel
            </button>
          </form>
        </div>
      )}
    </div>
  );
}
