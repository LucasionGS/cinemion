import { useCallback, useEffect, useMemo, useState } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import type { ItemDetail, ItemSummary } from "@shared/media.ts";
import type { MissingEpisode, MissingSeason } from "@shared/upkeep.ts";
import { ALL_TRACKS } from "@shared/playback.ts";
import ItemsApi from "../../Api/ItemsApi.ts";
import { session } from "../../Session.ts";
import { toasts } from "../../lib/Toasts.ts";
import LibrariesApi from "../../Api/LibrariesApi.ts";
import { Link, router } from "../../lib/Router.tsx";
import { applyAmbient } from "../../lib/ambient.ts";
import { chooseTracks, defaultSubtitle, episodeLabel, formatDuration } from "../../lib/playback.ts";
import { formatDate } from "../../lib/format.ts";
import useController from "../../lib/useController.ts";
import cx from "../../lib/cx.ts";
import { i18n, t, type TranslationKey } from "../../i18n/I18n.ts";
import AppShell from "../../components/AppShell/AppShell.tsx";
import ItemHero from "../../components/ItemHero/ItemHero.tsx";
import ItemMeta, { qualityBadges } from "../../components/ItemHero/ItemMeta.tsx";
import ItemActions from "../../components/ItemActions/ItemActions.tsx";
import Row from "../../components/Row/Row.tsx";
import PosterCard from "../../components/PosterCard/PosterCard.tsx";
import WideCard from "../../components/WideCard/WideCard.tsx";
import PersonCard from "../../components/PersonCard/PersonCard.tsx";
import Select from "../../components/Select/Select.tsx";
import Spinner from "../../components/Spinner/Spinner.tsx";
import Button from "../../components/Button/Button.tsx";
import DeleteDialog from "../../components/DeleteDialog/DeleteDialog.tsx";
import GameView from "../Clips/GameView.tsx";
import ClipView from "../Clips/ClipView.tsx";
import "./Item.scss";

export interface ItemProps {
  id: number;
}

/**
 * The page for a movie, show, episode, video, folder, game or clip. Seasons open their show with that season selected.
 */
export default function Item(props: ItemProps) {
  const { id } = props;
  const { item, error, reload } = useItem(id);
  const libraries = LibrariesApi.useLibraries();

  // The page takes the title's colours
  useEffect(() => {
    if (item) applyAmbient(item.palette);
    return () => applyAmbient(null);
  }, [item?.palette?.accent]);

  useEffect(() => {
    if (item?.type === "season" && item.parentId) router.navigate(`/item/${item.parentId}?season=${item.seasonNumber}`, { replace: true });
    // Music has its own pages; links from webhooks and the activity feed point here
    if (item?.type === "album" || item?.type === "artist") router.navigate(`/${item.type}/${item.id}`, { replace: true });
    if (item?.type === "track" && item.parentId) router.navigate(`/album/${item.parentId}`, { replace: true });
    if (item?.type === "audiobook" || item?.type === "book") router.navigate(`/book/${item.id}`, { replace: true });
    // Photos open in the viewer over their folder (or the library, outside every folder)
    if (item?.type === "photo") router.navigate(item.parentId ? `/photos/folder/${item.parentId}?photo=${item.id}` : `/library/${item.libraryId}?photo=${item.id}`, { replace: true });
    if (item?.type === "folder" && libraries?.find((l) => l.id === item.libraryId)?.type === "photos") router.navigate(`/photos/folder/${item.id}`, { replace: true });
  }, [item, libraries]);

  return (
    <AppShell>
      {!item && !error && <div className="cn-item__loading"><Spinner size="2rem" /></div>}
      {error && (
        <section className="cn-item__missing">
          <h1>{t("item.missing.title")}</h1>
          <p>{error}</p>
          <Button variant="primary" onClick={() => router.navigate("/")}>{t("item.missing.goHome")}</Button>
        </section>
      )}
      {item?.type === "movie" && <MovieView item={item} reload={reload} />}
      {item?.type === "show" && <ShowView item={item} reload={reload} />}
      {item?.type === "episode" && <EpisodeView item={item} reload={reload} />}
      {item?.type === "video" && !item.clip && <VideoView item={item} reload={reload} />}
      {item?.type === "video" && item.clip && <ClipView item={item} reload={reload} />}
      {item?.type === "game" && <GameView item={item} reload={reload} />}
      {item?.type === "folder" && libraries?.find((l) => l.id === item.libraryId)?.type !== "photos" && <FolderView item={item} reload={reload} />}
    </AppShell>
  );
}

