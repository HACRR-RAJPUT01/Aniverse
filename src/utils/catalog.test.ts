import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildInstantShonenEmbedUrl,
  calculateProgressPercent,
  filterAndSortAnime,
  formatDurationLabel,
  formatScore,
  formatTimecode,
  groupLibraryByStatus,
  isEmbedBlockedByParentFrame,
  sanitizeHttpUrl,
  slugify,
  stripHtmlTags,
  summarizeStorageMb,
  synthesizeEpisodes,
} from './catalog';
import type {AnimeSummary, WatchlistItem} from '../types/aniverse';

test('sanitizeHttpUrl allows safe URLs and blocks javascript/data schemes', () => {
  assert.equal(sanitizeHttpUrl('https://s4.anilist.co/poster.jpg'), 'https://s4.anilist.co/poster.jpg');
  assert.equal(sanitizeHttpUrl('/src/assets/images/hero.jpg'), '/src/assets/images/hero.jpg');
  assert.equal(sanitizeHttpUrl('javascript:alert(1)'), null);
  assert.equal(sanitizeHttpUrl('data:text/html,<script>alert(1)</script>'), null);
  assert.equal(sanitizeHttpUrl('//evil.example/x.js'), null);
  assert.equal(sanitizeHttpUrl(''), null);
});

test('formatTimecode formats mm:ss and hh:mm:ss cleanly', () => {
  assert.equal(formatTimecode(0), '0:00');
  assert.equal(formatTimecode(125), '2:05');
  assert.equal(formatTimecode(3661), '1:01:01');
  assert.equal(formatTimecode(-10), '0:00');
});

test('calculateProgressPercent clamps between 0 and 100', () => {
  assert.equal(calculateProgressPercent(0, 1440), 0);
  assert.equal(calculateProgressPercent(720, 1440), 50);
  assert.equal(calculateProgressPercent(2000, 1440), 100);
  assert.equal(calculateProgressPercent(100, 0), 0);
});

test('formatScore normalizes 100-scale and handles empty values', () => {
  assert.equal(formatScore(8.74), '8.7');
  assert.equal(formatScore(87), '8.7');
  assert.equal(formatScore(null), '—');
  assert.equal(formatScore(0), '—');
});

test('formatDurationLabel handles minutes and hours', () => {
  assert.equal(formatDurationLabel(1440), '24 min');
  assert.equal(formatDurationLabel(3600), '1h');
  assert.equal(formatDurationLabel(5400), '1h 30m');
});

test('slugify generates clean URL slugs', () => {
  assert.equal(slugify('Attack on Titan: Final Season!'), 'attack-on-titan-final-season');
});

test('stripHtmlTags removes tags and keeps readable line breaks', () => {
  assert.equal(stripHtmlTags('Hello<br><b>World</b>'), 'Hello\nWorld');
});

test('filterAndSortAnime filters by query, genre, type, and sorts accurately', () => {
  const sample: AnimeSummary[] = [
    {id: 'al:1', title: 'Alpha Blade', posterUrl: null, bannerUrl: null, genres: ['Action', 'Fantasy'], mediaType: 'series', year: 2024, score: 8.1, sourceKind: 'anime'},
    {id: 'al:2', title: 'Starlight Harbor', posterUrl: null, bannerUrl: null, genres: ['Romance', 'Drama'], mediaType: 'movie', year: 2025, score: 9.0, sourceKind: 'anime'},
    {id: 'al:3', title: 'Iron Court', posterUrl: null, bannerUrl: null, genres: ['Sports', 'Drama'], mediaType: 'series', year: 2022, score: 8.6, sourceKind: 'anime'},
  ];

  assert.equal(filterAndSortAnime(sample, {genre: 'Drama'}).length, 2);
  assert.equal(filterAndSortAnime(sample, {type: 'movie'})[0]?.id, 'al:2');
  assert.equal(filterAndSortAnime(sample, {query: 'blade'})[0]?.id, 'al:1');
  assert.equal(filterAndSortAnime(sample, {sort: 'rating'})[0]?.id, 'al:2');
  assert.equal(filterAndSortAnime(sample, {sort: 'newest'})[0]?.id, 'al:2');
  assert.equal(filterAndSortAnime(sample, {sort: 'title'})[0]?.id, 'al:1');
});

test('synthesizeEpisodes builds numbered episodes and caps huge series counts', () => {
  const seriesEps = synthesizeEpisodes(1180, 24, 'https://example.com/p.jpg', 'series', 50);
  assert.equal(seriesEps.length, 50);
  assert.equal(seriesEps[0]?.number, 1);
  assert.equal(seriesEps[49]?.durationSeconds, 1440);

  const movieEps = synthesizeEpisodes(1, 112, null, 'movie');
  assert.equal(movieEps.length, 1);
  assert.equal(movieEps[0]?.title, 'Full Feature');
});

