export interface AccountLinks {
  settings?: { label: string; url: string };
  download?: string;
}

// Real account pages, picked by hand. Apps not listed fall back to the policy page.
const LINKS: Record<string, AccountLinks> = {
  spotify: {
    settings: { label: "Open Spotify privacy settings", url: "https://www.spotify.com/account/privacy/" },
    download: "https://www.spotify.com/account/privacy/"
  },
  github: {
    settings: { label: "Open GitHub Copilot settings", url: "https://github.com/settings/copilot" },
    download: "https://github.com/settings/admin"
  },
  reddit: {
    settings: { label: "Open Reddit privacy settings", url: "https://www.reddit.com/settings/privacy" },
    download: "https://www.reddit.com/settings/data-request"
  },
  x: {
    settings: { label: "Open X privacy settings", url: "https://x.com/settings/privacy_and_safety" },
    download: "https://x.com/settings/download_your_data"
  },
  twitter: {
    settings: { label: "Open X privacy settings", url: "https://x.com/settings/privacy_and_safety" },
    download: "https://x.com/settings/download_your_data"
  },
  linkedin: {
    settings: { label: "Open LinkedIn data privacy settings", url: "https://www.linkedin.com/mypreferences/d/categories/privacy" },
    download: "https://www.linkedin.com/mypreferences/d/download-my-data"
  },
  openai: {
    settings: { label: "Open the OpenAI privacy portal", url: "https://privacy.openai.com/" },
    download: "https://privacy.openai.com/"
  }
};

export function accountLinksFor(serviceId: string): AccountLinks {
  return LINKS[serviceId.toLowerCase()] ?? {};
}
