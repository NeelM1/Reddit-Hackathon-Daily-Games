import type { CSSProperties, ReactNode } from 'react';
import { ArrowDown, ArrowDownToLine, ArrowUp, ExternalLink, FileText, MessageSquare } from 'lucide-react';
import { formatVotes, type Probe, type PuzzleView, type Token } from '../shared/game';

export type Highlight = { probe: Probe; index: number };

function Line({ tokens, active }: { tokens: Token[]; active: Highlight | null }) {
  const matchIds = new Set(active?.probe.tokenIds);
  const line: ReactNode[] = [];
  let group: ReactNode[] = [];

  function flush() {
    if (!group.length) return;
    line.push(<span className="token-group" key={line.length}>{group}</span>);
    group = [];
  }

  for (const token of tokens) {
    if (token.revealed && !token.isWord) {
      for (const [index, part] of token.text.split(/(\s+)/u).entries()) {
        if (!part) continue;
        if (/^\s/u.test(part)) {
          flush();
          line.push(part);
        } else {
          group.push(<span key={`${token.id}-${index}`}>{part}</span>);
        }
      }
      continue;
    }
    if (!token.revealed) {
      group.push(
        <span key={token.id} className="redaction" aria-label={`Hidden ${token.length} characters`}
          style={{ '--characters': token.length } as CSSProperties}>{token.length}</span>,
      );
    } else if (matchIds.has(token.id)) {
      const current = token.id === active?.probe.tokenIds[active.index];
      group.push(<mark key={token.id} id={`word-${token.id}`} className={current ? 'current-hit' : ''}>{token.text}</mark>);
    } else {
      group.push(<span key={token.id}>{token.text}</span>);
    }
  }
  flush();
  return line;
}

export function Thread({ puzzle, active, cycle, clear }: {
  puzzle: PuzzleView;
  active: Highlight | null;
  cycle: (direction: number) => void;
  clear: () => void;
}) {
  const { post, comment, subreddit, progress } = puzzle;
  const voteLabel = puzzle.sample ? 'upvotes' : 'votes';
  return (
    <div className="thread-scroll" id="thread">
      <div className="thread-content">
        <section className={`identity-panel ${progress.status === 'won' ? 'identified' : ''}`}>
          <h1 className="identity-title">Guess the subreddit</h1>
          <p className="identity-clue">
            {subreddit.name ? <span><span className="prefix">r/</span>{subreddit.name}</span> : <><span className="prefix">r/</span><span className="redaction subreddit-mask" aria-label={`Hidden subreddit, ${subreddit.length} characters`}
              style={{ '--characters': subreddit.length } as CSSProperties}>{subreddit.length}</span></>}
          </p>
          {puzzle.members && <p className="member-clue" id="member-clue" tabIndex={-1}>{puzzle.members}</p>}
          {!subreddit.name && <p className="identity-instruction">Probe the thread for clues. You have five guesses.</p>}
        </section>

        <section className="thread-card" aria-labelledby="post-heading">
          <div className="thread-bar">
            <h2 id="post-heading"><FileText size={16} /> {puzzle.sample ? 'Sample Reddit post' : 'Reddit post'}</h2>
            {puzzle.sourceUrl
              ? <a href={puzzle.sourceUrl} target="_blank" rel="noreferrer" className="jump-link">Original thread <ExternalLink size={14} /></a>
              : comment.tokens.length > 0 && <a href="#top-comment" className="jump-link">Top comment <ArrowDownToLine size={14} /></a>}
          </div>
          {active && (
            <div className="match-bar">
              <span><strong>{active.probe.word}</strong><span className="match-count">{active.index + 1} / {active.probe.hits}</span></span>
              <div>
                <button className="icon-button" onClick={() => cycle(-1)} aria-label="Previous occurrence"><ArrowUp size={15} /></button>
                <button id="occurrence-next" className="icon-button" onClick={() => cycle(1)} aria-label="Next occurrence"><ArrowDown size={15} /></button>
                <button className="text-button" onClick={clear}>Clear</button>
              </div>
            </div>
          )}
          <article className="post-content">
            <div className="metadata">
              <span className="author">u/{post.author ?? <span className="redaction meta-mask" aria-label={`Hidden username, ${post.authorLength} characters`}
                style={{ '--characters': post.authorLength } as CSSProperties}>{post.authorLength}</span>}</span>
              <span>{post.year}</span>
              <span><ArrowUp size={13} /> {formatVotes(post.upvotes)} {voteLabel}</span>
              {post.ratio !== undefined && <span>{post.ratio}% upvoted</span>}
              {post.flairLength > 0 && <span className="flair" id="post-flair" tabIndex={-1}>{post.flair ?? <>Flair <span className="redaction meta-mask" aria-label={`Hidden flair, ${post.flairLength} characters`}>{post.flairLength}</span></>}</span>}
            </div>
            <h3 className="post-title token-line"><Line tokens={post.title} active={active} /></h3>
            {post.body.map((line, index) => (
              <p key={index} className="post-copy token-line"><Line tokens={line} active={active} /></p>
            ))}
          </article>
          {comment.tokens.length > 0 && <section className="comment-content" id="top-comment" tabIndex={-1}>
            <div className="comment-heading">
              <h3><MessageSquare size={16} /> Top comment</h3>
              <span><ArrowUp size={13} /> {formatVotes(comment.upvotes)} {voteLabel}</span>
            </div>
            <p className="post-copy token-line"><Line tokens={comment.tokens} active={active} /></p>
            {comment.reply.length > 0 && <div className="reply">
              <h4>Top reply</h4>
              <p className="post-copy token-line"><Line tokens={comment.reply} active={active} /></p>
            </div>}
          </section>}
        </section>
      </div>
    </div>
  );
}