interface ViewProps {
  item: ItemDetail;
  reload: () => void;
}

//#region Movie

function MovieView(props: ViewProps) {
  const { item, reload } = props;
  return (
    <div className="cn-item">
      <ItemHero title={item.title} artwork={item.artwork} palette={item.palette}>
        <ItemMeta item={item} />
        <ItemActions item={item} onChanged={reload} />
        {item.tagline && <p className="cn-item__tagline">{item.tagline}</p>}
        {item.overview && <p className="cn-item__overview">{item.overview}</p>}
      </ItemHero>
      <Details item={item} />
      <Cast item={item} />
      {item.collection && (
        <Link href={`/collection/${item.collection.id}`} className="cn-item__collection">
          <span>{t("item.collection.partOf")}</span>
          <strong>{item.collection.name}</strong>
          <span>{t("item.collection.movies", { count: item.collection.itemCount })}</span>
        </Link>
      )}
      {item.similar.length > 0 && (
        <Row title={t("item.moreLikeThis")} kind="poster">
          {item.similar.map((s) => <PosterCard key={s.id} item={s} />)}
        </Row>
      )}
    </div>
  );
}

/**
 * Director, writers, studio, and pickers for version, audio and subtitles.
 */
function Details(props: { item: ItemDetail }) {
  const { item } = props;
  const [fileIndex, setFileIndex] = useState(0);
  const [playAllTracks, setPlayAllTracks] = useState(item.playAllTracks);
  const file = item.files[fileIndex] ?? item.files[0];
  const mixable = !!file && file.audio.length > 1;
  const playAll = mixable && (playAllTracks ?? item.playAllTracksDefault);
  const directors = item.credits.filter((c) => c.kind === "director").map((c) => c.name);
  const writers = item.credits.filter((c) => c.kind === "writer").map((c) => c.name);

  const facts = [
    directors.length ? { label: directors.length > 1 ? t("item.details.directors") : t("item.details.director"), value: directors.join(t("common.listSeparator")) } : null,
    writers.length ? { label: writers.length > 1 ? t("item.details.writers") : t("item.details.writer"), value: writers.slice(0, 3).join(t("common.listSeparator")) } : null,
    item.studios.length ? { label: item.type === "show" ? t("item.details.network") : t("item.details.studio"), value: item.studios.join(t("common.listSeparator")) } : null,
  ].filter((f): f is { label: string; value: string } => !!f);

  return (
    <section className="cn-item__details">
      {facts.map((f) => (
        <div key={f.label} className="cn-item__fact">
          <span>{f.label}</span>
          <strong>{f.value}</strong>
        </div>
      ))}
      {item.files.length > 1 && (
        <Select
          label={t("item.details.version")}
          value={String(fileIndex)}
          onChange={(e) => {
            const index = Number(e.target.value);
            setFileIndex(index);
            chooseTracks(item.id, { fileId: item.files[index].id, audioIndex: undefined, subtitleIndex: undefined });
          }}
          options={item.files.map((f, i) => ({ value: String(i), label: versionLabel(f) }))}
        />
      )}
      {file && file.audio.length > 0 && (
        <Select
          key={`audio-${file.id}-${playAll}`}
          label={t("item.details.audio")}
          options={[
            ...file.audio.map((a) => ({ value: String(a.index), label: trackLabel(a.language, a.title, channelLabel(a.channels), a.codec) })),
            ...(mixable ? [{ value: String(ALL_TRACKS), label: t("item.details.allTracks") }] : []),
          ]}
          defaultValue={String(playAll ? ALL_TRACKS : file.audio.find((a) => a.isDefault)?.index ?? file.audio[0].index)}
          onChange={(e) => chooseTracks(item.id, { fileId: file.id, audioIndex: Number(e.target.value) })}
        />
      )}
      {mixable && session.can("LIBRARY_MANAGE") && (
        <Select
          label={t("item.details.audioDefault")}
          description={t("item.details.audioDefaultDescription")}
          value={playAllTracks === null ? "library" : playAllTracks ? "all" : "one"}
          options={[
            { value: "library", label: t(item.playAllTracksDefault ? "item.details.audioDefaultLibraryAll" : "item.details.audioDefaultLibraryOne") },
            { value: "one", label: t("item.details.audioDefaultOne") },
            { value: "all", label: t("item.details.audioDefaultAll") },
          ]}
          onChange={async (e) => {
            const next = e.target.value === "library" ? null : e.target.value === "all";
            const before = playAllTracks;
            setPlayAllTracks(next);
            // The new default applies to the next play, so drop a track picked under the old one
            chooseTracks(item.id, { audioIndex: undefined });
            try {
              await ItemsApi.setPlayAllTracks(item.id, next);
            } catch (error) {
              setPlayAllTracks(before);
              toasts.error(t("common.couldntSave"), (error as Error).message);
            }
          }}
        />
      )}
      {file && file.subtitles.length > 0 && (
        <Select
          key={`subtitles-${file.id}`}
          label={t("item.details.subtitles")}
          options={[{ value: "off", label: t("common.off") }, ...file.subtitles.map((s) => ({ value: String(s.index), label: trackLabel(s.language, s.title, s.isForced ? t("item.details.forced") : s.isImage ? t("item.details.picture") : null, null) }))]}
          defaultValue={String(defaultSubtitle(file)?.index ?? "off")}
          onChange={(e) => chooseTracks(item.id, { fileId: file.id, subtitleIndex: e.target.value === "off" ? null : Number(e.target.value) })}
        />
      )}
    </section>
  );
}

