import { useDeferredValue, useEffect, useMemo, useRef, useState } from "react";
import type { Article, RadarItem } from "../shared/types";
import { buildRadar } from "../shared/build-radar";
import { ArticleCard } from "./components/ArticleCard";
import { ArticleSheet } from "./components/ArticleSheet";
import { EmptyState } from "./components/EmptyState";
import { Feed } from "./components/Feed";
import {
  ArchitectureIcon,
  BankIcon,
  BookmarkIcon,
  CloseIcon,
  FeedIcon,
  MoonIcon,
  RadarIcon,
  SearchIcon,
  SunIcon,
} from "./components/Icons";
import { RadarView } from "./components/RadarView";
import { FintechView } from "./components/FintechView";
import { SystemDesignView } from "./components/SystemDesignView";
import { TechSheet } from "./components/TechSheet";
import { relativeTime } from "./lib/format";
import { loadAppData, type AppData } from "./lib/data";
import { readDeleted, saveDeleted } from "./lib/deletions";
import { fintechMembership } from "../shared/fintech";
import { systemDesignMembership } from "../shared/system-design";

type Tab = "radar" | "system" | "fintech" | "feed" | "saved";
type Theme = "light" | "dark";

const TABS: { id: Tab; label: string; Icon: typeof RadarIcon }[] = [
  { id: "radar", label: "Radar", Icon: RadarIcon },
  { id: "system", label: "System Design", Icon: ArchitectureIcon },
  { id: "fintech", label: "Fintech", Icon: BankIcon },
  { id: "feed", label: "Feed", Icon: FeedIcon },
  { id: "saved", label: "Saved", Icon: BookmarkIcon },
];

const SAVED_KEY = "tech-radar:saved";
const THEME_KEY = "tech-radar:theme";

function readTheme(): Theme {
  try {
    return localStorage.getItem(THEME_KEY) === "dark" ? "dark" : "light";
  } catch {
    return "light";
  }
}

function readSaved(): Set<string> {
  try {
    const raw = localStorage.getItem(SAVED_KEY);
    if (!raw) return new Set();
    const parsed: unknown = JSON.parse(raw);
    return Array.isArray(parsed) ? new Set(parsed.filter((id): id is string => typeof id === "string")) : new Set();
  } catch {
    return new Set();
  }
}

