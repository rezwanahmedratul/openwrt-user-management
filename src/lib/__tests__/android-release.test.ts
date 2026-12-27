import { afterEach, expect, test } from 'bun:test';
import {
  clearAndroidReleaseCache,
  DEFAULT_ANDROID_RELEASE_REPO,
  getAndroidReleaseRepo,
  parseManifestApkUrl,
  pickLatestReleaseApkUrl,
  resolveLatestAndroidRelease,
} from '../../server/android-release';
import { handleApiRequest } from '../../server/api-handler';

const originalFetch = globalThis.fetch;

afterEach(() => {
  clearAndroidReleaseCache();
  globalThis.fetch = originalFetch;
});

test('getAndroidReleaseRepo validates override slug and falls back to default', () => {
  expect(getAndroidReleaseRepo('')).toBe(DEFAULT_ANDROID_RELEASE_REPO);
  expect(getAndroidReleaseRepo('not a repo')).toBe(DEFAULT_ANDROID_RELEASE_REPO);
  expect(getAndroidReleaseRepo('owner/repo')).toBe('owner/repo');
});

test('parseManifestApkUrl accepts valid signed APK URLs and rejects unsafe ones', () => {
  const repo = 'owner/repo';
  expect(
    parseManifestApkUrl(
      {
        tagName: 'android-v1.2.3',
        versionName: '1.2.3',
        apkUrl: 'https://github.com/owner/repo/releases/download/android-v1.2.3/openwrt-access-v1.2.3.apk',
      },
      repo
    )
  ).toEqual({
    tagName: 'android-v1.2.3',
    versionName: '1.2.3',
    apkUrl: 'https://github.com/owner/repo/releases/download/android-v1.2.3/openwrt-access-v1.2.3.apk',
  });

  // Wrong host / repo / unsigned / http
  expect(
    parseManifestApkUrl(
      { apkUrl: 'https://evil.example/owner/repo/releases/download/android-v1.0.0/app.apk' },
      repo
    )
  ).toBeNull();
  expect(
    parseManifestApkUrl(
      { apkUrl: 'https://github.com/other/repo/releases/download/android-v1.0.0/app.apk' },
      repo
    )
  ).toBeNull();
  expect(
    parseManifestApkUrl(
      { apkUrl: 'https://github.com/owner/repo/releases/download/android-v1.0.0/app-unsigned.apk' },
      repo
    )
  ).toBeNull();
  expect(
    parseManifestApkUrl(
      { apkUrl: 'http://github.com/owner/repo/releases/download/android-v1.0.0/app.apk' },
      repo
    )
  ).toBeNull();
});

test('pickLatestReleaseApkUrl selects highest non-draft non-prerelease signed android-v* APK', () => {
  const repo = 'owner/repo';
  const picked = pickLatestReleaseApkUrl(
    [
      {
        tag_name: 'android-v2.0.0',
        draft: true,
        prerelease: false,
        assets: [
          {
            name: 'openwrt-access-v2.0.0.apk',
            browser_download_url:
              'https://github.com/owner/repo/releases/download/android-v2.0.0/openwrt-access-v2.0.0.apk',
          },
        ],
      },
      {
        tag_name: 'android-v1.9.0',
        draft: false,
        prerelease: true,
        assets: [
          {
            name: 'openwrt-access-v1.9.0.apk',
            browser_download_url:
              'https://github.com/owner/repo/releases/download/android-v1.9.0/openwrt-access-v1.9.0.apk',
          },
        ],
      },
      {
        tag_name: 'web-v9.9.9',
        draft: false,
        prerelease: false,
        assets: [
          {
            name: 'openwrt-access-v9.9.9.apk',
            browser_download_url:
              'https://github.com/owner/repo/releases/download/web-v9.9.9/openwrt-access-v9.9.9.apk',
          },
        ],
      },
      {
        tag_name: 'android-v1.2.0',
        draft: false,
        prerelease: false,
        assets: [
          {
            name: 'openwrt-access-v1.2.0-unsigned.apk',
            browser_download_url:
              'https://github.com/owner/repo/releases/download/android-v1.2.0/openwrt-access-v1.2.0-unsigned.apk',
          },
        ],
      },
      {
        tag_name: 'android-v1.1.0',
        draft: false,
        prerelease: false,
        assets: [
          {
            name: 'openwrt-access-v1.1.0.apk',
            browser_download_url:
              'https://github.com/owner/repo/releases/download/android-v1.1.0/openwrt-access-v1.1.0.apk',
          },
        ],
      },
      {
        tag_name: 'android-v1.1.2',
        draft: false,
        prerelease: false,
        assets: [
          {
            name: 'openwrt-access-v1.1.2.apk',
            browser_download_url:
              'https://github.com/owner/repo/releases/download/android-v1.1.2/openwrt-access-v1.1.2.apk',
          },
        ],
      },
    ],
    repo
  );

  expect(picked).toEqual({
    tagName: 'android-v1.1.2',
    versionName: '1.1.2',
    apkUrl: 'https://github.com/owner/repo/releases/download/android-v1.1.2/openwrt-access-v1.1.2.apk',
  });
});

test('resolveLatestAndroidRelease uses manifest, caches, and falls back to /releases', async () => {
  const repo = 'owner/repo';
  let calls = 0;
  const manifestFetch = (async () => {
    calls += 1;
    return new Response(
      JSON.stringify({
        tagName: 'android-v1.3.0',
        versionName: '1.3.0',
        apkUrl: 'https://github.com/owner/repo/releases/download/android-v1.3.0/openwrt-access-v1.3.0.apk',
      }),
      { status: 200 }
    );
  }) as unknown as typeof fetch;

  const first = await resolveLatestAndroidRelease({ fetchImpl: manifestFetch, repo, now: 1000 });
  const second = await resolveLatestAndroidRelease({ fetchImpl: manifestFetch, repo, now: 2000 });
  expect(first?.versionName).toBe('1.3.0');
  expect(second?.versionName).toBe('1.3.0');
  expect(calls).toBe(1);

  clearAndroidReleaseCache();
  const fallbackFetch = (async (input: RequestInfo | URL) => {
    const url = String(input);
    if (url.includes('android-latest.json')) {
      return new Response('not found', { status: 404 });
    }
    return new Response(
      JSON.stringify([
        {
          tag_name: 'android-v1.4.0',
          draft: false,
          prerelease: false,
          assets: [
            {
              name: 'openwrt-access-v1.4.0.apk',
              browser_download_url:
                'https://github.com/owner/repo/releases/download/android-v1.4.0/openwrt-access-v1.4.0.apk',
            },
          ],
        },
      ]),
      { status: 200 }
    );
  }) as unknown as typeof fetch;

  const fallback = await resolveLatestAndroidRelease({ fetchImpl: fallbackFetch, repo, now: 5000 });
  expect(fallback?.versionName).toBe('1.4.0');
});

test('GET /api/android/latest redirects 302 without auth or database', async () => {
  const apkUrl = `https://github.com/${DEFAULT_ANDROID_RELEASE_REPO}/releases/download/android-v1.5.0/openwrt-access-v1.5.0.apk`;
  globalThis.fetch = (async () =>
    new Response(JSON.stringify({ tagName: 'android-v1.5.0', versionName: '1.5.0', apkUrl }), {
      status: 200,
    })) as unknown as typeof fetch;

  const res = await handleApiRequest(new Request('http://localhost:3000/api/android/latest'));
  expect(res.status).toBe(302);
  expect(res.headers.get('Location')).toBe(apkUrl);
  expect(res.headers.get('Cache-Control')).toContain('max-age=300');
});