function versionLabel(file: ItemDetail["files"][number]) {
  const height = file.height ?? 0;
  const resolution = height >= 2000 ? "4K" : height >= 1000 ? "1080p" : height >= 700 ? "720p" : height ? "SD" : t("common.unknown");
  const size = file.size > 1e9
    ? t("format.bytes.gb", { value: (file.size / 1e9).toLocaleString(i18n.locale, { minimumFractionDigits: 1, maximumFractionDigits: 1 }) })
    : t("format.bytes.mb", { value: Math.max(1, Math.round(file.size / 1e6)) });
  return [`${resolution}${file.hdr ? " HDR" : ""}`, file.videoCodec?.toUpperCase() ?? "?", size].join(t("common.dotSeparator"));
}

function channelLabel(channels: number) {
  return channels >= 8 ? "7.1" : channels >= 6 ? "5.1" : channels === 1 ? t("item.details.mono") : t("item.details.stereo");
}

function languageName(code: string | null) {
  if (!code) return t("common.unknown");
  try {
    return new Intl.DisplayNames([i18n.locale], { type: "language" }).of(code) ?? code;
  } catch {
    return code;
  }
}

function trackLabel(language: string | null, title: string | null, extra: string | null, codec: string | null) {
  return [languageName(language), title, extra, codec?.toUpperCase()].filter(Boolean).join(t("common.dotSeparator"));
}

/**
 * Jobs shown under a crew member's name in the cast row. Other jobs show as they are.
 */
const ROLE_LABELS: Record<string, TranslationKey> = {
  producer: "item.cast.producer",
  composer: "item.cast.composer",
  author: "item.cast.author",
  narrator: "item.cast.narrator",
};

