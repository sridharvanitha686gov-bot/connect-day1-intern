import React, { useState } from 'react';
import {
  Calendar,
  Check,
  Download,
  FileText,
  Heart,
  Lightbulb,
  MapPin,
  Megaphone,
  MessageSquare,
  PartyPopper,
  Pin,
  Send,
  ThumbsUp,
  Trash2,
  X,
} from 'lucide-react';
import Avatar from './Avatar';
import MarkdownContent from './MarkdownContent';
import { api } from '../lib/api';
import { formatBytes, formatRelativeTime } from '../lib/format';

const REACTIONS = [
  { id: 'like', label: 'Like', icon: ThumbsUp },
  { id: 'heart', label: 'Love', icon: Heart },
  { id: 'celebrate', label: 'Celebrate', icon: PartyPopper },
  { id: 'insightful', label: 'Insightful', icon: Lightbulb },
];

function PostCard({
  post,
  currentUser,
  onUpdated,
  onDeleted,
  onHashtagClick,
  onChannelClick,
}) {
  const [showComments, setShowComments] = useState((post.comments || []).length > 0);
  const [commentText, setCommentText] = useState('');
  const [commentBusy, setCommentBusy] = useState(false);
  const [lightboxSrc, setLightboxSrc] = useState(null);

  const canDelete = currentUser?.role === 'admin' || currentUser?.id === post.user_id;

  const handleReaction = async (reactionId) => {
    try {
      const res = await api.toggleLike(post.id, reactionId);
      onUpdated &&
        onUpdated({
          ...post,
          like_count: res.like_count,
          liked_by_me: res.liked_by_me,
          my_reaction: res.my_reaction,
          reaction_counts: res.reaction_counts,
        });
    } catch (err) {
      console.error(err);
    }
  };

  const handleVote = async (optionId) => {
    try {
      const updatedPoll = await api.votePoll(post.id, optionId);
      onUpdated && onUpdated({ ...post, poll: updatedPoll });
    } catch (err) {
      console.error(err);
    }
  };

  const handleRsvp = async (status) => {
    try {
      const updatedEvent = await api.rsvpEvent(post.id, status);
      onUpdated && onUpdated({ ...post, event: updatedEvent });
    } catch (err) {
      console.error(err);
    }
  };

  const handleAddComment = async (e) => {
    e.preventDefault();
    if (!commentText.trim() || commentBusy) return;
    setCommentBusy(true);
    try {
      const created = await api.addComment(post.id, commentText.trim());
      setCommentText('');
      setShowComments(true);
      onUpdated &&
        onUpdated({
          ...post,
          comments: [...(post.comments || []), created],
          comment_count: (post.comment_count || 0) + 1,
        });
    } catch (err) {
      console.error(err);
    } finally {
      setCommentBusy(false);
    }
  };

  const handleDeleteComment = async (commentId) => {
    try {
      await api.deleteComment(post.id, commentId);
      onUpdated &&
        onUpdated({
          ...post,
          comments: (post.comments || []).filter((c) => c.id !== commentId),
          comment_count: Math.max(0, (post.comment_count || 1) - 1),
        });
    } catch (err) {
      console.error(err);
    }
  };

  const handleDeletePost = async () => {
    try {
      await api.deletePost(post.id);
      onDeleted && onDeleted(post.id);
    } catch (err) {
      console.error(err);
    }
  };

  const attachments = post.attachments || [];
  const imageAttachments = attachments.filter((a) => a.file_type === 'image');
  const docAttachments = attachments.filter((a) => a.file_type !== 'image');

  return (
    <article
      className={`bg-white dark:bg-slate-900 rounded-2xl border shadow-sm transition ${
        post.post_type === 'announcement' || post.is_pinned
          ? 'border-indigo-200 dark:border-indigo-900/70 ring-1 ring-indigo-500/10'
          : 'border-slate-200/80 dark:border-slate-800'
      }`}
    >
      <div className="p-4 sm:p-5">
        {/* Header */}
        <div className="flex items-start justify-between gap-3 mb-3">
          <div className="flex items-center gap-3 min-w-0">
            <Avatar user={post.author} size="md" />
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="font-semibold text-sm text-slate-900 dark:text-white truncate">
                  {post.author?.full_name || 'Unknown'}
                </span>
                <span className="text-xs text-slate-500 dark:text-slate-400">
                  @{post.author?.username}
                </span>
                {post.author?.department && (
                  <span className="px-2 py-0.5 rounded-full text-[11px] font-medium bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300">
                    {post.author.department}
                  </span>
                )}
                {post.author?.role === 'admin' && (
                  <span className="px-2 py-0.5 rounded-full text-[11px] font-semibold bg-indigo-50 text-indigo-700 dark:bg-indigo-950 dark:text-indigo-300">
                    Admin
                  </span>
                )}
              </div>
              <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                <span>{formatRelativeTime(post.created_at)}</span>
                {post.channel_name && (
                  <>
                    <span>•</span>
                    <button
                      type="button"
                      onClick={() => onChannelClick && onChannelClick(post.channel_id)}
                      className="font-medium text-indigo-600 dark:text-indigo-400 hover:underline"
                    >
                      #{post.channel_name}
                    </button>
                  </>
                )}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            {post.is_pinned && (
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold bg-amber-100 text-amber-800 dark:bg-amber-950/70 dark:text-amber-300">
                <Pin className="w-3 h-3" /> Pinned
              </span>
            )}
            {post.post_type === 'announcement' && (
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold bg-indigo-100 text-indigo-800 dark:bg-indigo-950/70 dark:text-indigo-300">
                <Megaphone className="w-3 h-3" /> Announcement
              </span>
            )}
            {canDelete && (
              <button
                type="button"
                onClick={handleDeletePost}
                title="Delete post"
                className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40 transition"
              >
                <Trash2 className="w-4 h-4" />
              </button>
            )}
          </div>
        </div>

        {/* Body */}
        <MarkdownContent content={post.content} onHashtagClick={onHashtagClick} />

        {/* Event Card */}
        {post.event && (
          <div className="mt-3 p-3.5 rounded-xl bg-sky-50/80 dark:bg-sky-950/30 border border-sky-200 dark:border-sky-900">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div>
                <h4 className="font-semibold text-sm text-slate-900 dark:text-white flex items-center gap-1.5">
                  <Calendar className="w-4 h-4 text-sky-600 dark:text-sky-400" />
                  {post.event.title}
                </h4>
                <div className="mt-1 flex flex-wrap gap-3 text-xs text-slate-600 dark:text-slate-300">
                  {post.event.date && <span>When: {post.event.date}</span>}
                  {post.event.location && (
                    <span className="inline-flex items-center gap-1">
                      <MapPin className="w-3.5 h-3.5" /> {post.event.location}
                    </span>
                  )}
                </div>
              </div>
              <div className="flex items-center gap-1.5">
                {[
                  { id: 'going', label: `Going (${post.event.counts?.going || 0})` },
                  { id: 'maybe', label: `Maybe (${post.event.counts?.maybe || 0})` },
                  { id: 'not_going', label: `Can't go` },
                ].map((opt) => {
                  const selected = post.event.my_rsvp === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => handleRsvp(opt.id)}
                      className={`px-2.5 py-1 rounded-lg text-xs font-semibold transition ${
                        selected
                          ? 'bg-sky-600 text-white shadow-sm'
                          : 'bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-700'
                      }`}
                    >
                      {opt.label}
                    </button>
                  );
                })}
              </div>
            </div>
            {post.event.attendees?.length > 0 && (
              <p className="mt-2 text-xs text-slate-500 dark:text-slate-400">
                Going: {post.event.attendees.map((a) => a.full_name || a.username).join(', ')}
              </p>
            )}
          </div>
        )}

        {/* Poll Card */}
        {post.poll && (
          <div className="mt-3 p-3.5 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700">
            <div className="flex items-center justify-between gap-2 mb-2.5">
              <p className="font-semibold text-sm text-slate-900 dark:text-white">
                {post.poll.question}
              </p>
              <span className="text-xs text-slate-500 dark:text-slate-400">
                {post.poll.total_votes} {post.poll.total_votes === 1 ? 'vote' : 'votes'}
              </span>
            </div>
            <div className="space-y-2">
              {post.poll.options.map((opt) => {
                const total = post.poll.total_votes || 0;
                const pct = total > 0 ? Math.round((opt.votes / total) * 100) : 0;
                const voted = (post.poll.user_voted_option_ids || []).includes(opt.id);
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => handleVote(opt.id)}
                    className={`w-full relative overflow-hidden rounded-xl border text-left px-3 py-2 text-xs transition ${
                      voted
                        ? 'border-indigo-500 ring-1 ring-indigo-500/30'
                        : 'border-slate-200 dark:border-slate-700 hover:border-indigo-300 dark:hover:border-indigo-700'
                    }`}
                  >
                    <div
                      className={`absolute inset-y-0 left-0 transition-all duration-300 ${
                        voted
                          ? 'bg-indigo-100 dark:bg-indigo-950/70'
                          : 'bg-slate-200/70 dark:bg-slate-700/50'
                      }`}
                      style={{ width: `${pct}%` }}
                    />
                    <div className="relative flex items-center justify-between gap-2">
                      <span className="font-medium text-slate-800 dark:text-slate-100 flex items-center gap-1.5">
                        {voted && <Check className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400" />}
                        {opt.text}
                      </span>
                      <span className="font-semibold text-slate-600 dark:text-slate-300">
                        {pct}% ({opt.votes})
                      </span>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* Image Attachments */}
        {imageAttachments.length > 0 && (
          <div
            className={`mt-3 grid gap-2 ${
              imageAttachments.length === 1
                ? 'grid-cols-1'
                : imageAttachments.length === 2
                ? 'grid-cols-2'
                : 'grid-cols-2 sm:grid-cols-3'
            }`}
          >
            {imageAttachments.map((img, idx) => (
              <button
                key={idx}
                type="button"
                onClick={() => setLightboxSrc(img.file_path)}
                className="overflow-hidden rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-100 dark:bg-slate-950 group"
              >
                <img
                  src={img.file_path}
                  alt={img.file_name || 'Attachment'}
                  loading="lazy"
                  decoding="async"
                  className={`w-full object-cover group-hover:scale-[1.01] transition ${
                    imageAttachments.length === 1 ? 'max-h-[420px]' : 'h-44'
                  }`}
                />
              </button>
            ))}
          </div>
        )}

        {/* Document Attachments */}
        {docAttachments.map((doc, idx) => (
          <a
            key={idx}
            href={doc.file_path}
            target="_blank"
            rel="noopener noreferrer"
            download={doc.file_name}
            className="mt-3 flex items-center justify-between gap-3 p-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/60 hover:bg-slate-100 dark:hover:bg-slate-800 transition"
          >
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-9 h-9 rounded-lg bg-amber-100 dark:bg-amber-950 text-amber-700 dark:text-amber-300 flex items-center justify-center shrink-0">
                <FileText className="w-5 h-5" />
              </div>
              <div className="min-w-0">
                <p className="text-sm font-medium text-slate-900 dark:text-white truncate">
                  {doc.file_name}
                </p>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  {doc.file_size ? formatBytes(doc.file_size) : 'Local Document'}
                </p>
              </div>
            </div>
            <span className="inline-flex items-center gap-1 text-xs font-semibold text-indigo-600 dark:text-indigo-400 shrink-0">
              <Download className="w-4 h-4" /> Open
            </span>
          </a>
        ))}

        {/* Action Bar */}
        <div className="mt-4 pt-3 border-t border-slate-100 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-1.5">
            {REACTIONS.map((rx) => {
              const Icon = rx.icon;
              const count = (post.reaction_counts && post.reaction_counts[rx.id]) || 0;
              const active = post.my_reaction === rx.id;
              return (
                <button
                  key={rx.id}
                  type="button"
                  onClick={() => handleReaction(rx.id)}
                  title={rx.label}
                  className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl text-xs font-medium transition ${
                    active
                      ? 'bg-indigo-50 text-indigo-700 dark:bg-indigo-950/70 dark:text-indigo-300 ring-1 ring-indigo-500/30'
                      : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" />
                  {count > 0 && <span>{count}</span>}
                </button>
              );
            })}
          </div>

          <button
            type="button"
            onClick={() => setShowComments((s) => !s)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-medium text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 transition"
          >
            <MessageSquare className="w-4 h-4" />
            {post.comment_count || 0} {(post.comment_count || 0) === 1 ? 'Comment' : 'Comments'}
          </button>
        </div>

        {/* Comments */}
        {showComments && (
          <div className="mt-3 pt-3 border-t border-slate-100 dark:border-slate-800 space-y-3">
            {(post.comments || []).map((c) => (
              <div key={c.id} className="flex items-start gap-2.5 group">
                <Avatar user={c.author} size="xs" showPresence={false} />
                <div className="flex-1 min-w-0 bg-slate-50 dark:bg-slate-800/70 rounded-xl px-3 py-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-slate-900 dark:text-white">
                      {c.author?.full_name || c.author?.username}
                    </span>
                    <div className="flex items-center gap-1.5">
                      <span className="text-[11px] text-slate-400">
                        {formatRelativeTime(c.created_at)}
                      </span>
                      {(currentUser?.role === 'admin' || currentUser?.id === c.user_id) && (
                        <button
                          type="button"
                          onClick={() => handleDeleteComment(c.id)}
                          className="opacity-0 group-hover:opacity-100 text-slate-400 hover:text-rose-500 transition"
                          title="Delete comment"
                        >
                          <Trash2 className="w-3 h-3" />
                        </button>
                      )}
                    </div>
                  </div>
                  <p className="text-xs text-slate-700 dark:text-slate-200 mt-0.5 whitespace-pre-wrap break-words">
                    {c.content}
                  </p>
                </div>
              </div>
            ))}

            <form onSubmit={handleAddComment} className="flex items-center gap-2">
              <Avatar user={currentUser} size="xs" showPresence={false} />
              <input
                type="text"
                value={commentText}
                onChange={(e) => setCommentText(e.target.value)}
                placeholder="Write a comment..."
                className="flex-1 px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs focus:outline-none focus:ring-2 focus:ring-indigo-500"
              />
              <button
                type="submit"
                disabled={!commentText.trim() || commentBusy}
                className="p-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white transition"
              >
                <Send className="w-3.5 h-3.5" />
              </button>
            </form>
          </div>
        )}
      </div>

      {/* Lightbox Modal */}
      {lightboxSrc && (
        <div
          onClick={() => setLightboxSrc(null)}
          className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4"
        >
          <button
            type="button"
            onClick={() => setLightboxSrc(null)}
            className="absolute top-4 right-4 p-2 rounded-full bg-white/10 text-white hover:bg-white/20"
          >
            <X className="w-5 h-5" />
          </button>
          <img
            src={lightboxSrc}
            alt="Full preview"
            onClick={(e) => e.stopPropagation()}
            className="max-w-full max-h-[90vh] rounded-xl shadow-2xl object-contain"
          />
        </div>
      )}
    </article>
  );
}

export default React.memo(PostCard);
