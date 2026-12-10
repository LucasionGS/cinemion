import type { MediaFileInfo } from "@shared/media.ts";
import { ALL_TRACKS, type DeviceCapabilities, type PlaybackSettings } from "@shared/playback.ts";
import NameParser from "./library/NameParser.ts";
import PlaybackDecider from "./media/PlaybackDecider.ts";
import Network from "./lib/Network.ts";
import UserAgent from "./lib/UserAgent.ts";
import SystemStats from "./lib/SystemStats.ts";
import ArrWebhook from "./integrations/ArrWebhook.ts";
import CompatApi from "./integrations/CompatApi.ts";
import Webhooks from "./integrations/Webhooks.ts";
import VideoDetails from "./library/VideoDetails.ts";
import Library from "./models/Library.ts";
import Fingerprint from "./media/Fingerprint.ts";
import MusicTags from "./music/MusicTags.ts";
import BookLibrary from "./books/BookLibrary.ts";
import Epub from "./books/Epub.ts";
import Omdb from "./metadata/Omdb.ts";
import TvdbProvider from "./metadata/providers/TvdbProvider.ts";
import MetadataManager from "./metadata/MetadataManager.ts";
import SubtitleProvider from "./subtitles/SubtitleProvider.ts";
import SubtitleAutomation from "./subtitles/SubtitleAutomation.ts";
import { zipSync } from "fflate";
import ZipReader from "./lib/ZipReader.ts";
import Uploads from "./library/Uploads.ts";
import type { SubtitleSearchResult } from "@shared/playback.ts";
import type MediaFile from "./models/MediaFile.ts";
import { parseLrc } from "@shared/music.ts";
import Exif from "./photos/Exif.ts";
import PhotoLibrary from "./photos/PhotoLibrary.ts";
import { withExif } from "../../scripts/sample-photos.ts";
import ClipNames from "./clips/ClipNames.ts";
import ClipTokenizer from "./clips/ClipTokenizer.ts";
import ClipTools from "./clips/ClipTools.ts";
import UpdateCheck from "./lib/UpdateCheck.ts";
import Tar from "./lib/Tar.ts";
import Encryption from "./lib/Encryption.ts";
import Certificates from "./https/Certificates.ts";
import Der from "./https/Der.ts";
import WebPush from "./notifications/WebPush.ts";
import Translations from "./lib/Translations.ts";
import Notifications from "./notifications/Notifications.ts";
import Statistics from "./stats/Statistics.ts";
import FileHealth from "./library/FileHealth.ts";
import MissingEpisodes from "./library/MissingEpisodes.ts";
import { decodeBase64Url, encodeBase64Url } from "@std/encoding/base64url";

/**
 * Scratch runner for the parts that are easy to get subtly wrong. Run with `deno run -A server/src/test.ts`.
 */

let failed = 0;

function check(label: string, actual: unknown, expected: unknown) {
  const ok = JSON.stringify(actual) === JSON.stringify(expected);
  if (!ok) failed++;
  console.log(`${ok ? "\x1b[32m  ok\x1b[0m" : "\x1b[31mFAIL\x1b[0m"} ${label}${ok ? "" : `\n       got      ${JSON.stringify(actual)}\n       expected ${JSON.stringify(expected)}`}`);
}

//#region Movies
const movies = "/media/movies";
const movie = (path: string) => {
  const m = NameParser.parseMovie(`${movies}/${path}`, movies);
  return [m.title, m.year];
};
console.log("Movies");
check("folder with year", movie("The Matrix (1999)/The Matrix (1999).mkv"), ["The Matrix", 1999]);
check("release name in root", movie("Blade.Runner.2049.2017.1080p.BluRay.x264-GROUP.mkv"), ["Blade Runner 2049", 2017]);
check("year-like title", movie("2001 A Space Odyssey (1968)/movie.mkv"), ["2001 A Space Odyssey", 1968]);
check("release name, plain folder", movie("Downloads/Arrival.2016.2160p.UHD.BluRay.REMUX.HDR.HEVC.mkv"), ["Arrival", 2016]);
check("version suffix", movie("Northbound (2024)/Northbound (2024) - 1080p.mkv"), ["Northbound", 2024]);
check("no year", movie("Some Home Movie.mp4"), ["Some Home Movie", null]);
check("group tag first", movie("[YTS] Paper Moons (2024) [1080p].mp4"), ["Paper Moons", 2024]);
check("underscores", movie("the_long_meridian_2023_720p.mkv"), ["the long meridian", 2023]);
check("ids from folder", NameParser.parseMovie(`${movies}/Glass Harbor (2025) {tmdb-1234}/glass.harbor.mkv`, movies).ids, { tmdb: "1234" });
check("imdb id", NameParser.extractIds("Movie [imdbid-tt0133093]").ids, { imdb: "tt0133093" });
check("edition", NameParser.parseMovie(`${movies}/Alien (1979) {edition-Director's Cut}/Alien.mkv`, movies).edition, "Director's Cut");
//#endregion

//#region Shows
const shows = "/media/shows";
const ep = (path: string) => {
  const e = NameParser.parseEpisode(`${shows}/${path}`, shows);
  return e && [e.show.title, e.show.year, e.season, e.episode, e.episodeEnd];
};
console.log("Shows");
check("standard", ep("Saltwater Kings (2023)/Season 01/Saltwater Kings - S01E03 - Low Water.mkv"), ["Saltwater Kings", 2023, 1, 3, null]);
check("release name", ep("Ironwood/Season 2/Ironwood.S02E05.1080p.WEB-DL.mkv"), ["Ironwood", null, 2, 5, null]);
check("multi-episode dash", ep("Low Tide/Season 01/Low Tide S01E01-E02.mkv"), ["Low Tide", null, 1, 1, 2]);
check("multi-episode joined", ep("Low Tide/Season 01/Low.Tide.S01E03E04.mkv"), ["Low Tide", null, 1, 3, 4]);
check("1x02", ep("Quarry/Quarry 1x02 The Pit.avi"), ["Quarry", null, 1, 2, null]);
check("specials", ep("Ironwood/Specials/Ironwood S00E01 Making Of.mkv"), ["Ironwood", null, 0, 1, null]);
check("leading number in season folder", ep("Halcyon/Season 03/07 - The Last Summer.mkv"), ["Halcyon", null, 3, 7, null]);
check("Episode word", ep("Halcyon/Season 1/Episode 4.mkv"), ["Halcyon", null, 1, 4, null]);
check("file in root", ep("The.Office.US.S05E10.720p.mkv"), ["The Office US", null, 5, 10, null]);
check("no episode number", ep("Ironwood/Season 01/Ironwood.mkv"), null);
check("episode title", NameParser.parseEpisode(`${shows}/Saltwater Kings/Season 01/Saltwater Kings - S01E02 - Brackish.mkv`, shows)?.title, "Brackish");
check("no episode title from tags", NameParser.parseEpisode(`${shows}/Ironwood/Season 2/Ironwood.S02E05.1080p.WEB-DL.mkv`, shows)?.title, null);
check("episode title with dots", NameParser.parseEpisode(`${shows}/Show/Show.S01E02.The.Long.Night.720p.mkv`, shows)?.title, "The Long Night");
check("show folder", NameParser.parseEpisode(`${shows}/Low Tide/Season 01/x.S01E01.mkv`, shows)?.showFolder, `${shows}/Low Tide`);
//#endregion

