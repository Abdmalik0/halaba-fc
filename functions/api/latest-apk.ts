/**
 * Cloudflare Pages Function: /api/latest-apk
 * Resolves the latest Android APK build from GitHub Releases (Abdmalik0/halaba-fc),
 * supporting both public repositories and private repositories (via optional GITHUB_TOKEN
 * with asset streaming on ?download=1), and compares/falls back to the GitHub Actions
 * published /apk-manifest.json when GitHub Releases is unavailable.
 */

interface ApkInfo {
  downloadUrl: string;
  fileName: string;
  version: string;
  sizeBytes: number;
  sizeFormatted: string;
  publishedAt: string;
  source: 'github-release' | 'github-actions-manifest' | 'fallback';
  cachedAt: number;
  fromCache?: boolean;
  githubAssetApiUrl?: string;
}

interface PagesAssetsFetcher {
  fetch: (input: Request | string) => Promise<Response>;
}

interface LatestApkEnv {
  ASSETS?: PagesAssetsFetcher;
  GITHUB_REPO?: string;
  GITHUB_TOKEN?: string;
}

const DEFAULT_GITHUB_REPO = 'Abdmalik0/halaba-fc';
const CACHE_TTL_MS = 60 * 1000; // 1 minute cache so new GitHub builds appear quickly

// In-isolate cache keyed by resolved origin + repo
let cachedApkInfo: ApkInfo | null = null;
let cachedRepoKey = '';

function toTimestamp(isoOrDate?: string): number {
  if (!isoOrDate) return 0;
  const parsed = Date.parse(isoOrDate);
  return Number.isFinite(parsed) ? parsed : 0;
}