function Cast(props: { item: ItemDetail }) {
  const { item } = props;
  // Directors and writers are listed in the details; the row is for the people on screen, then the rest
  const people = [...item.credits.filter((c) => c.kind === "cast"), ...item.credits.filter((c) => c.kind !== "cast" && c.kind !== "director" && c.kind !== "writer")];
  if (people.length === 0) return null;
  const roleLabel = (kind: string, character: string | null) => kind === "cast" ? character : ROLE_LABELS[kind] ? t(ROLE_LABELS[kind]) : kind.charAt(0).toUpperCase() + kind.slice(1);
  return (
    <Row title={t("item.cast.title")} kind="person">
      {people.map((c, i) => <PersonCard key={`${c.personId}-${i}`} person={c} role={roleLabel(c.kind, c.character)} />)}
    </Row>
  );
}

//#endregion

//#region Show

function ShowView(props: ViewProps) {
  const { item, reload } = props;
  const { query } = useController(router);
  const seasons = item.children;
  const fromQuery = query.get("season");
  const initial = seasons.find((s) => String(s.seasonNumber) === fromQuery) ?? seasons.find((s) => s.seasonNumber !== 0) ?? seasons[0];
  const [seasonId, setSeasonId] = useState<number | null>(initial?.id ?? null);
  const [next, setNext] = useState<ItemSummary | null>(null);
  const [seasonKey, setSeasonKey] = useState(0);
  const [missing, setMissing] = useState<MissingSeason[]>([]);
  const [showMissing, setShowMissing] = useState(readShowMissing);

  useEffect(() => {
    ItemsApi.next(item.id).then(setNext).catch(() => setNext(null));
  }, [item.id, item.userData?.unwatchedCount]);

  useEffect(() => {
    ItemsApi.missing(item.id).then((m) => setMissing(m.seasons)).catch(() => setMissing([]));
  }, [item.id]);

  // Seasons the guide has that aren't here at all get a tab too, with a negative id
  const haveSeasons = new Set(seasons.map((s) => s.seasonNumber));
  const missingSeasons = showMissing ? missing.filter((m) => !haveSeasons.has(m.number) && m.missing.length > 0) : [];
  const missingCount = missing.reduce((sum, m) => sum + m.missing.length, 0);
  const canDelete = session.can("MEDIA_DELETE");
  const selectedSeason = seasonId !== null && seasonId > 0 ? seasons.find((s) => s.id === seasonId) ?? null : null;
  const [deletingSeason, setDeletingSeason] = useState(false);

  const refresh = useCallback(() => {
    reload();
    setSeasonKey((k) => k + 1);
  }, [reload]);

  return (
    <div className="cn-item">
      <ItemHero title={item.title} artwork={item.artwork} palette={item.palette}>
        <ItemMeta item={item} />
        <ItemActions item={item} playTarget={next} onChanged={refresh} />
        {next && <p className="cn-item__next">{t(next.userData?.position ? "item.next.continueEpisode" : "item.next.upNextEpisode", { episode: episodeLabel(next), title: next.title })}</p>}
        {item.overview && <p className="cn-item__overview">{item.overview}</p>}
      </ItemHero>

      {seasons.length > 0 && (
        <section className="cn-item__seasons">
          <div className="cn-item__tabs" role="tablist" aria-label={t("item.seasons")}>
            {seasons.map((s) => (
              <button
                key={s.id}
                type="button"
                role="tab"
                aria-selected={s.id === seasonId}
                className={cx("cn-item__tab", s.id === seasonId && "cn-item__tab--active")}
                onClick={() => {
                  setSeasonId(s.id);
                  router.navigate(`/item/${item.id}?season=${s.seasonNumber}`, { replace: true });
                }}
              >
                {s.title}
                {!!s.userData?.unwatchedCount && s.userData.unwatchedCount < s.childCount && <span className="cn-item__tab-count">{s.userData.unwatchedCount}</span>}
              </button>
            ))}
            {missingSeasons.map((m) => (
              <button
                key={`missing-${m.number}`}
                type="button"
                role="tab"
                aria-selected={seasonId === -m.number}
                className={cx("cn-item__tab", "cn-item__tab--missing", seasonId === -m.number && "cn-item__tab--active")}
                onClick={() => setSeasonId(-m.number)}
              >
                {t("item.missing.season", { number: m.number })}
              </button>
            ))}
          </div>
          {(missingCount > 0 || (canDelete && selectedSeason)) && (
            <div className="cn-item__season-tools">
              {missingCount > 0 && (
                <button type="button" className="cn-item__missing-toggle" onClick={() => {
                  writeShowMissing(!showMissing);
                  setShowMissing(!showMissing);
                  if (showMissing && seasonId !== null && seasonId < 0) setSeasonId(initial?.id ?? null);
                }}>
                  {showMissing ? t("item.missing.hide", { count: missingCount }) : t("item.missing.show", { count: missingCount })}
                </button>
              )}
              {canDelete && selectedSeason && (
                <button type="button" className="cn-item__missing-toggle cn-item__delete-season" onClick={() => setDeletingSeason(true)}>
                  {t("item.deleteSeason", { season: selectedSeason.title })}
                </button>
              )}
            </div>
          )}
          <DeleteDialog
            item={deletingSeason && selectedSeason ? selectedSeason : null}
            onClose={() => setDeletingSeason(false)}
            onDeleted={() => {
              setDeletingSeason(false);
              setSeasonId(seasons.find((s) => s.id !== selectedSeason?.id)?.id ?? null);
              refresh();
            }}
          />
          {seasonId !== null && seasonId > 0 && (
            <SeasonEpisodes
              key={`${seasonId}-${seasonKey}`}
              seasonId={seasonId}
              missing={showMissing ? missing.find((m) => m.number === seasons.find((s) => s.id === seasonId)?.seasonNumber)?.missing ?? [] : []}
            />
          )}
          {seasonId !== null && seasonId < 0 && (
            <div className="cn-item__episodes">
              {missing.find((m) => m.number === -seasonId)?.missing.map((e) => <MissingCard key={e.episode} episode={e} />)}
            </div>
          )}
        </section>
      )}

      <Details item={item} />
      <Cast item={item} />
      {item.similar.length > 0 && (
        <Row title={t("item.moreLikeThis")} kind="poster">
          {item.similar.map((s) => <PosterCard key={s.id} item={s} />)}
        </Row>
      )}
    </div>
  );
}