//#region Skipping
console.log("Skipping");
check("extras folder", NameParser.shouldSkip("The Matrix (1999)/Extras/Making of.mkv"), true);
check("trailer suffix", NameParser.shouldSkip("The Matrix (1999)/The Matrix-trailer.mkv"), true);
check("sample", NameParser.shouldSkip("Arrival/sample.mkv"), true);
check("hidden", NameParser.shouldSkip(".stfolder/x.mkv"), true);
check("normal", NameParser.shouldSkip("The Matrix (1999)/The Matrix (1999).mkv"), false);
check("movie named Other", NameParser.shouldSkip("Other People (2016)/Other People.mkv"), false);
//#endregion

//#region Playback decisions
console.log("Playback");
const chrome: DeviceCapabilities = { videoCodecs: ["h264", "vp9", "av1"], audioCodecs: ["aac", "mp3", "opus", "flac"], containers: ["mp4", "webm"], hdr: false, maxAudioChannels: 2 };
const settings: PlaybackSettings = { hardwareAcceleration: "none", device: "/dev/dri/renderD128", hardwareDecodeCodecs: [], maxConversions: 4, preset: "balanced", toneMapping: true, remoteMaxBitrate: 8_000_000, allowRemoteConversion: true };
const file = (patch: Partial<MediaFileInfo>): MediaFileInfo => ({
  id: 1, path: "/x", size: 1, container: "mp4", duration: 600, videoCodec: "h264", width: 1920, height: 1080, hdr: null, bitrate: 6_000_000,
  audio: [{ index: 1, codec: "aac", channels: 2, language: "eng", title: null, isDefault: true }],
  subtitles: [],
  ...patch,
});
const decide = (f: MediaFileInfo, patch?: Partial<PlaybackDecider.Request>) => {
  const d = PlaybackDecider.decide(f, { capabilities: chrome, quality: "original", audioIndex: null, subtitleIndex: null, isRemote: false, ...patch }, settings);
  return [d.mode, d.video.action, d.audio?.action ?? null];
};
check("mp4 h264 aac plays directly", decide(file({})), ["direct", "copy", "copy"]);
check("mkv is repackaged", decide(file({ container: "mkv" })), ["remux", "copy", "copy"]);
check("second audio track needs repackaging", decide(file({ audio: [...file({}).audio, { index: 2, codec: "aac", channels: 2, language: "eng", title: "Commentary", isDefault: false }] }), { audioIndex: 2 }), ["remux", "copy", "copy"]);
check("hevc is converted", decide(file({ container: "mkv", videoCodec: "hevc" })), ["transcode", "convert", "copy"]);
check("ac3 audio is converted alone", decide(file({ container: "mkv", audio: [{ index: 1, codec: "ac3", channels: 6, language: null, title: null, isDefault: true }] })), ["transcode", "copy", "convert"]);
check("dts is converted even if listed", decide(file({ audio: [{ index: 1, codec: "dts", channels: 6, language: null, title: null, isDefault: true }] }), { capabilities: { ...chrome, audioCodecs: [...chrome.audioCodecs, "dts"] } }), ["transcode", "copy", "convert"]);
check("hdr on an sdr screen is tone-mapped", PlaybackDecider.decide(file({ hdr: "hdr10" }), { capabilities: chrome, quality: "original", audioIndex: null, subtitleIndex: null, isRemote: false }, settings).video.toneMap, true);
check("hdr on an hdr screen plays", decide(file({ hdr: "hdr10" }), { capabilities: { ...chrome, hdr: true } }), ["direct", "copy", "copy"]);
check("picture subtitles are burned in", decide(file({ subtitles: [{ index: 3, codec: "hdmv_pgs_subtitle", language: null, title: null, isDefault: false, isForced: false, isImage: true, external: false, isHearingImpaired: false }] }), { subtitleIndex: 3 }), ["transcode", "convert", "copy"]);
check("text subtitles don't change the stream", decide(file({ subtitles: [{ index: 3, codec: "subrip", language: null, title: null, isDefault: false, isForced: false, isImage: false, external: false, isHearingImpaired: false }] }), { subtitleIndex: 3 }), ["direct", "copy", "copy"]);
check("720p preset scales down", PlaybackDecider.decide(file({}), { capabilities: chrome, quality: "720p", audioIndex: null, subtitleIndex: null, isRemote: false }, settings).video.height, 720);
check("remote under the limit plays", decide(file({}), { isRemote: true }), ["direct", "copy", "copy"]);
check("remote over the limit is converted", decide(file({ bitrate: 30_000_000 }), { isRemote: true }), ["transcode", "convert", "copy"]);
const twoTracks = file({ audio: [...file({}).audio, { index: 2, codec: "opus", channels: 1, language: null, title: "Mic", isDefault: false }] });
check("all tracks are mixed and converted", decide(twoTracks, { audioIndex: ALL_TRACKS }), ["transcode", "copy", "convert"]);
check("every track is mixed", PlaybackDecider.decide(twoTracks, { capabilities: chrome, quality: "original", audioIndex: ALL_TRACKS, subtitleIndex: null, isRemote: false }, settings).audio?.mix, [1, 2]);
check("one track can't be mixed", decide(file({}), { audioIndex: ALL_TRACKS }), ["direct", "copy", "copy"]);
check("remote bitrate is capped", PlaybackDecider.decide(file({ bitrate: 30_000_000 }), { capabilities: chrome, quality: "original", audioIndex: null, subtitleIndex: null, isRemote: true }, settings).video.bitrate, 8_000_000);

// Automatic quality
const ladder = (height: number, cap: number | null) => PlaybackDecider.ladderFor(height, cap).map((r) => r.height);
check("4k source gets the top three rungs", ladder(2160, null), [1080, 720, 480]);
check("720p source never scales up", ladder(720, null), [720, 480, 360]);
check("tiny source keeps the smallest rung", ladder(240, null), [360]);
check("remote cap drops big rungs", ladder(1080, 2_000_000), [480]);
check("cap below every rung keeps the smallest", ladder(1080, 100_000), [480]);
const auto = PlaybackDecider.decide(file({}), { capabilities: chrome, quality: "auto", audioIndex: null, subtitleIndex: null, isRemote: false }, settings);
check("auto converts with a ladder", [auto.mode, auto.video.action, auto.video.ladder?.length], ["transcode", "convert", 3]);
//#endregion

//#region Network
console.log("Network");
check("lan", ["192.168.1.20", "10.0.0.5", "172.20.1.1", "127.0.0.1", "::1", "::ffff:192.168.0.2", "fd12::1"].every(Network.isPrivate), true);
check("internet", ["8.8.8.8", "172.32.0.1", "2a02:1810::1", "100.64.0.1"].some(Network.isPrivate), false);
//#endregion

