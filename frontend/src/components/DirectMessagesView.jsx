import React, { useEffect, useRef, useState } from 'react';
import { Check, CheckCheck, MessageSquare, Plus, Send, Users, X } from 'lucide-react';
import Avatar from './Avatar';
import { api } from '../lib/api';
import { formatTime } from '../lib/format';
import { getSocket } from '../lib/socket';

export default function DirectMessagesView({
  currentUser,
  users,
  initialPeerId,
  onUnreadChange,
}) {
  const [tab, setTab] = useState('dm'); // 'dm' | 'group'
  const [conversations, setConversations] = useState([]);
  const [groups, setGroups] = useState([]);
  const [selectedPeerId, setSelectedPeerId] = useState(initialPeerId || null);
  const [selectedGroupId, setSelectedGroupId] = useState(null);
  const [messages, setMessages] = useState([]);
  const [groupMessages, setGroupMessages] = useState([]);
  const [draft, setDraft] = useState('');
  const [typingUserIds, setTypingUserIds] = useState({});
  const [showGroupModal, setShowGroupModal] = useState(false);
  const [groupName, setGroupName] = useState('');
  const [groupDesc, setGroupDesc] = useState('');
  const [groupMembers, setGroupMembers] = useState([]);

  const bottomRef = useRef(null);
  const typingTimerRef = useRef(null);

  const loadSidebar = async () => {
    try {
      const [convs, grps] = await Promise.all([api.listConversations(), api.listGroups()]);
      setConversations(convs);
      setGroups(grps);
      const totalUnread = convs.reduce((sum, c) => sum + (c.unread_count || 0), 0);
      onUnreadChange && onUnreadChange(totalUnread);
      if (!selectedPeerId && !initialPeerId && convs.length > 0) {
        setSelectedPeerId(convs[0].user.id);
      }
    } catch (err) {
      console.error(err);
    }
  };

  useEffect(() => {
    loadSidebar();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (initialPeerId) {
      setTab('dm');
      setSelectedPeerId(initialPeerId);
    }
  }, [initialPeerId]);

  useEffect(() => {
    if (tab !== 'dm' || !selectedPeerId) return;
    let active = true;
    (async () => {
      try {
        const hist = await api.getDmHistory(selectedPeerId);
        if (!active) return;
        setMessages(hist);
        const socket = getSocket();
        if (socket && socket.connected) {
          socket.emit('mark_read', { sender_id: selectedPeerId });
        } else {
          await api.markDmRead(selectedPeerId);
        }
        setConversations((prev) =>
          prev.map((c) => (c.user.id === selectedPeerId ? { ...c, unread_count: 0 } : c))
        );
      } catch (err) {
        console.error(err);
      }
    })();
    return () => {
      active = false;
    };
  }, [tab, selectedPeerId]);

  useEffect(() => {
    if (tab !== 'group' || !selectedGroupId) return;
    let active = true;
    (async () => {
      try {
        const hist = await api.getGroupMessages(selectedGroupId);
        if (!active) return;
        setGroupMessages(hist);
        const socket = getSocket();
        if (socket && socket.connected) {
          socket.emit('join_group', { group_id: selectedGroupId });
        }
      } catch (err) {
        console.error(err);
      }
    })();
    return () => {
      active = false;
    };
  }, [tab, selectedGroupId]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, groupMessages, selectedPeerId, selectedGroupId, tab]);

  useEffect(() => {
    const socket = getSocket();
    if (!socket) return;

    const handleNewDm = (msg) => {
      const peerId = msg.sender_id === currentUser.id ? msg.receiver_id : msg.sender_id;
      setConversations((prev) => {
        const exists = prev.some((c) => c.user.id === peerId);
        let updated = prev;
        if (exists) {
          updated = prev.map((c) => {
            if (c.user.id !== peerId) return c;
            const isIncomingOpen = tab === 'dm' && selectedPeerId === peerId && msg.sender_id === peerId;
            return {
              ...c,
              last_message: msg,
              unread_count:
                msg.sender_id === currentUser.id || isIncomingOpen ? 0 : (c.unread_count || 0) + 1,
            };
          });
        }
        const total = updated.reduce((s, c) => s + (c.unread_count || 0), 0);
        onUnreadChange && onUnreadChange(total);
        if (!exists) {
          // New peer appeared (e.g. newly provisioned user) - refresh sidebar list.
          loadSidebar();
        }
        return updated;
      });

      if (tab === 'dm' && selectedPeerId === peerId) {
        setMessages((prev) => (prev.some((m) => m.id === msg.id) ? prev : [...prev, msg]));
        if (msg.sender_id === peerId) {
          socket.emit('mark_read', { sender_id: peerId });
        }
      }
    };

    const handleMessagesRead = ({ reader_id, message_ids }) => {
      if (tab === 'dm' && selectedPeerId === reader_id) {
        const idSet = new Set(message_ids);
        setMessages((prev) =>
          prev.map((m) => (idSet.has(m.id) ? { ...m, is_read: true } : m))
        );
      }
    };

    const handleTyping = ({ user_id, receiver_id, group_id, is_typing }) => {
      const key = group_id ? `g_${group_id}` : `u_${user_id}`;
      if (receiver_id && receiver_id !== currentUser.id) return;
      setTypingUserIds((prev) => ({ ...prev, [key]: is_typing ? user_id : null }));
    };

    const handleNewGroupMsg = (msg) => {
      if (tab === 'group' && selectedGroupId === msg.group_id) {
        setGroupMessages((prev) => (prev.some((m) => m.id === msg.id) ? prev : [...prev, msg]));
      }
    };

    const handleGroupCreated = (grp) => {
      setGroups((prev) => (prev.some((g) => g.id === grp.id) ? prev : [grp, ...prev]));
      socket.emit('join_group', { group_id: grp.id });
    };

    const handlePresence = ({ user_id, presence }) => {
      setConversations((prev) =>
        prev.map((c) => (c.user.id === user_id ? { ...c, user: { ...c.user, presence } } : c))
      );
    };

    const handleReconnect = async () => {
      // Re-sync active conversation after LAN reconnect.
      try {
        if (tab === 'dm' && selectedPeerId) {
          const hist = await api.getDmHistory(selectedPeerId);
          setMessages(hist);
          socket.emit('mark_read', { sender_id: selectedPeerId });
        } else if (tab === 'group' && selectedGroupId) {
          socket.emit('join_group', { group_id: selectedGroupId });
          const hist = await api.getGroupMessages(selectedGroupId);
          setGroupMessages(hist);
        }
        await loadSidebar();
      } catch (err) {
        console.error('Reconnect sync failed', err);
      }
    };

    socket.on('new_message', handleNewDm);
    socket.on('messages_read', handleMessagesRead);
    socket.on('user_typing', handleTyping);
    socket.on('new_group_message', handleNewGroupMsg);
    socket.on('group_created', handleGroupCreated);
    socket.on('presence_update', handlePresence);
    socket.on('connect', handleReconnect);

    return () => {
      socket.off('new_message', handleNewDm);
      socket.off('messages_read', handleMessagesRead);
      socket.off('user_typing', handleTyping);
      socket.off('new_group_message', handleNewGroupMsg);
      socket.off('group_created', handleGroupCreated);
      socket.off('presence_update', handlePresence);
      socket.off('connect', handleReconnect);
    };
  }, [currentUser.id, tab, selectedPeerId, selectedGroupId, onUnreadChange]);

  const emitTyping = (isTyping) => {
    const socket = getSocket();
    if (!socket || !socket.connected) return;
    if (tab === 'dm' && selectedPeerId) {
      socket.emit('typing', { receiver_id: selectedPeerId, is_typing: isTyping });
    } else if (tab === 'group' && selectedGroupId) {
      socket.emit('typing', { group_id: selectedGroupId, is_typing: isTyping });
    }
  };

  const handleDraftChange = (val) => {
    setDraft(val);
    emitTyping(true);
    if (typingTimerRef.current) clearTimeout(typingTimerRef.current);
    typingTimerRef.current = setTimeout(() => emitTyping(false), 1400);
  };

  const handleSend = async (e) => {
    e.preventDefault();
    const text = draft.trim();
    if (!text) return;
    setDraft('');
    emitTyping(false);

    const socket = getSocket();
    if (tab === 'dm' && selectedPeerId) {
      if (socket && socket.connected) {
        socket.emit('send_dm', { receiver_id: selectedPeerId, content: text });
      } else {
        const sent = await api.sendDm(selectedPeerId, text);
        setMessages((prev) => [...prev, sent]);
      }
    } else if (tab === 'group' && selectedGroupId) {
      if (socket && socket.connected) {
        socket.emit('send_group_message', { group_id: selectedGroupId, content: text });
      } else {
        const sent = await api.sendGroupMessage(selectedGroupId, text);
        setGroupMessages((prev) => [...prev, sent]);
      }
    }
  };

  const handleCreateGroup = async (e) => {
    e.preventDefault();
    if (!groupName.trim() || groupMembers.length === 0) return;
    try {
      const created = await api.createGroup({
        name: groupName.trim(),
        description: groupDesc.trim(),
        member_ids: groupMembers,
      });
      setGroups((prev) => [created, ...prev]);
      setShowGroupModal(false);
      setGroupName('');
      setGroupDesc('');
      setGroupMembers([]);
      setTab('group');
      setSelectedGroupId(created.id);
    } catch (err) {
      console.error(err);
    }
  };

  const activeConv = conversations.find((c) => c.user.id === selectedPeerId);
  const activePeer = activeConv?.user || users.find((u) => u.id === selectedPeerId);
  const activeGroup = groups.find((g) => g.id === selectedGroupId);

  const isPeerTyping =
    tab === 'dm' && selectedPeerId && typingUserIds[`u_${selectedPeerId}`] === selectedPeerId;
  const groupTypingUid = tab === 'group' && selectedGroupId && typingUserIds[`g_${selectedGroupId}`];
  const groupTypingUser = groupTypingUid && users.find((u) => u.id === groupTypingUid);

  return (
    <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 shadow-sm overflow-hidden grid grid-cols-1 md:grid-cols-12 h-[calc(100vh-140px)] min-h-[520px]">
      {/* Left Conversations List */}
      <div className="md:col-span-4 border-b md:border-b-0 md:border-r border-slate-200 dark:border-slate-800 flex flex-col min-h-0">
        <div className="p-3 border-b border-slate-100 dark:border-slate-800 flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => setTab('dm')}
            className={`flex-1 py-1.5 px-2.5 rounded-xl text-xs font-semibold flex items-center justify-center gap-1.5 transition ${
              tab === 'dm'
                ? 'bg-indigo-600 text-white'
                : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
            }`}
          >
            <MessageSquare className="w-3.5 h-3.5" /> Direct ({conversations.length})
          </button>
          <button
            type="button"
            onClick={() => setTab('group')}
            className={`flex-1 py-1.5 px-2.5 rounded-xl text-xs font-semibold flex items-center justify-center gap-1.5 transition ${
              tab === 'group'
                ? 'bg-indigo-600 text-white'
                : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
            }`}
          >
            <Users className="w-3.5 h-3.5" /> Groups ({groups.length})
          </button>
          <button
            type="button"
            onClick={() => setShowGroupModal(true)}
            title="New Group Chat"
            className="p-1.5 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-indigo-50 dark:hover:bg-indigo-950 text-slate-600 dark:text-slate-300 hover:text-indigo-600"
          >
            <Plus className="w-4 h-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800/70">
          {tab === 'dm' ? (
            conversations.map((conv) => {
              const selected = selectedPeerId === conv.user.id;
              return (
                <button
                  key={conv.user.id}
                  type="button"
                  onClick={() => setSelectedPeerId(conv.user.id)}
                  className={`w-full text-left px-3.5 py-3 flex items-center gap-3 transition ${
                    selected
                      ? 'bg-indigo-50/80 dark:bg-indigo-950/40'
                      : 'hover:bg-slate-50 dark:hover:bg-slate-800/40'
                  }`}
                >
                  <Avatar user={conv.user} size="md" />
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-sm font-semibold text-slate-900 dark:text-white truncate">
                        {conv.user.full_name}
                      </span>
                      {conv.unread_count > 0 && (
                        <span className="px-1.5 py-0.5 rounded-full text-[10px] font-bold bg-indigo-600 text-white">
                          {conv.unread_count}
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-slate-500 dark:text-slate-400 truncate mt-0.5">
                      {conv.last_message ? conv.last_message.content : conv.user.department}
                    </p>
                  </div>
                </button>
              );
            })
          ) : groups.length === 0 ? (
            <div className="p-6 text-center text-xs text-slate-500 dark:text-slate-400">
              No group chats yet. Click <strong>+</strong> to start one.
            </div>
          ) : (
            groups.map((grp) => (
              <button
                key={grp.id}
                type="button"
                onClick={() => setSelectedGroupId(grp.id)}
                className={`w-full text-left px-3.5 py-3 flex items-center gap-3 transition ${
                  selectedGroupId === grp.id
                    ? 'bg-indigo-50/80 dark:bg-indigo-950/40'
                    : 'hover:bg-slate-50 dark:hover:bg-slate-800/40'
                }`}
              >
                <div className="w-10 h-10 rounded-full bg-indigo-600 text-white flex items-center justify-center shrink-0">
                  <Users className="w-5 h-5" />
                </div>
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-slate-900 dark:text-white truncate">
                    {grp.name}
                  </p>
                  <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                    {grp.members?.length || 0} members
                  </p>
                </div>
              </button>
            ))
          )}
        </div>
      </div>

      {/* Right Chat Thread */}
      <div className="md:col-span-8 flex flex-col min-h-0">
        {tab === 'dm' && activePeer ? (
          <>
            <div className="px-4 py-3 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <Avatar user={activePeer} size="sm" />
                <div>
                  <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                    {activePeer.full_name}
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    @{activePeer.username} • {activePeer.department} •{' '}
                    <span className="capitalize">{activePeer.presence || 'offline'}</span>
                  </p>
                </div>
              </div>
            </div>

            <div className="flex-1 overflow-y-auto p-4 space-y-2.5 bg-slate-50/50 dark:bg-slate-950/40">
              {messages.length === 0 ? (
                <div className="h-full flex flex-col items-center justify-center text-center text-xs text-slate-400">
                  <MessageSquare className="w-8 h-8 mb-2 opacity-40" />
                  Say hello to {activePeer.full_name} over the LAN!
                </div>
              ) : (
                messages.map((m) => {
                  const mine = m.sender_id === currentUser.id;
                  return (
                    <div key={m.id} className={`flex ${mine ? 'justify-end' : 'justify-start'}`}>
                      <div
                        className={`max-w-[78%] rounded-2xl px-3.5 py-2 text-sm shadow-sm ${
                          mine
                            ? 'bg-indigo-600 text-white rounded-br-sm'
                            : 'bg-white dark:bg-slate-800 text-slate-800 dark:text-slate-100 border border-slate-200/70 dark:border-slate-700 rounded-bl-sm'
                        }`}
                      >
                        <p className="whitespace-pre-wrap break-words">{m.content}</p>
                        <div
                          className={`mt-1 flex items-center justify-end gap-1 text-[10px] ${
                            mine ? 'text-indigo-200' : 'text-slate-400'
                          }`}
                        >
                          <span>{formatTime(m.created_at)}</span>
                          {mine &&
                            (m.is_read ? (
                              <CheckCheck className="w-3.5 h-3.5 text-emerald-300" />
                            ) : (
                              <Check className="w-3.5 h-3.5" />
                            ))}
                        </div>
                      </div>
                    </div>
                  );
                })
              )}
              {isPeerTyping && (
                <p className="text-xs italic text-slate-400 px-1">
                  {activePeer.full_name} is typing...
                </p>
              )}
              <div ref={bottomRef} />
            </div>

            <form
              onSubmit={handleSend}
              className="p-3 border-t border-slate-100 dark:border-slate-800 flex items-center gap-2 bg-white dark:bg-slate-900"
            >
              <input
                type="text"
                value={draft}
                onChange={(e) => handleDraftChange(e.target.value)}
                placeholder={`Message ${activePeer.full_name}...`}
                className="flex-1 px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
              />
              <button
                type="submit"
                disabled={!draft.trim()}
                className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white text-sm font-medium inline-flex items-center gap-1.5 transition"
              >
                <Send className="w-4 h-4" /> Send
              </button>
            </form>
          </>
        ) : tab === 'group' && activeGroup ? (
          <>
            <div className="px-4 py-3 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between">
              <div>
                <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                  {activeGroup.name}
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  {activeGroup.members.map((m) => m.full_name).join(', ')}
                </p>
              </div>
            </div>
            <div className="flex-1 overflow-y-auto p-4 space-y-2.5 bg-slate-50/50 dark:bg-slate-950/40">
              {groupMessages.map((m) => {
                const mine = m.sender_id === currentUser.id;
                return (
                  <div key={m.id} className={`flex ${mine ? 'justify-end' : 'justify-start'}`}>
                    <div
                      className={`max-w-[78%] rounded-2xl px-3.5 py-2 text-sm shadow-sm ${
                        mine
                          ? 'bg-indigo-600 text-white rounded-br-sm'
                          : 'bg-white dark:bg-slate-800 text-slate-800 dark:text-slate-100 border border-slate-200/70 dark:border-slate-700 rounded-bl-sm'
                      }`}
                    >
                      {!mine && (
                        <p className="text-[11px] font-semibold text-indigo-600 dark:text-indigo-400 mb-0.5">
                          {m.sender?.full_name || 'Member'}
                        </p>
                      )}
                      <p className="whitespace-pre-wrap break-words">{m.content}</p>
                      <p
                        className={`mt-1 text-[10px] text-right ${
                          mine ? 'text-indigo-200' : 'text-slate-400'
                        }`}
                      >
                        {formatTime(m.created_at)}
                      </p>
                    </div>
                  </div>
                );
              })}
              {groupTypingUser && (
                <p className="text-xs italic text-slate-400 px-1">
                  {groupTypingUser.full_name} is typing...
                </p>
              )}
              <div ref={bottomRef} />
            </div>
            <form
              onSubmit={handleSend}
              className="p-3 border-t border-slate-100 dark:border-slate-800 flex items-center gap-2 bg-white dark:bg-slate-900"
            >
              <input
                type="text"
                value={draft}
                onChange={(e) => handleDraftChange(e.target.value)}
                placeholder={`Message #${activeGroup.name}...`}
                className="flex-1 px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
              />
              <button
                type="submit"
                disabled={!draft.trim()}
                className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white text-sm font-medium inline-flex items-center gap-1.5 transition"
              >
                <Send className="w-4 h-4" /> Send
              </button>
            </form>
          </>
        ) : (
          <div className="flex-1 flex flex-col items-center justify-center text-slate-400 text-sm p-6 text-center">
            <MessageSquare className="w-10 h-10 mb-2 opacity-40" />
            Select a teammate or group chat to begin messaging.
          </div>
        )}
      </div>

      {/* Create Group Modal */}
      {showGroupModal && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-sm flex items-center justify-center p-4">
          <form
            onSubmit={handleCreateGroup}
            className="w-full max-w-md bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-5 shadow-xl space-y-3"
          >
            <div className="flex items-center justify-between">
              <h3 className="font-semibold text-base text-slate-900 dark:text-white">
                Create Group Chat
              </h3>
              <button
                type="button"
                onClick={() => setShowGroupModal(false)}
                className="p-1 rounded-lg text-slate-400 hover:text-slate-600"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <input
              type="text"
              required
              value={groupName}
              onChange={(e) => setGroupName(e.target.value)}
              placeholder="Group name (e.g. Engineering Ops)"
              className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm"
            />
            <input
              type="text"
              value={groupDesc}
              onChange={(e) => setGroupDesc(e.target.value)}
              placeholder="Short description (optional)"
              className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm"
            />
            <div className="max-h-44 overflow-y-auto border border-slate-200 dark:border-slate-700 rounded-xl divide-y divide-slate-100 dark:divide-slate-800">
              {users
                .filter((u) => u.id !== currentUser.id)
                .map((u) => {
                  const checked = groupMembers.includes(u.id);
                  return (
                    <label
                      key={u.id}
                      className="flex items-center gap-2.5 px-3 py-2 text-sm cursor-pointer hover:bg-slate-50 dark:hover:bg-slate-800/60"
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() =>
                          setGroupMembers((prev) =>
                            checked ? prev.filter((id) => id !== u.id) : [...prev, u.id]
                          )
                        }
                        className="rounded border-slate-300 text-indigo-600"
                      />
                      <Avatar user={u} size="xs" />
                      <span className="truncate">{u.full_name}</span>
                      <span className="text-xs text-slate-400 ml-auto">{u.department}</span>
                    </label>
                  );
                })}
            </div>
            <button
              type="submit"
              disabled={!groupName.trim() || groupMembers.length === 0}
              className="w-full py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white text-sm font-semibold"
            >
              Create Group
            </button>
          </form>
        </div>
      )}
    </div>
  );
}