function SeasonEpisodes(props: { seasonId: number; missing: MissingEpisode[] }) {
  const { seasonId, missing } = props;
  const { item: season } = useItem(seasonId);
  if (!season) return <div className="cn-item__loading"><Spinner /></div>;
  // Missing episodes sit where they'd be, between the ones that are here
  const entries = [
    ...season.children.map((episode) => ({ number: episode.episodeNumber ?? 0, node: <WideCard key={episode.id} item={episode} variant="episode" /> })),
    ...missing.map((e) => ({ number: e.episode, node: <MissingCard key={`missing-${e.episode}`} episode={e} /> })),
  ].sort((a, b) => a.number - b.number);
  return <div className="cn-item__episodes">{entries.map((e) => e.node)}</div>;
}

const SHOW_MISSING_KEY = "cn-show-missing";

function readShowMissing() {
  try {
    return localStorage.getItem(SHOW_MISSING_KEY) !== "0";
  } catch {
    return true;
  }
}

function writeShowMissing(value: boolean) {
  try {
    localStorage.setItem(SHOW_MISSING_KEY, value ? "1" : "0");
  } catch {
    // Only a preference for this device
  }
}

/**
 * An episode the show has that isn't in the library, greyed out.
 */
function MissingCard(props: { episode: MissingEpisode }) {
  const { episode } = props;
  return (
    <div className="cn-wide cn-wide--missing" aria-label={t("item.missing.label", { number: episode.episode, title: episode.title ?? "" })}>
      <span className="cn-wide__art">
        <span className="cn-wide__number">{t("cards.wide.episodeNumber", { number: String(episode.episode) })}</span>
        <span className="cn-wide__missing">{t("item.missing.notHere")}</span>
      </span>
      <span className="cn-wide__meta">
        <span className="cn-wide__line1">{episode.title ?? t("item.missing.untitled", { number: episode.episode })}</span>
        <span className="cn-wide__line2">{episode.airDate ? t("item.missing.aired", { date: formatDate(episode.airDate) }) : ""}</span>
      </span>
    </div>
  );
}