//#region Sonarr and Radarr
console.log("Sonarr and Radarr");
const mappings = [{ from: "/tv", to: "/media/shows" }, { from: "/tv/kids", to: "/media/kids" }, { from: "D:\\Media\\Movies", to: "/media/movies" }];
check("mapped prefix", ArrWebhook.mapPath("/tv/Low Tide/Season 02/x.mkv", mappings), "/media/shows/Low Tide/Season 02/x.mkv");
check("longest mapping wins", ArrWebhook.mapPath("/tv/kids/Bluey", mappings), "/media/kids/Bluey");
check("prefix must be a whole folder", ArrWebhook.mapPath("/tvshows/x.mkv", mappings), "/tvshows/x.mkv");
check("windows path, any case", ArrWebhook.mapPath("d:\\media\\movies\\Nowhere (2020)\\Nowhere.mkv", mappings), "/media/movies/Nowhere (2020)/Nowhere.mkv");
check("unmapped stays", ArrWebhook.mapPath("/media/shows/x.mkv", mappings), "/media/shows/x.mkv");
const sonarr = ArrWebhook.parse({ eventType: "Download", instanceName: "Sonarr 4K", series: { title: "Low Tide", path: "/tv/Low Tide" }, episodes: [{ seasonNumber: 2, episodeNumber: 4 }], episodeFile: { path: "/tv/Low Tide/Season 02/e4.mkv" } });
check("sonarr import", [sonarr?.app, sonarr?.targets, sonarr?.activity?.message], ["Sonarr 4K", [{ path: "/tv/Low Tide/Season 02/e4.mkv", isFile: true }], "Sonarr 4K imported Low Tide S2 E4"]);
const pack = ArrWebhook.parse({ eventType: "Download", series: { title: "Low Tide", path: "/tv/Low Tide" }, episodes: [{ seasonNumber: 2, episodeNumber: 1 }, { seasonNumber: 2, episodeNumber: 2 }], episodeFile: { relativePath: "Season 02/e1-e2.mkv" } });
check("season pack, relative path", [pack?.targets[0].path, pack?.activity?.message], ["/tv/Low Tide/Season 02/e1-e2.mkv", "Sonarr imported Low Tide season 2 (2 episodes)"]);
check("upgrade delete is quiet", ArrWebhook.parse({ eventType: "EpisodeFileDelete", series: { title: "x", path: "/tv/x" }, episodeFile: { path: "/tv/x/a.mkv" }, deleteReason: "upgrade" })?.activity, null);
check("show removed without files does nothing", ArrWebhook.parse({ eventType: "SeriesDelete", series: { title: "x", path: "/tv/x" }, deletedFiles: false })?.targets, []);
const radarr = ArrWebhook.parse({ eventType: "Download", isUpgrade: true, movie: { title: "Nowhere", year: 2020, folderPath: "/movies/Nowhere (2020)" }, movieFile: { relativePath: "Nowhere.mkv" } });
check("radarr upgrade", [radarr?.app, radarr?.targets[0].path, radarr?.activity?.message], ["Radarr", "/movies/Nowhere (2020)/Nowhere.mkv", "Radarr upgraded Nowhere (2020)"]);
check("rename scans the folder", ArrWebhook.parse({ eventType: "Rename", movie: { title: "x", folderPath: "/movies/x" } })?.targets, [{ path: "/movies/x", isFile: false }]);
check("grab is ignored", ArrWebhook.parse({ eventType: "Grab", series: { title: "x", path: "/tv/x" } })?.targets, []);
check("not a webhook", ArrWebhook.parse({ hello: "world" }), null);
//#endregion

//#region Videos
console.log("Videos");
check("underscores", VideoDetails.titleFromFile("/v/Beach_day.mp4"), "Beach day");
check("camera name", VideoDetails.titleFromFile("/v/DJI_0042.MP4"), "DJI 0042");
check("dots", VideoDetails.titleFromFile("/v/My.Holiday.2024.mov"), "My Holiday 2024");
check("spaces kept as they are", VideoDetails.titleFromFile("/v/Our short film-trailer.mkv"), "Our short film-trailer");
check("mixed keeps underscores", VideoDetails.titleFromFile("/v/Mira at 8_final cut.mp4"), "Mira at 8_final cut");
check("thumbnail a tenth in", VideoDetails.automaticTime(90), 9);
check("thumbnail at most a minute in", VideoDetails.automaticTime(7200), 60);
check("thumbnail without length", VideoDetails.automaticTime(null), 0);
//#endregion

//#region Library folders
console.log("Library folders");
check("same folder overlaps", Library.overlaps("/m/movies", "/m/movies/"), true);
check("folder inside overlaps", Library.overlaps("/m/movies/kids", "/m/movies"), true);
check("folder around overlaps", Library.overlaps("/m", "/m/shows"), true);
check("similar names don't overlap", Library.overlaps("/m/movies", "/m/movies2"), false);
check("siblings don't overlap", Library.overlaps("/m/movies", "/m/shows"), false);
const libs = [{ name: "Videos", paths: ["/m/movies", "/m/shows"] }];
check("taken folder is explained", Library.overlapProblem("/m/movies", libs)?.includes(`"Videos"`), true);
check("inside a taken folder", Library.overlapProblem("/m/movies/kids", libs)?.includes("is inside a folder"), true);
check("free folder", Library.overlapProblem("/m/videos", libs), null);
let nested = "";
try {
  Library.verifyPaths(["/m/movies", "/m/movies/kids"], "Movies");
} catch (error) {
  nested = (error as Error).message;
}
check("nested folders in one library are refused", nested.startsWith("The folders"), true);
check("duplicate folders are merged", Library.verifyPaths(["/m/movies", "/m/movies/"], "Movies"), ["/m/movies"]);
//#endregion

//#region Intro detection
console.log("Intro detection");
{
  const rate = Fingerprint.SAMPLE_RATE;
  // Repeatable noise, standing in for the dialogue that differs between episodes
  const noise = (seconds: number, seed: number) => {
    const out = new Float64Array(Math.round(seconds * rate));
    // xorshift32 keeps to 32-bit integers, so the numbers stay exact
    let x = seed * 2654435761 >>> 0 || 1;
    for (let i = 0; i < out.length; i++) {
      x ^= x << 13;
      x ^= x >>> 17;
      x ^= x << 5;
      x >>>= 0;
      out[i] = (x / 4294967296 - 0.5) * 0.5;
    }
    return out;
  };
  // A tune of stepping notes, standing in for the opening theme every episode shares
  const tune = (seconds: number) => {
    const out = new Float64Array(Math.round(seconds * rate));
    for (let i = 0; i < out.length; i++) {
      const t = i / rate;
      out[i] = 0.4 * Math.sin(2 * Math.PI * (330 + 110 * Math.floor((t * 3) % 6)) * t) + 0.2 * Math.sin(2 * Math.PI * (660 + 55 * Math.floor((t * 1.5) % 4)) * t);
    }
    return out;
  };
  const join = (...parts: Float64Array[]) => {
    const pcm = new Int16Array(parts.reduce((n, p) => n + p.length, 0));
    let at = 0;
    for (const part of parts) for (const v of part) pcm[at++] = Math.max(-32767, Math.min(32767, Math.round(v * 32767)));
    return pcm;
  };
  const a = Fingerprint.compute(join(noise(8, 1), tune(20), noise(30, 2)), 0);
  const b = Fingerprint.compute(join(noise(12, 3), tune(20), noise(30, 4)), 0);
  const c = Fingerprint.compute(join(noise(58, 5)), 0);
  const match = Fingerprint.longestMatch(a, b, 10);
  const near = (x: number | undefined, y: number) => x !== undefined && Math.abs(x - y) <= 1;
  check("shared tune is found in both", [near(match?.aStart, 8), near(match?.aEnd, 28), near(match?.bStart, 12), near(match?.bEnd, 32)], [true, true, true, true]);
  check("different sound doesn't match", Fingerprint.longestMatch(a, c, 10), null);
}
//#endregion

