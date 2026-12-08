import React, { useRef, useState } from 'react';
import {
  BarChart3,
  Bold,
  Calendar,
  Code,
  Eye,
  FileText,
  Image as ImageIcon,
  Italic,
  List,
  Megaphone,
  Paperclip,
  Pin,
  Plus,
  Send,
  Trash2,
  X,
} from 'lucide-react';
import Avatar from './Avatar';
import MarkdownContent from './MarkdownContent';
import { api } from '../lib/api';

export default function PostComposer({
  user,
  channels,
  activeChannelId,
  defaultPostType = 'standard',
  onCreated,
}) {
  const [content, setContent] = useState('');
  const [channelId, setChannelId] = useState(
    activeChannelId || (channels[0] ? channels[0].id : '')
  );
  const [postType, setPostType] = useState(defaultPostType);
  const [isPinned, setIsPinned] = useState(false);
  const [previewMode, setPreviewMode] = useState(false);

  // Event fields
  const [eventTitle, setEventTitle] = useState('');
  const [eventDate, setEventDate] = useState('');
  const [eventLocation, setEventLocation] = useState('');

  // Poll fields
  const [pollQuestion, setPollQuestion] = useState('');
  const [pollOptions, setPollOptions] = useState(['', '']);
  const [pollAllowMultiple, setPollAllowMultiple] = useState(false);

  // Attachments
  const [files, setFiles] = useState([]);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const fileInputRef = useRef(null);
  const textareaRef = useRef(null);

  React.useEffect(() => {
    if (activeChannelId) {
      setChannelId(activeChannelId);
    } else if (!channelId && channels.length > 0) {
      setChannelId(channels[0].id);
    }
  }, [activeChannelId, channels, channelId]);

  const insertMarkdown = (before, after = '') => {
    const el = textareaRef.current;
    if (!el) return;
    const start = el.selectionStart;
    const end = el.selectionEnd;
    const selected = content.slice(start, end);
    const next = content.slice(0, start) + before + selected + after + content.slice(end);
    setContent(next);
    setTimeout(() => {
      el.focus();
      el.setSelectionRange(start + before.length, end + before.length);
    }, 0);
  };

  const handleFilesSelected = (e) => {
    const chosen = Array.from(e.target.files || []);
    if (chosen.length === 0) return;
    setError('');
    const merged = [...files, ...chosen].slice(0, 6);
    setFiles(merged);
    e.target.value = '';
  };

  const removeFile = (index) => {
    setFiles((prev) => prev.filter((_, i) => i !== index));
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!content.trim() || !channelId) return;
    setError('');
    setSubmitting(true);

    try {
      const fd = new FormData();
      fd.append('channel_id', String(channelId));
      fd.append('content', content.trim());
      fd.append('post_type', postType);
      fd.append('is_pinned', String(isPinned));

      if (postType === 'event') {
        fd.append('event_title', eventTitle.trim() || 'Team Event');
        if (eventDate.trim()) fd.append('event_date', eventDate.trim());
        if (eventLocation.trim()) fd.append('event_location', eventLocation.trim());
      }

      if (postType === 'poll') {
        const cleanOpts = pollOptions.map((o) => o.trim()).filter(Boolean);
        if (!pollQuestion.trim() || cleanOpts.length < 2) {
          throw new Error('Polls need a question and at least 2 options.');
        }
        fd.append('poll_question', pollQuestion.trim());
        fd.append('poll_options', JSON.stringify(cleanOpts));
        fd.append('poll_allow_multiple', String(pollAllowMultiple));
      }

      files.forEach((f) => fd.append('files', f));

      const created = await api.createPost(fd);
      setContent('');
      setFiles([]);
      setEventTitle('');
      setEventDate('');
      setEventLocation('');
      setPollQuestion('');
      setPollOptions(['', '']);
      setPollAllowMultiple(false);
      setIsPinned(false);
      setPostType(defaultPostType);
      setPreviewMode(false);
      onCreated && onCreated(created);
    } catch (err) {
      setError(err.message || 'Failed to publish post');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <form
      onSubmit={handleSubmit}
      className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 shadow-sm p-4 sm:p-5"
    >
      <div className="flex items-start gap-3">
        <Avatar user={user} size="md" />
        <div className="flex-1 min-w-0">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-2.5">
            <div className="flex flex-wrap items-center gap-1.5">
              {[
                { id: 'standard', label: 'Update', icon: FileText },
                { id: 'announcement', label: 'Announcement', icon: Megaphone },
                { id: 'event', label: 'Event', icon: Calendar },
                { id: 'poll', label: 'Poll', icon: BarChart3 },
              ].map((tab) => {
                const Icon = tab.icon;
                const active = postType === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setPostType(tab.id)}
                    className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-medium transition ${
                      active
                        ? 'bg-indigo-600 text-white shadow-sm'
                        : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700'
                    }`}
                  >
                    <Icon className="w-3.5 h-3.5" />
                    {tab.label}
                  </button>
                );
              })}
            </div>

            <select
              value={channelId}
              onChange={(e) => setChannelId(e.target.value)}
              className="px-2.5 py-1 rounded-lg text-xs font-medium border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-200 focus:outline-none focus:ring-2 focus:ring-indigo-500"
            >
              {channels.map((ch) => (
                <option key={ch.id} value={ch.id}>
                  #{ch.name}
                </option>
              ))}
            </select>
          </div>

          {postType === 'event' && (
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 mb-3 p-3 rounded-xl bg-sky-50/70 dark:bg-sky-950/30 border border-sky-200/70 dark:border-sky-900">
              <input
                type="text"
                value={eventTitle}
                onChange={(e) => setEventTitle(e.target.value)}
                placeholder="Event title *"
                className="px-3 py-1.5 rounded-lg text-xs border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 focus:outline-none focus:ring-2 focus:ring-indigo-500"
              />
              <input
                type="text"
                value={eventDate}
                onChange={(e) => setEventDate(e.target.value)}
                placeholder="Date & Time (e.g. Fri 3:00 PM)"
                className="px-3 py-1.5 rounded-lg text-xs border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 focus:outline-none focus:ring-2 focus:ring-indigo-500"
              />
              <input
                type="text"
                value={eventLocation}
                onChange={(e) => setEventLocation(e.target.value)}
                placeholder="Location (e.g. Room 2A)"
                className="px-3 py-1.5 rounded-lg text-xs border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 focus:outline-none focus:ring-2 focus:ring-indigo-500"
              />
            </div>
          )}

          {postType === 'poll' && (
            <div className="mb-3 p-3 rounded-xl bg-violet-50/70 dark:bg-violet-950/30 border border-violet-200/70 dark:border-violet-900 space-y-2">
              <input
                type="text"
                value={pollQuestion}
                onChange={(e) => setPollQuestion(e.target.value)}
                placeholder="Ask a poll question..."
                className="w-full px-3 py-1.5 rounded-lg text-xs font-medium border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 focus:outline-none focus:ring-2 focus:ring-indigo-500"
              />
              <div className="space-y-1.5">
                {pollOptions.map((opt, idx) => (
                  <div key={idx} className="flex items-center gap-1.5">
                    <input
                      type="text"
                      value={opt}
                      onChange={(e) => {
                        const copy = [...pollOptions];
                        copy[idx] = e.target.value;
                        setPollOptions(copy);
                      }}
                      placeholder={`Option ${idx + 1}`}
                      className="flex-1 px-3 py-1.5 rounded-lg text-xs border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                    />
                    {pollOptions.length > 2 && (
                      <button
                        type="button"
                        onClick={() => setPollOptions((prev) => prev.filter((_, i) => i !== idx))}
                        className="p-1.5 rounded-lg text-slate-400 hover:text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-950/50"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                ))}
              </div>
              <div className="flex items-center justify-between pt-1">
                {pollOptions.length < 8 ? (
                  <button
                    type="button"
                    onClick={() => setPollOptions((prev) => [...prev, ''])}
                    className="inline-flex items-center gap-1 text-xs font-medium text-indigo-600 dark:text-indigo-400 hover:underline"
                  >
                    <Plus className="w-3.5 h-3.5" /> Add Option
                  </button>
                ) : (
                  <span />
                )}
                <label className="inline-flex items-center gap-1.5 text-xs text-slate-600 dark:text-slate-300 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={pollAllowMultiple}
                    onChange={(e) => setPollAllowMultiple(e.target.checked)}
                    className="rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
                  />
                  Allow multiple choices
                </label>
              </div>
            </div>
          )}

          {previewMode ? (
            <div className="min-h-[92px] p-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-800/40">
              {content.trim() ? (
                <MarkdownContent content={content} />
              ) : (
                <p className="text-xs text-slate-400 italic">Nothing to preview yet...</p>
              )}
            </div>
          ) : (
            <textarea
              ref={textareaRef}
              rows={3}
              value={content}
              onChange={(e) => setContent(e.target.value)}
              placeholder="Share an update, Markdown snippet, @mention a teammate, or tag with #hashtags..."
              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-800/50 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500 resize-y"
            />
          )}

          {files.length > 0 && (
            <div className="mt-2.5 flex flex-wrap gap-2">
              {files.map((f, idx) => {
                const isImg = f.type.startsWith('image/');
                return (
                  <div
                    key={idx}
                    className="relative group flex items-center gap-2 px-2.5 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs"
                  >
                    {isImg ? (
                      <ImageIcon className="w-4 h-4 text-indigo-500" />
                    ) : (
                      <FileText className="w-4 h-4 text-amber-500" />
                    )}
                    <span className="max-w-[160px] truncate font-medium">{f.name}</span>
                    <button
                      type="button"
                      onClick={() => removeFile(idx)}
                      className="p-0.5 rounded-full hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-500"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                );
              })}
            </div>
          )}

          {error && (
            <p className="mt-2 text-xs text-rose-600 dark:text-rose-400 font-medium">{error}</p>
          )}

          <div className="mt-3 flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => insertMarkdown('**', '**')}
                title="Bold"
                className="p-1.5 rounded-lg text-slate-500 hover:text-slate-800 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <Bold className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => insertMarkdown('_', '_')}
                title="Italic"
                className="p-1.5 rounded-lg text-slate-500 hover:text-slate-800 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <Italic className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => insertMarkdown('`', '`')}
                title="Inline code"
                className="p-1.5 rounded-lg text-slate-500 hover:text-slate-800 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <Code className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => insertMarkdown('\n- ')}
                title="Bullet list"
                className="p-1.5 rounded-lg text-slate-500 hover:text-slate-800 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <List className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => setPreviewMode((p) => !p)}
                title="Preview Markdown"
                className={`p-1.5 rounded-lg transition ${
                  previewMode
                    ? 'bg-indigo-50 text-indigo-600 dark:bg-indigo-950/60 dark:text-indigo-400'
                    : 'text-slate-500 hover:text-slate-800 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800'
                }`}
              >
                <Eye className="w-4 h-4" />
              </button>

              <span className="w-px h-4 bg-slate-200 dark:bg-slate-700 mx-1" />

              <input
                ref={fileInputRef}
                type="file"
                multiple
                accept="image/*,.pdf,.docx,.txt"
                onChange={handleFilesSelected}
                className="hidden"
              />
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition"
              >
                <Paperclip className="w-4 h-4" />
                Attach Image / Doc
              </button>

              {user?.role === 'admin' && (
                <button
                  type="button"
                  onClick={() => setIsPinned((p) => !p)}
                  className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-medium transition ${
                    isPinned
                      ? 'bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300'
                      : 'text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800'
                  }`}
                >
                  <Pin className="w-3.5 h-3.5" />
                  Pin
                </button>
              )}
            </div>

            <button
              type="submit"
              disabled={submitting || !content.trim()}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white text-xs font-semibold shadow-sm transition"
            >
              <Send className="w-3.5 h-3.5" />
              {submitting ? 'Posting...' : 'Publish'}
            </button>
          </div>
        </div>
      </div>
    </form>
  );
}