//#endregion

//#region Episode

function EpisodeView(props: ViewProps) {
  const { item, reload } = props;
  const { item: season } = useItem(item.parentId);
  const episodes = season?.children ?? [];
  const index = episodes.findIndex((e) => e.id === item.id);
  const previous = index > 0 ? episodes[index - 1] : null;
  const following = index >= 0 && index < episodes.length - 1 ? episodes[index + 1] : null;
  const aired = item.releaseDate ? new Date(item.releaseDate).toLocaleDateString(i18n.locale, { day: "numeric", month: "long", year: "numeric" }) : null;

  return (
    <div className="cn-item">
      <ItemHero
        title={item.title}
        artwork={{ ...item.artwork, poster: null, logo: null }}
        palette={item.palette}
        hidePoster
        eyebrow={<><Link href={`/item/${item.showId}`}>{item.showTitle}</Link>{t("common.dotSeparator")}{episodeLabel(item)}</>}
      >
        <div className="cn-meta">
          {aired && <span>{aired}</span>}
          {item.runtime && <span>{formatDuration(item.runtime * 60)}</span>}
          {item.contentRating && <span className="cn-meta__badge cn-meta__badge--outline">{item.contentRating}</span>}
        </div>
        <ItemActions item={item} onChanged={reload} />
        {item.overview && <p className="cn-item__overview">{item.overview}</p>}
        <div className="cn-item__step">
          {previous && <Button variant="ghost" icon={<ChevronLeft />} onClick={() => router.navigate(`/item/${previous.id}`)}>{episodeLabel(previous)}</Button>}
          {following && <Button variant="ghost" onClick={() => router.navigate(`/item/${following.id}`)}>{episodeLabel(following)}<ChevronRight /></Button>}
        </div>
      </ItemHero>
      <Details item={item} />
      <Cast item={item} />
      {episodes.length > 1 && (
        <Row title={season ? t("item.episode.moreFrom", { season: season.title }) : t("item.episode.moreFromThisSeason")} kind="wide">
          {episodes.filter((e) => e.id !== item.id).map((e) => <WideCard key={e.id} item={e} variant="episode" />)}
        </Row>
      )}
    </div>
  );
}

//#endregion

//#region Videos and folders

/**
 * "Home videos › Holiday 2024 › Day 2": the library and the folders above a video or folder.
 */
function FolderPath(props: { item: ItemDetail }) {
  const { item } = props;
  const library = LibrariesApi.useLibraries()?.find((l) => l.id === item.libraryId);
  return (
    <nav aria-label={t("item.folders")} className="cn-item__path">
      {library && <Link href={`/library/${library.id}`}>{library.name}</Link>}
      {item.folders.map((f) => <Link key={f.id} href={`/item/${f.id}`}>{f.title}</Link>)}
    </nav>
  );
}

function VideoView(props: ViewProps) {
  const { item, reload } = props;
  const parent = item.folders.at(-1);
  const library = LibrariesApi.useLibraries()?.find((l) => l.id === item.libraryId);

  return (
    <div className="cn-item">
      <ItemHero title={item.title} artwork={{ ...item.artwork, poster: null, logo: null }} palette={item.palette} hidePoster eyebrow={<FolderPath item={item} />}>
        <div className="cn-meta">
          {item.releaseDate && <span>{formatDate(item.releaseDate)}</span>}
          {item.runtime && <span>{formatDuration(item.runtime * 60)}</span>}
          {item.genres.length > 0 && <span>{item.genres.join(t("common.listSeparator"))}</span>}
          {item.contentRating && <span className="cn-meta__badge cn-meta__badge--outline">{item.contentRating}</span>}
          {qualityBadges(item.files).map((b) => <span key={b} className="cn-meta__badge">{b}</span>)}
        </div>
        <ItemActions item={item} onChanged={reload} />
        {item.overview && <p className="cn-item__overview">{item.overview}</p>}
      </ItemHero>
      <Details item={item} />
      {item.similar.length > 0 && (
        <Row title={parent || library ? t("item.video.moreIn", { name: parent?.title ?? library?.name ?? "" }) : t("item.video.moreInThisFolder")} href={parent ? `/item/${parent.id}` : library ? `/library/${library.id}` : undefined} kind="wide">
          {item.similar.map((v) => <WideCard key={v.id} item={v} variant="video" />)}
        </Row>
      )}
    </div>
  );
}