//#region Webhooks
console.log("Webhooks");
// Known HMAC-SHA256 test vector
check("signature", await Webhooks.sign("key", "The quick brown fox jumps over the lazy dog"), "sha256=f7bc83f430538424b13298e6aa6fb143ef4d59a14946175997479dbc2d1a3cd8");
//#endregion

//#region Dashboard
console.log("Dashboard");
check("proc stat", SystemStats.parseProcStat("cpu  100 0 50 800 50 0 0 0 0 0\ncpu0 1 2 3 4"), { busy: 150, total: 1000 });
const df = "Filesystem     1024-blocks       Used Available Capacity Mounted on\n/dev/sda1 1000 600 300 67% /media\n/dev/sdb1 2000 500 1500 25% /mnt/big disk\n/dev/sda1 1000 600 300 67% /media\n";
check("df, one entry per drive", SystemStats.parseDf(df), { used: 1100 * 1024, total: 2900 * 1024, mounts: ["/media", "/mnt/big disk"] });
const ua = {
  chrome: "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/141.0 Safari/537.36",
  iphone: "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1",
  edge: "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/141.0 Safari/537.36 Edg/141.0",
  tizen: "Mozilla/5.0 (SMART-TV; Linux; Tizen 7.0) AppleWebKit/537.36 (KHTML, like Gecko) SamsungBrowser/5.0 Chrome/94.0 TV Safari/537.36",
};
check("desktop chrome", UserAgent.describe(ua.chrome), "Desktop · Chrome");
check("iphone safari", UserAgent.describe(ua.iphone), "Phone · Safari");
check("edge isn't chrome", UserAgent.describe(ua.edge), "Desktop · Edge");
check("smart tv", UserAgent.describe(ua.tizen), "TV · Samsung Internet");
check("tv layout on a pc", UserAgent.describe(ua.chrome, "tv"), "TV · Chrome");
check("android tv app", UserAgent.describe("Mozilla/5.0 (Linux; Android 12; Chromecast HD; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/142.0.0.0 Safari/537.36 CinemionTV/1.0.0 (Android TV)"), "TV · Cinemion app");
//#endregion

//#region Music
console.log("Music");
const music = (path: string, tags: Record<string, string> = {}) => {
  const d = MusicTags.details(`/music/${path}`, tags, "/music");
  return [d.albumArtist, d.album, d.disc, d.number, d.title, d.artist];
};
check("tagged track", music("x.mp3", { title: "Departure", artist: "Harbour Lights", album: "Night Ferry", track: "1/4", disc: "1/1" }), ["Harbour Lights", "Night Ferry", 1, 1, "Departure", "Harbour Lights"]);
check("album artist wins", music("x.m4a", { title: "Route 1", artist: "June Okafor", album_artist: "Various Artists", album: "Coastal Roads", track: "2" })[0], "Various Artists");
check("compilation flag", music("x.m4a", { title: "Song", artist: "Someone", album: "Hits", compilation: "1" })[0], "Various Artists");
check("folders without tags", music("Saltmarsh/Low Tide (2019)/03 - Shallows.flac"), ["Saltmarsh", "Low Tide", null, 3, "Shallows", "Saltmarsh"]);
check("disc in the file name", music("Band/Album/2-05 Song.mp3").slice(2, 5), [2, 5, "Song"]);
check("loose file", music("Morning birds.ogg").slice(0, 2), [MusicTags.UNKNOWN_ARTIST, MusicTags.UNKNOWN_ALBUM]);
check("same artist, other spelling", MusicTags.key("Beyoncé  Knowles") === MusicTags.key("beyonce knowles"), true);
check("lyric tags aren't kept", Object.keys(MusicTags.clean({ TITLE: "A", "lyrics-eng": "la la", ENCODER: "x" })), ["title"]);
check("lrc lines", parseLrc("[ar:Someone]\n[00:05.00]Two\n[00:01.50][00:10.00]One"), [{ time: 1.5, text: "One" }, { time: 5, text: "Two" }, { time: 10, text: "One" }]);
check("no stamps is plain", parseLrc("Just words\nmore words"), null);
//#endregion

//#region Books
console.log("Books");
const part = (id: number, path: string, duration: number, tags: Record<string, string> = {}, chapters: { title: string | null; start: number; end: number }[] | null = null) =>
  ({ id, path, duration, tags, chapters }) as unknown as MediaFile;
const book = BookLibrary.layout([
  part(2, "/b/Book/CD2/01 Part.mp3", 100, { disc: "2", track: "1", title: "Part Three" }),
  part(1, "/b/Book/CD1/02 Part.mp3", 50, { disc: "1", track: "2" }),
  part(3, "/b/Book/CD1/01 Part.mp3", 60, { disc: "1", track: "1", title: "Opening" }),
]);
check("parts in disc and track order", book.parts.map((p) => [p.fileId, p.offset]), [[3, 0], [1, 60], [2, 110]]);
check("one chapter per file without marks", book.chapters.map((c) => [c.title, c.start]), [["Opening", 0], ["Part", 60], ["Part Three", 110]]);
const marked = BookLibrary.layout([part(9, "/b/Book.m4b", 90, {}, [{ title: "One", start: 0, end: 45 }, { title: null, start: 45, end: 90 }])]);
check("chapter marks inside a file", marked.chapters.map((c) => [c.title, c.start, c.end]), [["One", 0, 45], ["Chapter 2", 45, 90]]);
check("natural file order", BookLibrary.orderFiles([part(1, "/b/Part 10.mp3", 1), part(2, "/b/Part 9.mp3", 1)]).map((f) => f.id), [2, 1]);
check("escaped html description", Epub.plain("&lt;p&gt;Tides &amp;amp; ferries&lt;/p&gt;&lt;p&gt;More&lt;/p&gt;"), "Tides & ferries\nMore");
//#endregion

