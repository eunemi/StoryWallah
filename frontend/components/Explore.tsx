"use client";
import { useState, useRef, useEffect, useTransition } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import {
  Search,
  SlidersHorizontal,
  ChevronLeft,
  ChevronRight,
  SearchX,
  X,
} from "lucide-react";
import {
  catalogUrl,
  defaults,
  genres,
  languages,
  sorts,
  statuses,
  type StoryFilters,
  type SearchResult,
} from "@/shared/domain/catalog";
import { Cards } from "./Stories";
import { Dialog } from "./Dialogs";

function FilterFields({
  filters,
  facets,
  set,
}: {
  filters: StoryFilters;
  facets: SearchResult["facets"];
  set: (values: Partial<StoryFilters>, delay?: boolean) => void;
}) {
  const choices = facets ?? { genres, languages };
  const invalid = (filters.min ?? 0) > (filters.max ?? Infinity);
  return (
    <div className="filter-fields">
      <fieldset>
        <legend>Genre</legend>
        <div className="chips">
          {choices.genres.map((genre) => (
            <button
              key={genre}
              aria-pressed={filters.genre === genre}
              onClick={() =>
                set({ genre: filters.genre === genre ? undefined : genre })
              }
            >
              {genre}
            </button>
          ))}
        </div>
      </fieldset>
      <label>
        Language
        <select
          value={filters.language ?? ""}
          onChange={(e) =>
            set({
              language: choices.languages.find((l) => l === e.target.value),
            })
          }
        >
          <option value="">All languages</option>
          {choices.languages.map((l) => (
            <option key={l}>{l}</option>
          ))}
        </select>
      </label>
      <fieldset>
        <legend>Starting price (₹)</legend>
        <div className="price-inputs">
          {(["min", "max"] as const).map((k) => (
            <input
              key={k}
              aria-label={k === "min" ? "Minimum price" : "Maximum price"}
              type="number"
              inputMode="decimal"
              min={0}
              max={999999999}
              step=".01"
              placeholder={k === "min" ? "Min" : "Max"}
              value={filters[k] ?? ""}
              onChange={(e) => {
                const amount = e.target.valueAsNumber;
                set(
                  {
                    [k]: Number.isFinite(amount)
                      ? Math.min(
                          999999999,
                          Math.max(0, Math.round(amount * 100) / 100),
                        )
                      : undefined,
                  },
                  true,
                );
              }}
            />
          ))}
        </div>
        {invalid && <p role="alert">Minimum exceeds maximum.</p>}
      </fieldset>
      <fieldset>
        <legend>Story status</legend>
        <div className="chips">
          {statuses.map((status) => (
            <button
              key={status}
              aria-pressed={filters.status === status}
              onClick={() =>
                set({ status: filters.status === status ? undefined : status })
              }
            >
              {status}
            </button>
          ))}
        </div>
      </fieldset>
    </div>
  );
}

export function Explore({ result }: { result: SearchResult }) {
  const router = useRouter();
  const { filters, items, pages, total, collectionTitle } = result;
  const [drawer, setDrawer] = useState(false);
  const [draft, setDraft] = useState(filters);
  const [previous, setPrevious] = useState(filters);
  const [pending, start] = useTransition();
  const [typing, setTyping] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  // Restore shared URLs and browser history without interrupting an edit.
  if (previous !== filters && !typing && !pending) {
    setPrevious(filters);
    setDraft(filters);
  }
  useEffect(() => {
    if (location.hash === "#search") document.getElementById("search")?.focus();
    return () => clearTimeout(timer.current);
  }, []);
  function change(values: Partial<StoryFilters>, delay = false, reset = false) {
    const next = { ...(reset ? defaults : draft), ...values, page: 1 };
    clearTimeout(timer.current);
    setDraft(next);
    setTyping(delay);
    function apply() {
      setTyping(false);
      start(() => router.replace(catalogUrl(next), { scroll: false }));
    }
    if (delay) timer.current = setTimeout(apply, 180);
    else apply();
  }
  const clear = () => change({}, false, true);
  const count = [
    draft.genre,
    draft.status,
    draft.language,
    draft.min,
    draft.max,
  ].filter((v) => v !== undefined).length;
  const fields = (
    <FilterFields facets={result.facets} filters={draft} set={change} />
  );
  return (
    <main className="wrap discovery" id="main">
      <div className="discover-top">
        <h1>Explore Stories</h1>
        <label className="search-field">
          <Search size={21} />
          <input
            type="search"
            id="search"
            aria-label="Search stories"
            placeholder="Search by title, genre or language"
            maxLength={100}
            value={draft.q}
            onChange={(e) => change({ q: e.target.value }, true)}
          />
        </label>
      </div>
      <div className="catalog-body">
        <aside className="filters-panel">
          <div className="section-top">
            <h2>
              <SlidersHorizontal />
              Filters
            </h2>
            <button className="reset" onClick={clear}>
              Clear all
            </button>
          </div>
          {fields}
        </aside>
        <div className="results" aria-busy={pending || typing}>
          <h2 className="sr-only">Story results</h2>
          <div className="result-bar">
            <span role="status">
              {total} {total === 1 ? "story" : "stories"}
            </span>
            <button className="filter-toggle" onClick={() => setDrawer(true)}>
              <SlidersHorizontal size={17} />
              Filters{count ? " (" + count + ")" : ""}
            </button>
            <label>
              <span>Sort by</span>
              <select
                aria-label="Sort by"
                value={draft.sort}
                onChange={(e) =>
                  change({ sort: e.target.value as StoryFilters["sort"] })
                }
              >
                {Object.entries(sorts).map(([key, label]) => (
                  <option key={key} value={key}>
                    {label}
                  </option>
                ))}
              </select>
            </label>
          </div>
          <div className="filter-summary">
            {collectionTitle && (
              <button onClick={() => change({ collection: undefined })}>
                {collectionTitle}
                <X size={15} />
              </button>
            )}
            {(count > 0 ||
              draft.q ||
              collectionTitle ||
              draft.sort !== defaults.sort) && (
              <button className="reset mobile-reset" onClick={clear}>
                Clear all
              </button>
            )}
          </div>
          {items.length ? (
            <div className="story-grid">
              <Cards items={items} />
            </div>
          ) : (
            <div className="empty-results">
              <SearchX size={40} />
              <h2>No stories found</h2>
              <p>Try a different title or adjust your filters.</p>
              <button className="btn outline-btn" onClick={clear}>
                Reset search
              </button>
            </div>
          )}
          {pages > 1 && (
            <nav aria-label="Catalog pages" className="pagination">
              {filters.page > 1 && (
                <Link
                  className="round"
                  aria-label="Previous page"
                  href={catalogUrl({ ...filters, page: filters.page - 1 })}
                >
                  <ChevronLeft />
                </Link>
              )}
              <span>
                Page {filters.page} of {pages}
              </span>
              {filters.page < pages && (
                <Link
                  className="round"
                  aria-label="Next page"
                  href={catalogUrl({ ...filters, page: filters.page + 1 })}
                >
                  <ChevronRight />
                </Link>
              )}
            </nav>
          )}
        </div>
      </div>
      {drawer && (
        <Dialog drawer title="Filters" close={() => setDrawer(false)}>
          {fields}
          <div className="drawer-actions">
            <button className="reset" onClick={clear}>
              Clear all
            </button>
            <button className="btn primary" onClick={() => setDrawer(false)}>
              Show results
            </button>
          </div>
        </Dialog>
      )}
    </main>
  );
}