type FolderSort = "title" | "date" | "added";

/**
 * Subfolders first, then videos, each in the chosen order.
 */
function sortFolder(items: ItemSummary[], sort: FolderSort) {
  const compare = (a: ItemSummary, b: ItemSummary) => {
    if (sort === "date") return (b.releaseDate ?? "").localeCompare(a.releaseDate ?? "") || a.title.localeCompare(b.title);
    if (sort === "added") return b.addedAt.localeCompare(a.addedAt);
    return a.title.localeCompare(b.title, i18n.locale, { numeric: true });
  };
  return [...items].sort((a, b) => (a.type === "folder" ? 0 : 1) - (b.type === "folder" ? 0 : 1) || compare(a, b));
}

function FolderView(props: ViewProps) {
  const { item, reload } = props;
  const [next, setNext] = useState<ItemSummary | null>(null);
  const [sort, setSort] = useState<FolderSort>("title");
  const children = useMemo(() => sortFolder(item.children, sort), [item.children, sort]);
  const folders = item.children.filter((c) => c.type === "folder").length;

  useEffect(() => {
    ItemsApi.next(item.id).then(setNext).catch(() => setNext(null));
  }, [item.id, item.userData?.unwatchedCount]);

  const counts = [
    folders ? t("item.folder.folders", { count: folders }) : null,
    t("item.folder.videos", { count: item.childCount }),
  ].filter(Boolean).join(t("common.dotSeparator"));

  return (
    <div className="cn-item">
      <ItemHero title={item.title} artwork={{ ...item.artwork, poster: null, logo: null }} palette={item.palette} hidePoster eyebrow={<FolderPath item={item} />}>
        <div className="cn-meta">
          <span>{counts}</span>
          {item.releaseDate && <span>{t("item.folder.newestFrom", { date: formatDate(item.releaseDate) })}</span>}
        </div>
        <ItemActions item={item} playTarget={next} onChanged={reload} />
        {next && <p className="cn-item__next">{t(next.userData?.position ? "item.next.continue" : "item.next.upNext", { title: next.title })}</p>}
        {item.overview && <p className="cn-item__overview">{item.overview}</p>}
      </ItemHero>

      <section className="cn-item__folder" aria-label={t("item.folder.inThisFolder")}>
        <div className="cn-item__folder-head">
          <h2>{t("item.folder.inThisFolder")}</h2>
          <Select
            label={t("item.folder.sortBy")}
            value={sort}
            onChange={(e) => setSort(e.target.value as FolderSort)}
            options={[{ value: "title", label: t("item.folder.sortTitle") }, { value: "date", label: t("item.folder.sortDate") }, { value: "added", label: t("item.folder.sortAdded") }]}
          />
        </div>
        {children.length === 0 && <p className="cn-item__next">{t("item.folder.empty")}</p>}
        <div className="cn-item__videos">
          {children.map((c) => <WideCard key={c.id} item={c} variant="video" />)}
        </div>
      </section>
    </div>
  );
}

//#endregion

/**
 * Load an item; `reload()` fetches it again after a change.
 */
function useItem(id: number | null) {
  const [item, setItem] = useState<ItemDetail | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [version, setVersion] = useState(0);

  useEffect(() => {
    if (id === null) return;
    let cancelled = false;
    ItemsApi.get(id)
      .then((result) => {
        if (!cancelled) setItem(result);
      })
      .catch((e: Error) => {
        if (!cancelled) setError(e.message);
      });
    return () => {
      cancelled = true;
    };
  }, [id, version]);

  const reload = useCallback(() => setVersion((v) => v + 1), []);
  return useMemo(() => ({ item, error, reload }), [item, error, reload]);
}