test('groupLibraryByStatus groups watchlist and surfaces favourites', () => {
  const items: WatchlistItem[] = [
    {id: '1', animeExternalId: 'al:1', title: 'A', posterUrl: null, mediaType: 'series', status: 'watching', isFavourite: true, episodesTotal: 12, year: 2025, score: 8.5, updatedAt: ''},
    {id: '2', animeExternalId: 'al:2', title: 'B', posterUrl: null, mediaType: 'movie', status: 'completed', isFavourite: false, episodesTotal: 1, year: 2023, score: 9.0, updatedAt: ''},
  ];
  const grouped = groupLibraryByStatus(items);
  assert.equal(grouped.watching.length, 1);
  assert.equal(grouped.completed.length, 1);
  assert.equal(grouped.favourite.length, 1);
});

test('summarizeStorageMb calculates formatted storage totals', () => {
  const summary = summarizeStorageMb([512, 1024], 4096);
  assert.equal(summary.usedMb, 1536);
  assert.equal(summary.percentUsed, 38);
  assert.equal(summary.formattedUsed, '1.5 GB');
  assert.equal(summary.formattedQuota, '4.0 GB');
});

test('buildInstantShonenEmbedUrl builds valid URLs only for al:<id> sub/dub', () => {
  const subUrl = buildInstantShonenEmbedUrl('al:21', 3, 'sub', {
    autoplay: true,
    parentOrigin: 'https://aniverse.example',
  });
  assert.equal(
    subUrl,
    'https://shonen.to/embed/anilist/21/3?language=sub&autoplay=1&captions=en&accent=ff5f1f&parentOrigin=https%3A%2F%2Faniverse.example',
  );
  const dubUrl = buildInstantShonenEmbedUrl('al:16498', 1, 'dub', {autoplay: false});
  assert.equal(
    dubUrl,
    'https://shonen.to/embed/anilist/16498/1?language=dub&autoplay=0&captions=en&accent=ff5f1f',
  );
  assert.equal(buildInstantShonenEmbedUrl('al:21', 1, 'hindi'), null);
  assert.equal(buildInstantShonenEmbedUrl('cinema:12345', 1, 'sub'), null);
  assert.equal(buildInstantShonenEmbedUrl('custom:1', 1, 'sub'), null);
  assert.equal(buildInstantShonenEmbedUrl('al:21/../../bad', 1, 'sub'), null);
});

test('isEmbedBlockedByParentFrame detects cross-origin nested frames and XFO-denied embed hosts', () => {
  const shonenUrl = 'https://shonen.to/embed/anilist/21/1?language=sub';
  const vidsrcUrl = 'https://vidsrc.su/embed/anilist/21/1/dub';
  const vidnestUrl = 'https://vidnest.org/anime/21/1/sub';
  const vidlinkUrl = 'https://vidlink.pro/anime/21/1/sub';
  const blakiteUrl = 'https://blakiteapi.xyz/embed/37854/1-1';
  const vidfastUrl = 'https://vidfast.vc/anime/21/1';
  const youtubeUrl = 'https://www.youtube-nocookie.com/embed/abc123';

  for (const url of [shonenUrl, vidsrcUrl, vidnestUrl, vidlinkUrl, blakiteUrl]) {
    assert.equal(
      isEmbedBlockedByParentFrame(url, {
        selfOrigin: 'https://aniverse.app',
        isFramed: false,
      }),
      false,
      `expected ${url} to be allowed top-level`,
    );
    assert.equal(
      isEmbedBlockedByParentFrame(url, {
        selfOrigin: 'https://aniverse.app',
        isFramed: true,
        ancestorOrigins: ['https://aniverse.app'],
      }),
      false,
      `expected ${url} to be allowed same-origin framed`,
    );
    assert.equal(
      isEmbedBlockedByParentFrame(url, {
        selfOrigin: 'https://ais-dev.run.app',
        isFramed: true,
        ancestorOrigins: ['https://aistudio.google.com'],
      }),
      true,
      `expected ${url} to be flagged inside cross-origin preview frame`,
    );
  }

  assert.equal(
    isEmbedBlockedByParentFrame(shonenUrl, {
      selfOrigin: 'https://ais-dev.run.app',
      isFramed: true,
      referrer: 'https://aistudio.google.com/app/test',
    }),
    true,
  );
  assert.equal(
    isEmbedBlockedByParentFrame(shonenUrl, {
      selfOrigin: 'https://ais-dev.run.app',
      isFramed: true,
    }),
    true,
  );
  // Sandboxed iframes without allow-same-origin report opaque 'null' origin
  assert.equal(
    isEmbedBlockedByParentFrame(vidsrcUrl, {
      selfOrigin: 'null',
      isFramed: true,
    }),
    true,
  );
  assert.equal(
    isEmbedBlockedByParentFrame(vidsrcUrl, {
      selfOrigin: 'https://ais-dev.run.app',
      isFramed: true,
      ancestorOrigins: ['null'],
    }),
    true,
  );
  // vidfast.vc sends X-Frame-Options: DENY / frame-ancestors 'none'
  assert.equal(
    isEmbedBlockedByParentFrame(vidfastUrl, {
      selfOrigin: 'https://aniverse.app',
      isFramed: false,
    }),
    true,
  );
  assert.equal(
    isEmbedBlockedByParentFrame(youtubeUrl, {
      selfOrigin: 'https://ais-dev.run.app',
      isFramed: true,
      ancestorOrigins: ['https://aistudio.google.com'],
    }),
    false,
  );
});