//#region Metadata sources
console.log("Metadata sources");
check("omdb ratings", Omdb.parse({ imdbRating: "7.1", imdbVotes: "2,001", Metascore: "N/A", Ratings: [{ Source: "Rotten Tomatoes", Value: "91%" }, { Source: "Metacritic", Value: "68/100" }] }), { imdb: 7.1, imdbVotes: 2001, rottenTomatoes: 91, metacritic: 68 });
check("omdb without ratings", Omdb.parse({ imdbRating: "N/A", imdbVotes: "N/A", Metascore: "N/A" }), { imdb: null, imdbVotes: null, rottenTomatoes: null, metacritic: null });
check("tvdb language codes", ["en", "nl", "de", "fr", "ja"].map(TvdbProvider.languageCode), ["eng", "nld", "deu", "fra", "jpn"]);
check("older settings get new sources", MetadataManager.normalizeSettings({ tmdbApiKey: "k", providers: ["tmdb", "local"] }).providers, ["tmdb", "local", "tvdb"]);
check("unknown sources are dropped", MetadataManager.normalizeSettings({ providers: ["gone", "local"] }).providers, ["local", "tmdb", "tvdb"]);
//#endregion

//#region Subtitle sources
console.log("Subtitle sources");
const encoded = (t: string) => new TextEncoder().encode(t);
const seasonPack = zipSync({ "Show.S01E01.srt": encoded("one"), "Show.S01E02.srt": encoded("two"), "Show.S01E10.srt": encoded("ten"), "info.nfo": encoded("x") });
const unzipText = (episode?: { season: number | null; number: number | null }) => new TextDecoder().decode(SubtitleProvider.fromZip(seasonPack, episode).content);
check("season pack picks the episode", [unzipText({ season: 1, number: 2 }), unzipText({ season: 1, number: 10 })], ["two", "ten"]);
let missingEpisode = "";
try {
  unzipText({ season: 1, number: 3 });
} catch (error) {
  missingEpisode = (error as Error).message;
}
check("season pack without the episode", missingEpisode, "The season pack has no subtitle file for this episode.");
check("single file zip", new TextDecoder().decode(SubtitleProvider.fromZip(zipSync({ "Movie.en.srt": encoded("movie") }), { season: 1, number: 3 }).content), "movie");
const searched = (attempts: number, daysAgo: number, found = false) => ({ subtitleSearches: { en: { at: Date.now() - daysAgo * 86_400_000, attempts, found } } }) as unknown as MediaFile;
check("retry waits longer each time", [SubtitleAutomation.isDue(searched(1, 0.5), "en"), SubtitleAutomation.isDue(searched(1, 1.5), "en"), SubtitleAutomation.isDue(searched(3, 5), "en"), SubtitleAutomation.isDue(searched(3, 8), "en")], [false, true, false, true]);
check("found or given up isn't searched", [SubtitleAutomation.isDue(searched(1, 99, true), "en"), SubtitleAutomation.isDue(searched(7, 999), "en"), SubtitleAutomation.isDue({ subtitleSearches: null } as unknown as MediaFile, "en")], [false, false, true]);
const result = (provider: string, extra: Partial<SubtitleSearchResult>): SubtitleSearchResult => ({ provider, id: provider + JSON.stringify(extra), name: "", language: "en", isHearingImpaired: false, matchesFile: false, downloads: 0, rating: null, uploadedAt: null, notes: [], ...extra });
const ranked = SubtitleAutomation.rank([
  result("podnapisi", { downloads: 900 }),
  result("subdl", { isHearingImpaired: true }),
  result("opensubtitles", { notes: ["Translated by AI"], matchesFile: true }),
  result("subdl", { language: "nl" }),
  result("opensubtitles", { matchesFile: true }),
  result("subdl", {}),
], "en", ["opensubtitles", "subdl", "podnapisi"]);
check("automatic pick order", ranked.map((r) => [r.provider, r.matchesFile, r.isHearingImpaired]), [["opensubtitles", true, false], ["subdl", false, false], ["podnapisi", false, false], ["subdl", false, true]]);
//#endregion

//#region Apps that speak another media server's API
console.log("App API");
check("item id", CompatApi.encodeId("item", 18), "c0000000000000000000000000000012");
check("ids round trip", [CompatApi.decodeId("user", CompatApi.encodeId("user", 7)), CompatApi.decodeId("library", CompatApi.encodeId("library", 123456))], [7, 123456]);
check("id of another kind", CompatApi.decodeId("library", CompatApi.encodeId("item", 3)), null);
check("id with dashes and capitals", CompatApi.decodeId("item", "C0000000-0000-0000-0000-000000000012"), 18);
check("not an id", [CompatApi.decodeId("item", "Me"), CompatApi.decodeId("item", "c0"), CompatApi.decodeId("item", null)], [null, null, null]);
check("app item types", CompatApi.itemTypesFor(["Series", "Movie", "Others", "episode"]), ["show", "movie", "episode"]);
//#endregion

//#region Uploads
console.log("Uploads");
check("clean path", Uploads.cleanPath("Season 1\\Episode 1.mkv"), "Season 1/Episode 1.mkv");
check("leading slash and dots", Uploads.cleanPath("/./Show/./S01/x.mkv"), "Show/S01/x.mkv");
const refused = (path: string) => {
  try {
    Uploads.cleanPath(path);
    return false;
  } catch {
    return true;
  }
};
check("unsafe paths", ["../x.mkv", "a/../../x.mkv", ".hidden/x.mkv", "C:/x.mkv", "", "a/\u0000b.mkv"].map(refused), [true, true, true, true, true, true]);
check("library takes", [Uploads.accepts("movies", "a/Movie.MKV"), Uploads.accepts("movies", "Movie.en.srt"), Uploads.accepts("movies", "setup.exe"), Uploads.accepts("music", "01.flac"), Uploads.accepts("books", "x.mkv")], [true, true, false, true, false]);
const zipDir = await Deno.makeTempDir();
const big = new Uint8Array(3 * 1024 * 1024).map((_, i) => (i * 7) % 251);
const zipPath = `${zipDir}/test.zip`;
await Deno.writeFile(zipPath, zipSync({ "Show/Season 1/E01.mkv": [big, { level: 0 }], "Show/Season 1/E01.en.srt": [encoded("hello"), { level: 9 }], "Show/": new Uint8Array(0) }));
const unzipped = async (path: string) => {
  const reader = await ZipReader.open(path);
  const out: Record<string, number> = {};
  for (const entry of reader.entries.filter((e) => !e.isDirectory)) {
    let length = 0;
    for await (const chunk of await reader.stream(entry)) length += chunk.length;
    out[entry.name] = length;
  }
  reader.close();
  return out;
};
check("zip stored and deflated", await unzipped(zipPath), { "Show/Season 1/E01.mkv": big.length, "Show/Season 1/E01.en.srt": 5 });
// Info-ZIP's -fz writes zip64 records even for small files
const zip64 = await new Deno.Command("zip", { args: ["-q", "-fz", "-j", `${zipDir}/z64.zip`, zipPath], stderr: "null" }).output().catch(() => null);
if (zip64?.success) check("zip64", Object.values(await unzipped(`${zipDir}/z64.zip`)), [(await Deno.stat(zipPath)).size]);
const damaged = await Deno.readFile(zipPath);
damaged[200] ^= 0xff;
await Deno.writeFile(`${zipDir}/damaged.zip`, damaged);
check("damaged entry fails its checksum", await unzipped(`${zipDir}/damaged.zip`).then(() => "read").catch((e: Error) => e.message), "\"Show/Season 1/E01.mkv\" in the zip file is damaged: its checksum doesn't match.");
check("not a zip", await ZipReader.open(`${zipDir}/../`).then(() => "opened").catch(() => "refused"), "refused");
await Deno.remove(zipDir, { recursive: true });
//#endregion