function formatSize(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0.0 MB';
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function buildPublicApkPayload(info: ApkInfo, extras: Record<string, unknown> = {}) {
  const { githubAssetApiUrl: _internalAssetUrl, ...publicInfo } = info;
  return {
    success: true,
    ...publicInfo,
    ...extras,
  };
}

async function fetchGitHubReleaseApk(
  repo: string,
  origin: string,
  githubToken?: string
): Promise<ApkInfo | null> {
  const headers: Record<string, string> = {
    'User-Agent': 'HalabaCityFC-App',
    Accept: 'application/vnd.github+json',
  };
  if (githubToken) {
    headers.Authorization = `Bearer ${githubToken}`;
  }

  try {
    const ghRes = await fetch(`https://api.github.com/repos/${repo}/releases?per_page=10`, {
      headers,
    });
    if (!ghRes.ok) {
      return null;
    }

    const releases = (await ghRes.json()) as any[];
    if (!Array.isArray(releases) || releases.length === 0) {
      return null;
    }

    // Check repo visibility when authenticated so private release assets are proxied cleanly
    let isPrivateRepo = false;
    if (githubToken) {
      try {
        const repoRes = await fetch(`https://api.github.com/repos/${repo}`, { headers });
        if (repoRes.ok) {
          const repoMeta: any = await repoRes.json();
          isPrivateRepo = Boolean(repoMeta?.private);
        }
      } catch {
        isPrivateRepo = true;
      }
    }

    for (const rel of releases) {
      if (rel?.draft) continue;
      const assets = Array.isArray(rel?.assets) ? rel.assets : [];
      const apkAssets = assets.filter(
        (a: any) => typeof a?.name === 'string' && a.name.toLowerCase().endsWith('.apk')
      );
      const apkAsset =
        apkAssets.find((a: any) => !a.name.toLowerCase().includes('debug')) || apkAssets[0];

      if (!apkAsset || typeof apkAsset.browser_download_url !== 'string') {
        continue;
      }

      const sizeBytes =
        typeof apkAsset.size === 'number' && apkAsset.size > 0 ? apkAsset.size : 0;
      const version =
        typeof rel.tag_name === 'string' && rel.tag_name.trim()
          ? rel.tag_name.trim()
          : typeof rel.name === 'string' && rel.name.trim()
          ? rel.name.trim()
          : 'latest';
      const publishedAt =
        apkAsset.updated_at || rel.published_at || rel.created_at || new Date().toISOString();

      const useProxy = Boolean(githubToken && isPrivateRepo && apkAsset.url);
      const downloadUrl = useProxy
        ? new URL('/api/latest-apk?download=1', origin).toString()
        : apkAsset.browser_download_url;

      return {
        downloadUrl,
        fileName: apkAsset.name,
        version,
        sizeBytes,
        sizeFormatted: formatSize(sizeBytes),
        publishedAt,
        source: 'github-release',
        cachedAt: Date.now(),
        ...(useProxy ? { githubAssetApiUrl: apkAsset.url } : {}),
      };
    }
  } catch (err: any) {
    console.warn('[LatestAPK] Error querying GitHub Releases:', err?.message || err);
  }

  return null;
}

async function fetchManifestApk(
  origin: string,
  assets?: PagesAssetsFetcher
): Promise<ApkInfo | null> {
  try {
    const manifestUrl = new URL('/apk-manifest.json', origin).toString();
    const manifestRes = assets
      ? await assets.fetch(new Request(manifestUrl))
      : await fetch(manifestUrl);

    if (!manifestRes.ok) {
      return null;
    }

    const manifest: any = await manifestRes.json();
    const rawFileName =
      typeof manifest?.fileName === 'string' && manifest.fileName.trim()
        ? manifest.fileName.trim()
        : 'HalabaCityFC-v1.0-release.apk';
    const rawDownloadUrl =
      typeof manifest?.downloadUrl === 'string' && manifest.downloadUrl.trim()
        ? manifest.downloadUrl.trim()
        : '';

    if (
      rawFileName.toLowerCase().includes('debug') ||
      rawDownloadUrl.toLowerCase().includes('debug')
    ) {
      return null;
    }

    const resolvedDownloadUrl = rawDownloadUrl
      ? rawDownloadUrl.startsWith('http')
        ? rawDownloadUrl
        : new URL(
            rawDownloadUrl.startsWith('/') ? rawDownloadUrl : `/${rawDownloadUrl}`,
            origin
          ).toString()
      : new URL(`/${rawFileName}`, origin).toString();

    const sizeBytes =
      typeof manifest?.sizeBytes === 'number' && manifest.sizeBytes > 0
        ? manifest.sizeBytes
        : 0;
    const sizeFormatted =
      typeof manifest?.sizeFormatted === 'string' && manifest.sizeFormatted.trim()
        ? manifest.sizeFormatted.trim()
        : sizeBytes > 0
        ? formatSize(sizeBytes)
        : 'Release APK';

    return {
      downloadUrl: resolvedDownloadUrl,
      fileName: rawFileName,
      version:
        typeof manifest?.version === 'string' && manifest.version.trim()
          ? manifest.version.trim()
          : 'latest',
      sizeBytes,
      sizeFormatted,
      publishedAt:
        typeof manifest?.publishedAt === 'string' && manifest.publishedAt.trim()
          ? manifest.publishedAt.trim()
          : new Date(0).toISOString(),
      source: 'github-actions-manifest',
      cachedAt: Date.now(),
    };
  } catch (err: any) {
    console.warn('[LatestAPK] Error reading /apk-manifest.json:', err?.message || err);
    return null;
  }
}

async function serveApkDownload(
  apk: ApkInfo,
  repo: string,
  githubToken?: string
): Promise<Response> {
  if (apk.githubAssetApiUrl && githubToken) {
    try {
      const assetRes = await fetch(apk.githubAssetApiUrl, {
        headers: {
          Authorization: `Bearer ${githubToken}`,
          'User-Agent': 'HalabaCityFC-App',
          Accept: 'application/octet-stream',
        },
        redirect: 'follow',
      });

      if (assetRes.ok && assetRes.body) {
        const headers = new Headers();
        headers.set(
          'Content-Type',
          assetRes.headers.get('content-type') || 'application/vnd.android.package-archive'
        );
        headers.set(
          'Content-Disposition',
          `attachment; filename="${apk.fileName.replace(/"/g, '')}"`
        );
        headers.set('Cache-Control', 'public, max-age=300');
        const contentLength = assetRes.headers.get('content-length');
        if (contentLength) {
          headers.set('Content-Length', contentLength);
        }
        return new Response(assetRes.body, { status: 200, headers });
      }
    } catch (err: any) {
      console.warn('[LatestAPK] Failed streaming private GitHub APK asset:', err?.message || err);
    }
    return Response.redirect(`https://github.com/${repo}/releases/latest`, 302);
  }

  return Response.redirect(apk.downloadUrl, 302);
}

export async function onRequestGet(context: {
  request: Request;
  env?: LatestApkEnv;
}): Promise<Response> {
  const url = new URL(context.request.url);
  const shouldDownload =
    url.searchParams.get('download') === '1' || url.searchParams.get('download') === 'true';
  const forceRefresh = url.searchParams.get('refresh') === '1';
  const now = Date.now();

  const repo = (context.env?.GITHUB_REPO || DEFAULT_GITHUB_REPO).trim();
  const githubToken = context.env?.GITHUB_TOKEN?.trim() || undefined;
  const cacheKey = `${url.origin}|${repo}|${Boolean(githubToken)}`;

  const jsonHeaders = {
    'Content-Type': 'application/json',
    'Access-Control-Allow-Origin': '*',
    'Cache-Control': 'public, max-age=60, s-maxage=60',
  };

  const defaultApk: ApkInfo = {
    downloadUrl: `https://github.com/${repo}/releases/latest/download/HalabaCityFC-v1.0-release.apk`,
    fileName: 'HalabaCityFC-v1.0-release.apk',
    version: 'latest',
    sizeBytes: 0,
    sizeFormatted: 'Release APK',
    publishedAt: new Date(0).toISOString(),
    source: 'fallback',
    cachedAt: now,
  };

  if (
    !forceRefresh &&
    cachedApkInfo &&
    cachedRepoKey === cacheKey &&
    now - cachedApkInfo.cachedAt < CACHE_TTL_MS
  ) {
    if (shouldDownload) {
      return serveApkDownload(cachedApkInfo, repo, githubToken);
    }
    return new Response(
      JSON.stringify(buildPublicApkPayload(cachedApkInfo, { fromCache: true })),
      { status: 200, headers: jsonHeaders }
    );
  }

  const [githubApk, manifestApk] = await Promise.all([
    fetchGitHubReleaseApk(repo, url.origin, githubToken),
    fetchManifestApk(url.origin, context.env?.ASSETS),
  ]);

  let resolvedApk: ApkInfo = defaultApk;
  if (githubApk && manifestApk) {
    resolvedApk =
      toTimestamp(githubApk.publishedAt) >= toTimestamp(manifestApk.publishedAt)
        ? githubApk
        : manifestApk;
  } else if (githubApk) {
    resolvedApk = githubApk;
  } else if (manifestApk) {
    resolvedApk = manifestApk;
  }

  cachedApkInfo = resolvedApk;
  cachedRepoKey = cacheKey;

  if (shouldDownload) {
    return serveApkDownload(resolvedApk, repo, githubToken);
  }

  return new Response(JSON.stringify(buildPublicApkPayload(resolvedApk)), {
    status: 200,
    headers: jsonHeaders,
  });
}

export const onRequest = onRequestGet;
