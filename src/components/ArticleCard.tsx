import type { Article } from "../../shared/types";
import { relativeTime, hostname } from "../lib/format";
import { QUADRANT_META, SOURCE_META } from "../lib/radar";
import { BookmarkFilledIcon, BookmarkIcon, TrashIcon } from "./Icons";

interface ArticleCardProps {
  article: Article;
  saved: boolean;
  onOpen: (article: Article) => void;
  onToggleSave: (id: string) => void;
  onRemove: (article: Article) => void;
}

export function ArticleCard({
  article,
  saved,
  onOpen,
  onToggleSave,
  onRemove,
}: ArticleCardProps) {
  const source = SOURCE_META[article.source] ?? { label: article.sourceName, className: "src-rss" };
  const host = hostname(article.url);

  return (
    <article className="card">
      <div className="card-top">
        <div className="card-meta">
          <span className={`source-badge ${source.className}`}>{source.label}</span>
          <span className="card-source-name">{article.sourceName}</span>
          <time dateTime={article.publishedAt}>{relativeTime(article.publishedAt)}</time>
        </div>
        <div className="card-actions">
          <button
            type="button"
            className={`card-save ${saved ? "is-saved" : ""}`}
            aria-label={saved ? `Remove “${article.title}” from Saved` : `Save “${article.title}”`}
            aria-pressed={saved}
            title={saved ? "Remove from Saved" : "Save to the Saved tab"}
            onClick={() => onToggleSave(article.id)}
          >
            {saved ? <BookmarkFilledIcon size={15} /> : <BookmarkIcon size={15} />}
            {saved ? "Saved" : "Save"}
          </button>
          <button
            type="button"
            className="card-remove"
            aria-label={`Remove “${article.title}” from the list`}
            title="Remove from the list"
            onClick={() => onRemove(article)}
          >
            <TrashIcon size={14} />
            Remove
          </button>
        </div>
      </div>

      <h2 className="card-title">
        <button type="button" className="card-title-btn" onClick={() => onOpen(article)}>
          {article.title}
        </button>
      </h2>

      {article.summary && <p className="card-summary">{article.summary}</p>}

      {(article.problem || article.approach) && (
        <div className="card-insights">
          {article.problem && (
            <div className="insight insight-problem">
              <span>Problem</span>
              <p>{article.problem}</p>
            </div>
          )}
          {article.approach && (
            <div className="insight insight-approach">
              <span>Approach</span>
              <p>{article.approach}</p>
            </div>
          )}
        </div>
      )}

      <div className="card-footer">
        <div className="tech-chips">
          {article.technologies.slice(0, 4).map((tech) => (
            <span key={tech.name} className="tech-chip">
              <i
                className="tech-dot"
                style={{ background: QUADRANT_META[tech.quadrant]?.color ?? "#94a3b8" }}
                aria-hidden="true"
              />
              {tech.name}
            </span>
          ))}
        </div>
        {host && <span className="card-host">{host}</span>}
      </div>
    </article>
  );
}