//#region Photos
console.log("Photos");
// A tiny JPEG: start marker, a frame header (SOF0) saying 4000 x 3000, then the start of the picture data
const jpeg = new Uint8Array([0xFF, 0xD8, 0xFF, 0xC0, 0, 11, 8, 0x0B, 0xB8, 0x0F, 0xA0, 3, 1, 0x22, 0, 0xFF, 0xDA, 0, 2]);
const sideways = await Exif.parse(withExif(jpeg, {
  make: "NIKON CORPORATION", model: "NIKON D750", orientation: 6, taken: "2024:07:13 14:32:10", offset: "+02:00",
  exposure: [1, 1200], fNumber: [28, 10], iso: 400, focalLength: [35, 1], latitude: 37.0896, longitude: -8.4127,
}));
const tempPhoto = await Deno.makeTempFile({ suffix: ".jpg" });
await Deno.writeFile(tempPhoto, withExif(jpeg, { orientation: 6, taken: "2024:07:13 14:32:10", latitude: -33.8688, longitude: 151.2093 }));
const meta = await Exif.read(tempPhoto);
await Deno.remove(tempPhoto);
check("EXIF tags found", sideways.tags.size > 10, true);
check("EXIF from a file, turned upright", [meta.width, meta.height, meta.orientation, meta.takenAt, meta.latitude, meta.longitude], [3000, 4000, 6, "2024-07-13T14:32:10", -33.8688, 151.2093]);
check("camera names", [Exif.cameraName("NIKON CORPORATION", "NIKON D750"), Exif.cameraName("Google", "Pixel 8 Pro"), Exif.cameraName("Canon", "Canon EOS R5"), Exif.cameraName(null, "iPhone 15"), Exif.cameraName("OLYMPUS IMAGING CORP.", "E-M10")], ["NIKON D750", "Google Pixel 8 Pro", "Canon EOS R5", "iPhone 15", "OLYMPUS E-M10"]);
check("EXIF dates", [Exif.dateTime("2024:07:13 14:32:10"), Exif.dateTime("0000:00:00 00:00:00"), Exif.dateTime("    :  :     :  :  "), Exif.dateTime("2024:02:30 10:00:00")], ["2024-07-13T14:32:10", null, null, null]);
check("not a picture", (await Exif.parse(new TextEncoder().encode("just some text, not a photo"))).tags.size, 0);
check("dates in file names", [
  "IMG_20240713_143210.jpg", "PXL_20240713_133210123.jpg", "20240713_143210.jpg", "Screenshot 2025-03-02 at 18.04.10.png",
  "IMG-20260930-WA0004.jpg", "Screenshot_20240713-143210.png", "IMG_4512.HEIC", "Holiday 2024.jpg", "DSC_20241399.jpg",
].map((n) => PhotoLibrary.takenFromName(`/photos/${n}`)), [
  "2024-07-13T14:32:10", "2024-07-13T13:32:10", "2024-07-13T14:32:10", "2025-03-02T18:04:10",
  "2026-09-30T00:00:00", "2024-07-13T14:32:10", null, null, null,
]);
check("photo files", ["a.JPG", "b.heic", "c.mp4", "d.xmp", "e.CR2"].map((n) => PhotoLibrary.isPhotoOrVideo(n)), [true, true, true, false, false]);
check("photos library takes", [Uploads.accepts("photos", "IMG_1.HEIC"), Uploads.accepts("photos", "clip.MOV"), Uploads.accepts("photos", "notes.txt")], [true, true, false]);
//#endregion

//#region Clips
const clip = (path: string) => {
  const p = ClipNames.parse(`/clips/${path}`, "/clips");
  return [p.hint, p.source, p.recordedAt, p.title];
};
check("NVIDIA instant replay", clip("Counter-strike 2/Counter-strike 2 2025.03.15 - 21.04.33.02.DVR.mp4"), ["Counter-strike 2", "file", "2025-03-15T21:04:33", null]);
check("NVIDIA desktop", [ClipNames.parse("/clips/Desktop/Desktop 2025.03.16 - 10.00.00.01.mp4", "/clips").desktop, clip("Desktop/Desktop 2025.03.16 - 10.00.00.01.mp4")[0]], [true, null]);
check("AMD replay", clip("Radeon ReLive/Elden Ring/ELDEN RING_replay_2025.04.02-19.45.mp4"), ["ELDEN RING", "file", "2025-04-02T19:45:00", null]);
check("Xbox Game Bar", clip("Captures/CS2 2025-05-01 18-22-40.mp4"), ["CS2", "file", "2025-05-01T18:22:40", null]);
check("OBS replay buffer", clip("OBS/Replay 2025-05-02 22-10-05.mkv"), [null, null, "2025-05-02T22:10:05", null]);
check("OBS in a game folder by year", clip("Valorant/2025/March/2025-03-02 20-00-00.mkv"), ["Valorant", "folder", "2025-03-02T20:00:00", null]);
check("PlayStation", clip("Apex Legends_20250315210433.mp4"), ["Apex Legends", "file", "2025-03-15T21:04:33", null]);
check("Outplayed", clip("League of Legends/League of Legends_03-15-2025_21-04-33-123.mp4"), ["League of Legends", "file", "2025-03-15T21:04:33", null]);
check("Medal, glued name", clip("Medal/Clips/Rocket League/MedalTVRocketLeague20250315210433.mp4"), ["Rocket League", "folder", "2025-03-15T21:04:33", null]);
check("named by hand", clip("CS2/best ace ever.mp4"), ["CS2", "folder", null, "best ace ever"]);
check("Steam recording", [ClipNames.parse("/clips/clip_252950_20250510_201500.mp4", "/clips").steamAppId, clip("clip_252950_20250510_201500.mp4")[1]], ["252950", "steam"]);
check("program names", [ClipNames.cleanGameName("VALORANT-Win64-Shipping"), ClipNames.cleanGameName("Counter-Strike® 2™"), ClipNames.alias("r5apex")], ["VALORANT", "Counter-Strike 2", "Apex Legends"]);
check("game name keys", [ClipNames.key("Counter-Strike 2"), ClipNames.key("counter strike 2"), ClipNames.key("CounterStrike2™")], ["counterstrike2", "counterstrike2", "counterstrike2"]);
check("recording titles", [ClipNames.formatRecorded("2025-03-15T21:04:33"), ClipNames.formatRecorded("2025-03-15T00:00:00")], ["15 March 2025, 21:04", "15 March 2025"]);
check("game in tags", [ClipNames.fromTags({ GAME: "Halo Infinite" }), ClipNames.fromTags({ encoder: "Lavf" })], ["Halo Infinite", null]);
check("small copy sizes", [ClipTools.plan(30, 10, 1080, true).height, ClipTools.plan(30, 50, 1080, true).height, ClipTools.plan(60, 500, 720, true).height, ClipTools.plan(120, 10, 1080, true).height], [720, 1080, 720, 360]);
let tooLong = "";
try {
  ClipTools.plan(600, 10, 1080, true);
} catch (error) {
  tooLong = (error as Error).message;
}
check("small copy that can't fit", tooLong.startsWith("600 seconds don't fit in 10 MB"), true);
// A tiny made-up vocabulary: "game" splits into "ga" + "me</w>"
const tokenizer = new ClipTokenizer({ model: { vocab: { "ga": 1, "me</w>": 2, "a</w>": 3 }, merges: ["g a", "m e</w>"] } });
check("CLIP tokens", tokenizer.encode("Game  a"), [ClipTokenizer.START, 1, 2, 3, ClipTokenizer.END]);
//#endregion