export default function App() {
  const [data, setData] = useState<AppData | null>(null);
  const [loading, setLoading] = useState(true);
  const [tab, setTab] = useState<Tab>("radar");
  const [query, setQuery] = useState("");
  const deferredQuery = useDeferredValue(query);
  const [savedIds, setSavedIds] = useState<Set<string>>(readSaved);
  const [deletedIds, setDeletedIds] = useState<Set<string>>(readDeleted);
  const [theme, setTheme] = useState<Theme>(readTheme);
  const [selectedArticleId, setSelectedArticleId] = useState<string | null>(null);
  const [selectedTechId, setSelectedTechId] = useState<string | null>(null);
  const [notice, setNotice] = useState<
    { kind: "removed" | "saved"; id: string; title: string } | null
  >(null);
  const tabsRef = useRef<HTMLElement>(null);

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute("content", theme === "dark" ? "#0b1220" : "#f6f7f9");
    try {
      localStorage.setItem(THEME_KEY, theme);
    } catch {
      // Storage can be unavailable in private mode; the theme stays in memory.
    }
  }, [theme]);

  useEffect(() => {
    let active = true;
    loadAppData().then((result) => {
      if (!active) return;
      setData(result);
      setLoading(false);
    });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    try {
      localStorage.setItem(SAVED_KEY, JSON.stringify([...savedIds]));
    } catch {
      // Storage can be unavailable in private mode; bookmarks stay in memory.
    }
  }, [savedIds]);

  useEffect(() => {
    saveDeleted(deletedIds);
  }, [deletedIds]);

  useEffect(() => {
    if (!notice) return;
    const timer = window.setTimeout(() => setNotice(null), 7000);
    return () => window.clearTimeout(timer);
  }, [notice]);

  // The tab bar scrolls sideways on narrow screens; keep the active tab visible.
  useEffect(() => {
    tabsRef.current
      ?.querySelector<HTMLElement>(".is-active")
      ?.scrollIntoView({ block: "nearest", inline: "center", behavior: "smooth" });
  }, [tab]);

  const allArticles = data?.articles;
  const articles = useMemo(
    () => (allArticles ?? []).filter((article) => !deletedIds.has(article.id)),
    [allArticles, deletedIds],
  );
  const radarItems = useMemo(() => buildRadar(articles).items, [articles]);
  const selectedArticle = useMemo(
    () => articles.find((article) => article.id === selectedArticleId) ?? null,
    [articles, selectedArticleId],
  );
  const selectedTech = useMemo(
    () => radarItems.find((item) => item.id === selectedTechId) ?? null,
    [radarItems, selectedTechId],
  );
  const savedArticles = useMemo(
    () => articles.filter((article) => savedIds.has(article.id)),
    [articles, savedIds],
  );
  const removedArticles = useMemo(
    () => (allArticles ?? []).filter((article) => deletedIds.has(article.id)),
    [allArticles, deletedIds],
  );
  // Feed is the general list: fintech and system-design posts live in their
  // own tabs only. Same membership rules as those tabs, so nothing is lost.
  const feedArticles = useMemo(
    () =>
      articles.filter(
        (article) =>
          !fintechMembership(article).isFintech &&
          !systemDesignMembership(article).isSystemDesign,
      ),
    [articles],
  );

  const toggleSave = (id: string) => {
    const wasSaved = savedIds.has(id);
    setSavedIds((current) => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
    if (!wasSaved) {
      const article = (allArticles ?? []).find((candidate) => candidate.id === id);
      setNotice({ kind: "saved", id, title: article?.title ?? "Story" });
    }
  };

  const removeArticle = (article: Article) => {
    setDeletedIds((current) => {
      const next = new Set(current);
      next.add(article.id);
      return next;
    });
    setSavedIds((current) => {
      if (!current.has(article.id)) return current;
      const next = new Set(current);
      next.delete(article.id);
      return next;
    });
    setSelectedArticleId((current) => (current === article.id ? null : current));
    setNotice({ kind: "removed", id: article.id, title: article.title });
  };

  const restoreArticle = (id: string) => {
    setDeletedIds((current) => {
      if (!current.has(id)) return current;
      const next = new Set(current);
      next.delete(id);
      return next;
    });
    setNotice((current) => (current?.id === id ? null : current));
  };

  const undoRemove = () => {
    if (notice?.kind === "removed") restoreArticle(notice.id);
  };

  const openArticle = (article: Article) => {
    setSelectedTechId(null);
    setSelectedArticleId(article.id);
  };

  const openTech = (item: RadarItem) => {
    setSelectedArticleId(null);
    setSelectedTechId(item.id);
  };

  const openTechByName = (name: string) => {
    const item = radarItems.find((candidate) => candidate.name.toLowerCase() === name.toLowerCase());
    if (item) {
      setTab("radar");
      openTech(item);
    } else {
      setTab("radar");
      setQuery(name);
      setSelectedArticleId(null);
    }
  };

  const openArticleFromTech = (article: Article) => {
    setSelectedTechId(null);
    setSelectedArticleId(article.id);
  };

  const lastRun = data?.meta?.lastRun;

  if (loading) {
    return (
      <div className="app loading-screen">
        <div className="loading-radar" aria-hidden="true" />
        <p>Loading the radar…</p>
      </div>
    );
  }

  return (
    <div className="app">
      <header className="topbar">
        <div className="topbar-inner">
          <div className="topbar-row">
            <div className="brand">
              <span className="brand-mark" aria-hidden="true">
                <RadarIcon size={22} />
              </span>
              <h1>Tech Radar</h1>
            </div>
            <div className="header-meta">
              {lastRun && (
                <span className="updated">
                  <span className="live-dot" aria-hidden="true" />
                  Updated {relativeTime(lastRun)}
                </span>
              )}
              <span className="header-stats">
                {articles.length} stories · {radarItems.length} technologies
              </span>
              <button
                type="button"
                className="theme-toggle"
                onClick={() => setTheme((current) => (current === "light" ? "dark" : "light"))}
                aria-label={`Switch to ${theme === "light" ? "dark" : "light"} theme`}
                title={`Switch to ${theme === "light" ? "dark" : "light"} theme`}
              >
                {theme === "light" ? <MoonIcon size={17} /> : <SunIcon size={17} />}
              </button>
            </div>
          </div>

          <div className="search">
            <SearchIcon />
            <input
              type="search"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder={
                tab === "feed"
                  ? "Search stories, teams, problems…"
                  : tab === "system"
                    ? "Search architecture, systems, patterns…"
                    : tab === "fintech"
                      ? "Search payments, fraud, AML, banking…"
                      : "Search technologies and topics…"
              }
              aria-label="Search"
            />
            {query && (
              <button type="button" onClick={() => setQuery("")} aria-label="Clear search">
                <CloseIcon size={16} />
              </button>
            )}
          </div>

          <nav className="tabs" aria-label="Sections" ref={tabsRef}>
            {TABS.map(({ id, label, Icon }) => (
              <button
                key={id}
                type="button"
                className={tab === id ? "is-active" : ""}
                onClick={() => setTab(id)}
                aria-current={tab === id ? "page" : undefined}
              >
                <Icon size={17} />
                <span>{label}</span>
                {id === "saved" && savedIds.size > 0 && (
                  <span className="nav-badge">{savedIds.size}</span>
                )}
              </button>
            ))}
          </nav>
        </div>
      </header>

      <main className="content">
        {articles.length === 0 ? (
          <EmptyState
            title="The radar is empty"
            code="npm run crawl"
          >
            Run the daily crawler to discover engineering stories, or trigger the “Daily crawl”
            workflow in GitHub Actions.
          </EmptyState>
        ) : tab === "radar" ? (
          <RadarView
            items={radarItems}
            query={deferredQuery}
            selectedId={selectedTechId ?? undefined}
            onOpenTech={openTech}
          />
        ) : tab === "system" ? (
          <SystemDesignView
            articles={articles}
            query={deferredQuery}
            savedIds={savedIds}
            onOpen={openArticle}
            onToggleSave={toggleSave}
            onRemove={removeArticle}
          />
        ) : tab === "fintech" ? (
          <FintechView
            articles={articles}
            query={deferredQuery}
            savedIds={savedIds}
            onOpen={openArticle}
            onToggleSave={toggleSave}
            onRemove={removeArticle}
          />
        ) : tab === "feed" ? (
          <Feed
            articles={feedArticles}
            query={deferredQuery}
            savedIds={savedIds}
            onOpen={openArticle}
            onToggleSave={toggleSave}
            onRemove={removeArticle}
          />
        ) : (
          <section className="feed" aria-label="Saved stories">
            <p className="result-count">
              {savedArticles.length} saved {savedArticles.length === 1 ? "story" : "stories"}
            </p>
            {savedArticles.length === 0 ? (
              <EmptyState title="No saved stories yet">
                Tap <strong>Save</strong> on any story to keep it here. Saved posts stay on this
                device and survive reloads.
              </EmptyState>
            ) : (
              <div className="card-list">
                {savedArticles.map((article) => (
                  <ArticleCard
                    key={article.id}
                    article={article}
                    saved
                    onOpen={openArticle}
                    onToggleSave={toggleSave}
                    onRemove={removeArticle}
                  />
                ))}
              </div>
            )}

            {removedArticles.length > 0 && (
              <details className="removed-panel">
                <summary>
                  Removed posts <span className="removed-count">{removedArticles.length}</span>
                </summary>
                <p className="removed-hint">
                  Removed posts are hidden on this device. Restore any post to bring it back into
                  the Feed, System Design and Fintech lists.
                </p>
                <ul className="removed-list">
                  {removedArticles.map((article) => (
                    <li key={article.id}>
                      <span className="removed-title" title={article.title}>
                        {article.title}
                      </span>
                      <button
                        type="button"
                        className="restore-btn"
                        onClick={() => restoreArticle(article.id)}
                        aria-label={`Restore “${article.title}”`}
                      >
                        Restore
                      </button>
                    </li>
                  ))}
                </ul>
              </details>
            )}
          </section>
        )}
      </main>

      <footer className="site-footer">
        <p>How teams use technology to solve real problems. Saved and removed posts stay on this device.</p>
      </footer>


      {selectedArticle && (
        <ArticleSheet
          article={selectedArticle}
          saved={savedIds.has(selectedArticle.id)}
          onClose={() => setSelectedArticleId(null)}
          onToggleSave={toggleSave}
          onRemove={removeArticle}
          onTechClick={openTechByName}
        />
      )}

      {selectedTech && (
        <TechSheet
          item={selectedTech}
          articles={articles}
          onClose={() => setSelectedTechId(null)}
          onOpenArticle={openArticleFromTech}
        />
      )}

      {notice && (
        <div className="toast" role="status" aria-live="polite">
          <span className="toast-text">
            {notice.kind === "removed" ? "Removed " : "Saved "}“{notice.title}”
          </span>
          {notice.kind === "removed" ? (
            <button type="button" className="toast-action" onClick={undoRemove}>
              Undo
            </button>
          ) : (
            <button
              type="button"
              className="toast-action"
              onClick={() => {
                setTab("saved");
                setNotice(null);
              }}
            >
              View Saved
            </button>
          )}
          <button
            type="button"
            className="toast-close"
            aria-label="Dismiss"
            onClick={() => setNotice(null)}
          >
            <CloseIcon size={14} />
          </button>
        </div>
      )}
    </div>
  );
}
