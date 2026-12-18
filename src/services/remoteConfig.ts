import type { RemoteAppConfig } from '../types/music';

const PRIMARY_CONFIG_URL =
  'https://api.github.com/repos/eclipse-lab-dev/Hikari-Deck/contents/remote-control/apps-config.json';
const FALLBACK_CONFIG_URL =
  'https://raw.githubusercontent.com/eclipse-lab-dev/Hikari-Deck/main/remote-control/apps-config.json';

export const DEFAULT_REMOTE_CONFIG: RemoteAppConfig = {
  maintenance: false,
  maintenance_message: 'Alisa Beats is undergoing scheduled maintenance. Please check back shortly.',
  announcement: {
    enabled: false,
    title: '',
    message: '',
    url: '',
  },
  features: {
    lyrics_enabled: true,
    local_player_enabled: true,
    charts_enabled: true,
    open_in_app_enabled: true,
  },
};

function parseAlisaWebConfig(raw: unknown): RemoteAppConfig {
  if (!raw || typeof raw !== 'object') return DEFAULT_REMOTE_CONFIG;
  const root = raw as { apps?: { alisa_web?: Partial<RemoteAppConfig> } };
  const node = root.apps?.alisa_web;
  if (!node || typeof node !== 'object') return DEFAULT_REMOTE_CONFIG;

  return {
    maintenance: Boolean(node.maintenance),
    maintenance_message:
      typeof node.maintenance_message === 'string' && node.maintenance_message.trim()
        ? node.maintenance_message
        : DEFAULT_REMOTE_CONFIG.maintenance_message,
    announcement: {
      enabled: Boolean(node.announcement?.enabled),
      title: node.announcement?.title || '',
      message: node.announcement?.message || '',
      url: node.announcement?.url || '',
    },
    features: {
      lyrics_enabled:
        node.features?.lyrics_enabled !== undefined ? Boolean(node.features.lyrics_enabled) : true,
      local_player_enabled:
        node.features?.local_player_enabled !== undefined
          ? Boolean(node.features.local_player_enabled)
          : true,
      charts_enabled:
        node.features?.charts_enabled !== undefined ? Boolean(node.features.charts_enabled) : true,
      open_in_app_enabled:
        node.features?.open_in_app_enabled !== undefined
          ? Boolean(node.features.open_in_app_enabled)
          : true,
    },
  };
}

export async function fetchRemoteAppConfig(): Promise<RemoteAppConfig> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 5000);

  try {
    const primaryRes = await fetch(PRIMARY_CONFIG_URL, {
      headers: { Accept: 'application/vnd.github.raw+json' },
      signal: controller.signal,
    });
    if (primaryRes.ok) {
      const json = await primaryRes.json();
      clearTimeout(timeout);
      return parseAlisaWebConfig(json);
    }
  } catch {
    // Fall through to raw fallback
  }

  try {
    const fallbackRes = await fetch(FALLBACK_CONFIG_URL, {
      signal: controller.signal,
    });
    if (fallbackRes.ok) {
      const json = await fallbackRes.json();
      clearTimeout(timeout);
      return parseAlisaWebConfig(json);
    }
  } catch {
    // Fail open silently
  }

  clearTimeout(timeout);
  return DEFAULT_REMOTE_CONFIG;
}