//#region Updates
console.log("Updates");
const newer = (pairs: [string, string][]) => pairs.map(([a, b]) => UpdateCheck.isNewer(a, b));
check("newer releases", newer([["0.5.1", "0.5.0"], ["v0.6.0", "0.5.9"], ["1.0.0", "0.99.99"], ["0.10.0", "0.9.0"]]), [true, true, true, true]);
check("same or older", newer([["0.5.0", "0.5.0"], ["v0.5.0", "0.5.0"], ["0.4.9", "0.5.0"], ["0.5.0", "0.10.0"]]), [false, false, false, false]);
check("prereleases", newer([["0.6.0", "0.6.0-beta.1"], ["0.6.0-beta.1", "0.6.0"], ["0.6.0-beta.2", "0.6.0-beta.1"], ["0.6.0-beta.10", "0.6.0-beta.9"], ["0.6.0-rc.1", "0.6.0-beta.3"], ["0.6.0-beta.1", "0.5.0"]]), [true, false, true, true, true, true]);
check("names that aren't versions", [newer([["nightly", "0.5.0"], ["0.6", "0.5.0"]]), UpdateCheck.parseVersion("v1.2.3+build.5")?.core], [[false, false], [1, 2, 3]]);
//#endregion

//#region Backups
console.log("Backups");
async function collect(stream: ReadableStream<Uint8Array>) {
  return new Uint8Array(await new Response(stream).arrayBuffer());
}
async function packTar(files: [string, Uint8Array][]) {
  const { readable, writable } = new TransformStream<Uint8Array, Uint8Array>();
  const done = collect(readable);
  const tar = new Tar.Writer(writable.getWriter());
  for (const [name, bytes] of files) await tar.addBytes(name, bytes);
  await tar.finish();
  return await done;
}
const longName = `files/images/${"ab/".repeat(40)}cd.img`;
const payload = crypto.getRandomValues(new Uint8Array(3000));
const archive = await packTar([["manifest.json", encoded("{}")], [longName, payload], ["empty.txt", new Uint8Array(0)]]);
const unpacked: [string, number, boolean][] = [];
for await (const entry of Tar.read(new Blob([archive as BlobPart]).stream())) {
  // The middle one is skipped without reading it
  const bytes = entry.name === longName ? null : await entry.bytes();
  unpacked.push([entry.name, entry.size, bytes === null || bytes.length === entry.size]);
}
check("tar with a long name", unpacked, [["manifest.json", 2, true], [longName, 3000, true], ["empty.txt", 0, true]]);
let tarError = "";
try {
  for await (const entry of Tar.read(new Blob([archive.slice(0, 1500) as BlobPart]).stream())) await entry.bytes();
} catch (error) {
  tarError = (error as Error).message;
}
check("tar cut short", tarError.includes("cut short"), true);

const plain = new Uint8Array(2.5 * 1024 * 1024).map((_, i) => (i * 7919) % 251);
const sealed = await collect(new Blob([plain as BlobPart]).stream().pipeThrough(await Encryption.encrypt("correct horse")));
check("encrypted file is marked", [Encryption.isEncrypted(sealed), Encryption.isEncrypted(archive)], [true, false]);
const opened = await collect(new Blob([sealed as BlobPart]).stream().pipeThrough(Encryption.decrypt("correct horse")));
check("encryption round trip", opened.length === plain.length && opened.every((b, i) => b === plain[i]), true);
async function openError(bytes: Uint8Array, password: string) {
  try {
    await collect(new Blob([bytes as BlobPart]).stream().pipeThrough(Encryption.decrypt(password)));
    return "opened";
  } catch (error) {
    return (error as Error).message;
  }
}
const tampered = sealed.slice();
tampered[2 * 1024 * 1024] ^= 1;
check("wrong password, changed or cut short", [
  await openError(sealed, "wrong horse"),
  await openError(tampered, "correct horse"),
  await openError(sealed.slice(0, sealed.length - 100), "correct horse"),
  // Cut exactly between pieces: every piece left is fine, but the last one is missing
  await openError(sealed.slice(0, 29 + 4 + 1024 * 1024 + 16), "correct horse"),
], ["The password is wrong.", "The file is damaged: part of it doesn't match its checksum.", "The file is cut short.", "The file is cut short."]);
//#endregion

//#region HTTPS
console.log("HTTPS");
check("DER lengths and integers", [Der.tlv(0x04, new Uint8Array(200)).slice(0, 3), Der.integer(new Uint8Array([0x80])), Der.integer(0), Der.oid("1.2.840.10045.4.3.2")].map((b) => [...b]), [
  [0x04, 0x81, 200], [0x02, 0x02, 0x00, 0x80], [0x02, 0x01, 0x00], [0x06, 0x08, 0x2a, 0x86, 0x48, 0xce, 0x3d, 0x04, 0x03, 0x02],
]);
check("DER times", [Der.readTime(Der.read(Der.time(new Date("2036-10-21T23:02:03Z")))).toISOString(), Der.read(Der.time(new Date("2051-01-01T00:00:00Z"))).tag], ["2036-10-21T23:02:03.000Z", Der.TAGS.GENERALIZED_TIME]);
const authority = await Certificates.makeAuthority("Test");
const server = await Certificates.makeServer(authority, ["localhost", "cinemion.lan", "192.168.1.20", "::1"]);
const serverInfo = Certificates.read(server.cert);
check("certificate authority", [Certificates.read(authority.cert).isCa, Certificates.read(authority.cert).subject], [true, "Test (Cinemion)"]);
check("server certificate", [serverInfo.isCa, serverInfo.issuer, serverInfo.names, Date.parse(serverInfo.notAfter) - Date.now() > 390 * 24 * 60 * 60 * 1000], [false, "Test (Cinemion)", ["localhost", "cinemion.lan", "192.168.1.20", "::1"], true]);
const tlsServer = Deno.serve({ port: 0, hostname: "127.0.0.1", cert: server.cert, key: server.key, onListen: () => { } }, () => new Response("tls ok"));
const tlsClient = Deno.createHttpClient({ caCerts: [authority.cert] });
const tlsAnswer = await fetch(`https://localhost:${tlsServer.addr.port}/`, { client: tlsClient }).then((r) => r.text()).catch((e) => String(e));
tlsClient.close();
await tlsServer.shutdown();
check("serving with it, trusting only the authority", tlsAnswer, "tls ok");
const request = Der.read(await Certificates.makeRequest(await Certificates.generateKey(), ["example.com"]));
check("certificate request", [request.children.length, request.children[0].children.length], [3, 4]);
//#endregion

