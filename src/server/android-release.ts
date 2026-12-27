export const DEFAULT_ANDROID_RELEASE_REPO = 'rezwanahmedratul/openwrt-user-management';
export const ANDROID_LATEST_API_PATH = '/api/android/latest';

const CACHE_TTL_MS = 5 * 60 * 1000;
const FETCH_TIMEOUT_MS = 5000;
const REPO_SLUG_RE = /^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/;
const ANDROID_TAG_RE = /^android-v(\d+)\.(\d+)\.(\d+)(?:-[A-Za-z0-9.-]+)?$/;

export interface ResolvedAndroidRelease {
  apkUrl: string;
  versionName?: string;
  tagName?: string;
}

interface CacheEntry {
  value: ResolvedAndroidRelease;
  expiresAt: number;
}

const releaseCache = new Map<string, CacheEntry>();

export function clearAndroidReleaseCache(): void {
  releaseCache.clear();
}

export function getAndroidReleaseRepo(envValue?: string): string {
  const candidate = (envValue ?? process.env.ANDROID_RELEASE_REPO ?? '').trim();
  if (candidate && REPO_SLUG_RE.test(candidate)) {
    return candidate;
  }
  return DEFAULT_ANDROID_RELEASE_REPO;
}

function isAllowedApkUrl(urlString: unknown, expectedRepo: string): urlString is string {
  if (typeof urlString !== 'string' || !urlString.trim()) return false;
  let parsed: URL;
  try {
    parsed = new URL(urlString);
  } catch {
    return false;
  }
  if (parsed.protocol !== 'https:') return false;
  if (parsed.hostname !== 'github.com') return false;
  const expectedPrefix = `/${expectedRepo}/releases/download/`.toLowerCase();
  if (!parsed.pathname.toLowerCase().startsWith(expectedPrefix)) return false;
  const lowerPath = parsed.pathname.toLowerCase();
  if (!lowerPath.endsWith('.apk') || lowerPath.endsWith('-unsigned.apk')) return false;
  return true;
}

export function parseManifestApkUrl(
  raw: unknown,
  expectedRepo: string
): ResolvedAndroidRelease | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const rec = raw as Record<string, unknown>;
  if (!isAllowedApkUrl(rec.apkUrl, expectedRepo)) return null;
  return {
    apkUrl: rec.apkUrl,
    versionName: typeof rec.versionName === 'string' && rec.versionName.trim() ? rec.versionName.trim() : undefined,
    tagName: typeof rec.tagName === 'string' && rec.tagName.trim() ? rec.tagName.trim() : undefined,
  };
}

function compareSemverTuple(
  a: [number, number, number],
  b: [number, number, number]
): number {
  if (a[0] !== b[0]) return b[0] - a[0];
  if (a[1] !== b[1]) return b[1] - a[1];
  return b[2] - a[2];
}

export function pickLatestReleaseApkUrl(
  rawReleases: unknown,
  expectedRepo: string
): ResolvedAndroidRelease | null {
  if (!Array.isArray(rawReleases)) return null;

  const candidates: Array<{
    version: [number, number, number];
    tagName: string;
    versionName: string;
    apkUrl: string;
  }> = [];

  for (const item of rawReleases) {
    if (!item || typeof item !== 'object' || Array.isArray(item)) continue;
    const rec = item as Record<string, unknown>;
    if (rec.draft === true || rec.prerelease === true) continue;
    const tagName = typeof rec.tag_name === 'string' ? rec.tag_name.trim() : '';
    const match = ANDROID_TAG_RE.exec(tagName);
    if (!match) continue;

    const assets = Array.isArray(rec.assets) ? rec.assets : [];
    const signedAsset = assets.find((asset) => {
      if (!asset || typeof asset !== 'object' || Array.isArray(asset)) return false;
      const a = asset as Record<string, unknown>;
      const name = typeof a.name === 'string' ? a.name.toLowerCase() : '';
      if (!name.endsWith('.apk') || name.endsWith('-unsigned.apk')) return false;
      return isAllowedApkUrl(a.browser_download_url, expectedRepo);
    }) as Record<string, unknown> | undefined;

    if (!signedAsset) continue;

    candidates.push({
      version: [Number(match[1]), Number(match[2]), Number(match[3])],
      tagName,
      versionName: tagName.slice('android-v'.length),
      apkUrl: signedAsset.browser_download_url as string,
    });
  }

  candidates.sort((a, b) => compareSemverTuple(a.version, b.version));
  const best = candidates[0];
  if (!best) return null;

  return {
    apkUrl: best.apkUrl,
    versionName: best.versionName,
    tagName: best.tagName,
  };
}

export async function resolveLatestAndroidRelease(options?: {
  fetchImpl?: typeof fetch;
  repo?: string;
  bypassCache?: boolean;
  now?: number;
}): Promise<ResolvedAndroidRelease | null> {
  const repo = options?.repo ?? getAndroidReleaseRepo();
  const now = options?.now ?? Date.now();
  const fetchFn = options?.fetchImpl ?? globalThis.fetch;

  if (!options?.bypassCache) {
    const cached = releaseCache.get(repo);
    if (cached && cached.expiresAt > now) {
      return cached.value;
    }
  }

  let resolved: ResolvedAndroidRelease | null = null;

  // 1. Primary: rolling android-latest.json manifest
  try {
    const manifestUrl = `https://github.com/${repo}/releases/download/android-latest/android-latest.json`;
    const res = await fetchFn(manifestUrl, {
      headers: { Accept: 'application/json' },
      signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
    });
    if (res.ok) {
      const data: unknown = await res.json();
      resolved = parseManifestApkUrl(data, repo);
    }
  } catch {
    // Fall through to GitHub Releases API scan
  }

  // 2. Fallback: scan /releases for latest non-draft, non-prerelease android-v* signed APK
  if (!resolved) {
    try {
      const releasesUrl = `https://api.github.com/repos/${repo}/releases?per_page=20`;
      const res = await fetchFn(releasesUrl, {
        headers: {
          Accept: 'application/vnd.github+json',
          'User-Agent': 'openwrt-access-manager',
        },
        signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
      });
      if (res.ok) {
        const data: unknown = await res.json();
        resolved = pickLatestReleaseApkUrl(data, repo);
      }
    } catch {
      // Leave resolved as null
    }
  }

  if (resolved) {
    releaseCache.set(repo, {
      value: resolved,
      expiresAt: now + CACHE_TTL_MS,
    });
  }

  return resolved;
}