//#region Notifications
console.log("Notifications");
// The example from RFC 8291, appendix A
const pushBody = await WebPush.encrypt(encoded("When I grow up, I want to be a watermelon"), {
  p256dh: "BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4",
  auth: "BTBZMqHH6r4Tts7J_aSIgg",
}, { salt: decodeBase64Url("DGv6ra1nlYgDCS1FRnbzlw"), privateKey: "yfWPiYE-n46HLnH0KqZOF1fJJU3MYrct3AELtAQ-oRw", publicKey: decodeBase64Url("BP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A8") });
// A browser's side, with fresh keys: decrypting what was encrypted for it gives the message back
async function decryptPush(body: Uint8Array, uaPrivate: CryptoKey, uaPublic: Uint8Array, auth: Uint8Array) {
  const derive = async (salt: Uint8Array, ikm: Uint8Array, info: string | Uint8Array, length: number) => {
    const key = await crypto.subtle.importKey("raw", ikm as BufferSource, "HKDF", false, ["deriveBits"]);
    const infoBytes = typeof info === "string" ? encoded(info) : info;
    return new Uint8Array(await crypto.subtle.deriveBits({ name: "HKDF", hash: "SHA-256", salt: salt as BufferSource, info: infoBytes as BufferSource }, key, length * 8));
  };
  const salt = body.slice(0, 16);
  const asPublic = body.slice(21, 21 + body[20]);
  const shared = new Uint8Array(await crypto.subtle.deriveBits({ name: "ECDH", public: await crypto.subtle.importKey("raw", asPublic, { name: "ECDH", namedCurve: "P-256" }, false, []) }, uaPrivate, 256));
  const info = new Uint8Array([...encoded("WebPush: info\0"), ...uaPublic, ...asPublic]);
  const ikm = await derive(auth, shared, info, 32);
  const cek = await crypto.subtle.importKey("raw", await derive(salt, ikm, "Content-Encoding: aes128gcm\0", 16) as BufferSource, "AES-GCM", false, ["decrypt"]);
  const plain = new Uint8Array(await crypto.subtle.decrypt({ name: "AES-GCM", iv: await derive(salt, ikm, "Content-Encoding: nonce\0", 12) as BufferSource }, cek, body.slice(21 + body[20])));
  return new TextDecoder().decode(plain.slice(0, plain.lastIndexOf(2)));
}
const browserKeys = await crypto.subtle.generateKey({ name: "ECDH", namedCurve: "P-256" }, true, ["deriveBits"]) as CryptoKeyPair;
const browserPublic = new Uint8Array(await crypto.subtle.exportKey("raw", browserKeys.publicKey));
const browserAuth = new Uint8Array(16).map((_, i) => i * 7);
const sealedPush = await WebPush.encrypt(encoded("{\"title\":\"Harbor Lights\"}"), { p256dh: encodeBase64Url(browserPublic), auth: encodeBase64Url(browserAuth) });
check("push round trip with fresh keys", await decryptPush(sealedPush, browserKeys.privateKey, browserPublic, browserAuth), "{\"title\":\"Harbor Lights\"}");
check("notification words", [
  Notifications.describe({ kind: "episodes", showTitle: "Saltwater Kings", count: 3, season: null, episode: null, episodeTitle: null }).body,
  Notifications.describe({ kind: "episodes", showTitle: "Saltwater Kings", count: 1, season: 2, episode: 4, episodeTitle: "Tides" }, "xx").body,
  Translations.t("en", "notifications.email.many", { count: 1, server: "Home" }),
], ["3 new episodes to watch", "S2 E4 · Tides is here to watch", "1 new thing on Home"]);
check("push encryption (RFC 8291)", encodeBase64Url(pushBody), "DGv6ra1nlYgDCS1FRnbzlwAAEABBBP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A_yl95bQpu6cVPTpK4Mqgkf1CXztLVBSt2Ks3oZwbuwXPXLWyouBWLVWGNWQexSgSxsj_Qulcy4a-fN");
//#endregion

//#region Statistics
console.log("Statistics");
const statsToday = new Date(2026, 9, 25, 20, 0);
check("streak up to today", Statistics.streaks(new Set(["2026-10-23", "2026-10-24", "2026-10-25", "2026-10-01"]), statsToday), { current: 3, longest: 3 });
check("streak still alive before today's first play", Statistics.streaks(new Set(["2026-10-22", "2026-10-23", "2026-10-24"]), statsToday), { current: 3, longest: 3 });
check("streak over month ends", Statistics.streaks(new Set(["2026-09-29", "2026-09-30", "2026-10-01", "2026-10-02", "2026-10-20"]), statsToday), { current: 0, longest: 4 });
check("periods", [Statistics.dayOf(Statistics.periodStart("week", statsToday)!), Statistics.dayOf(Statistics.periodStart("month", statsToday)!), Statistics.dayOf(Statistics.periodStart("year", statsToday)!), Statistics.periodStart("all", statsToday)], ["2026-10-19", "2026-09-26", "2025-11-01", null]);
//#endregion

//#region Upkeep
console.log("Upkeep");
check("readable ffprobe complaints", [
  FileHealth.readable("Could not read the file as media: [matroska,webm @ 0x5608dd64fc00] File ended prematurely\n[matroska,webm @ 0x56] Duplicate element\n[matroska,webm @ 0x56] 0x00 at pos 202 (0xca) invalid as first byte of an EBML number"),
  FileHealth.readable("Truncating packet of size 12898 to 4\n[matroska,webm @ 0x55] EBML header parsing failed\n/media/x.mkv: Invalid data found when processing input", "/media/x.mkv"),
  FileHealth.readable("[h264 @ 0x1] error while decoding MB 12 4"),
], ["File ended prematurely.", "EBML header parsing failed.", "Error while decoding MB 12 4."]);
const guide = { source: "tmdb" as const, fetchedAt: "", seasons: [
  { number: 1, episodes: [{ number: 1, title: "Pilot", airDate: "2008-01-20" }, { number: 2, title: "Two", airDate: "2008-01-27" }, { number: 3, title: "Three", airDate: "2008-02-10" }] },
  { number: 2, episodes: [{ number: 1, title: "Later", airDate: "2030-01-01" }, { number: 2, title: "No date", airDate: null }] },
] };
check("missing episodes: aired ones only, multi-episode files count", MissingEpisodes.compare(guide, new Set(["1:1", "1:3"]), "2026-10-25").map((s) => [s.number, s.aired, s.missing.map((m) => m.episode)]), [[1, 3, [2]]]);
//#endregion

console.log(failed ? `\n${failed} failed` : "\nAll passed");
Deno.exit(failed ? 1 : 0);
