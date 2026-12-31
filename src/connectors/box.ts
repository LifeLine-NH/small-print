import fs from "node:fs";
import path from "node:path";
import { DEFAULT_RED_LINES_MD, parseRedLinesMarkdown } from "../core/redlines.js";
import type {
  ChangeRecord,
  DigestRecord,
  OptOutAction,
  PolicyDocType,
  PolicySnapshot,
  RedLinesConfig,
  RunLogEntry,
  ServiceSpec
} from "../core/types.js";
import type { FetchLike } from "../sources/fetcher.js";

export interface EvidenceStore {
  readonly mode: "box_connector" | "local_fake_box";
  readWatchlist(defaultServices: ServiceSpec[]): Promise<ServiceSpec[]>;
  readRedLines(): Promise<RedLinesConfig>;
  writeRedLines(markdown: string): Promise<string>;
  getLatestSnapshot(serviceId: string, docType: PolicyDocType): Promise<PolicySnapshot | null>;
  saveSnapshot(snapshot: PolicySnapshot): Promise<string>;
  saveDiffBundle(change: ChangeRecord): Promise<string>;
  saveOptOutLetter(action: OptOutAction): Promise<string>;
  saveDigest(digest: DigestRecord, audioBuffer?: Buffer): Promise<{ markdownPath: string; audioPath?: string }>;
  listSnapshots(serviceId?: string): Promise<PolicySnapshot[]>;
  listChanges(serviceId?: string): Promise<ChangeRecord[]>;
  getLatestDigest(): Promise<DigestRecord | null>;
  readDigestAudio(weekId: string): Promise<Buffer | null>;
  saveRunLog(entry: RunLogEntry): Promise<string>;
  getLatestRunLog(): Promise<RunLogEntry | null>;
  listRunLogs(): Promise<RunLogEntry[]>;
  readStoredFile(relativePath: string): Promise<string | null>;
}

export function formatSnapshotMarkdown(snapshot: PolicySnapshot): string {
  return [
    "---",
    `serviceId: ${snapshot.serviceId}`,
    `serviceName: ${snapshot.serviceName}`,
    `docType: ${snapshot.docType}`,
    `url: ${snapshot.url}`,
    `effectiveDate: ${snapshot.effectiveDate}`,
    `fetchedAt: ${snapshot.fetchedAt}`,
    `sourceType: ${snapshot.sourceType}`,
    `sha256: ${snapshot.sha256}`,
    ...(snapshot.commitUrl ? [`commitUrl: ${snapshot.commitUrl}`] : []),
    ...(snapshot.otaRepo ? [`otaRepo: ${snapshot.otaRepo}`] : []),
    ...(snapshot.otaPath ? [`otaPath: ${snapshot.otaPath}`] : []),
    "---",
    "",
    snapshot.cleanText
  ].join("\n");
}

export function parseSnapshotMarkdown(raw: string, boxPath?: string): PolicySnapshot | null {
  const match = raw.match(/^---\n([\s\S]*?)\n---\n\n?([\s\S]*)$/);
  if (!match) return null;
  const meta: Record<string, string> = {};
  for (const line of match[1].split("\n")) {
    const idx = line.indexOf(":");
    if (idx > 0) {
      meta[line.slice(0, idx).trim()] = line.slice(idx + 1).trim();
    }
  }
  if (!meta.serviceId || !meta.docType || !meta.sha256) return null;
  return {
    serviceId: meta.serviceId,
    serviceName: meta.serviceName ?? meta.serviceId,
    docType: meta.docType as PolicyDocType,
    url: meta.url ?? "",
    effectiveDate: meta.effectiveDate ?? "",
    fetchedAt: meta.fetchedAt ?? "",
    sourceType: (meta.sourceType as PolicySnapshot["sourceType"]) ?? "live",
    sha256: meta.sha256,
    commitUrl: meta.commitUrl || undefined,
    otaRepo: meta.otaRepo || undefined,
    otaPath: meta.otaPath || undefined,
    cleanText: match[2],
    boxPath
  };
}

/**
 * Local filesystem mirror of the exact `/SmallPrint/...` Box folder hierarchy.
 * Enables zero-key offline development and deterministic automated tests.
 */
export class LocalFakeBoxStore implements EvidenceStore {
  readonly mode = "local_fake_box" as const;
  private readonly baseDir: string;

  constructor(baseDir: string) {
    this.baseDir = path.resolve(baseDir);
    fs.mkdirSync(path.join(this.baseDir, "SmallPrint"), { recursive: true });
  }

  private fullPath(rel: string): string {
    const normalized = rel.replace(/^\/+/, "");
    return path.join(this.baseDir, normalized);
  }

  private writeFile(rel: string, content: string | Buffer): string {
    const target = this.fullPath(rel);
    fs.mkdirSync(path.dirname(target), { recursive: true });
    fs.writeFileSync(target, content);
    return `/${rel.replace(/^\/+/, "")}`;
  }

  async readWatchlist(defaultServices: ServiceSpec[]): Promise<ServiceSpec[]> {
    const target = this.fullPath("SmallPrint/watchlist.json");
    if (!fs.existsSync(target)) {
      this.writeFile("SmallPrint/watchlist.json", JSON.stringify(defaultServices, null, 2));
      return defaultServices;
    }
    try {
      return JSON.parse(fs.readFileSync(target, "utf8")) as ServiceSpec[];
    } catch {
      return defaultServices;
    }
  }

  async readRedLines(): Promise<RedLinesConfig> {
    const target = this.fullPath("SmallPrint/my-red-lines.md");
    if (!fs.existsSync(target)) {
      this.writeFile("SmallPrint/my-red-lines.md", DEFAULT_RED_LINES_MD);
      return parseRedLinesMarkdown(DEFAULT_RED_LINES_MD);
    }
    return parseRedLinesMarkdown(fs.readFileSync(target, "utf8"));
  }

  async writeRedLines(markdown: string): Promise<string> {
    return this.writeFile("SmallPrint/my-red-lines.md", markdown);
  }

  async saveSnapshot(snapshot: PolicySnapshot): Promise<string> {
    const rel = `SmallPrint/policies/${snapshot.serviceId}/${snapshot.docType}/${snapshot.effectiveDate}_${snapshot.sha256.slice(0, 8)}.md`;
    const boxPath = this.writeFile(rel, formatSnapshotMarkdown(snapshot));
    return boxPath;
  }

  async getLatestSnapshot(serviceId: string, docType: PolicyDocType): Promise<PolicySnapshot | null> {
    const dir = this.fullPath(`SmallPrint/policies/${serviceId}/${docType}`);
    if (!fs.existsSync(dir)) return null;
    const files = fs
      .readdirSync(dir)
      .filter((f) => f.endsWith(".md"))
      .sort();
    if (files.length === 0) return null;
    const latest = files[files.length - 1];
    const rel = `/SmallPrint/policies/${serviceId}/${docType}/${latest}`;
    return parseSnapshotMarkdown(fs.readFileSync(path.join(dir, latest), "utf8"), rel);
  }

  async saveDiffBundle(change: ChangeRecord): Promise<string> {
    const rel = `SmallPrint/diffs/${change.serviceId}/${change.effectiveDate}_${change.diffHash.slice(0, 8)}.json`;
    return this.writeFile(rel, JSON.stringify(change, null, 2));
  }

  async saveOptOutLetter(action: OptOutAction): Promise<string> {
    const rel = `SmallPrint/Action-Required/${action.effectiveDate}_${action.serviceId}_${action.docType}_opt-out.md`;
    return this.writeFile(rel, action.letterMarkdown);
  }

  async saveDigest(
    digest: DigestRecord,
    audioBuffer?: Buffer
  ): Promise<{ markdownPath: string; audioPath?: string }> {
    const markdownPath = this.writeFile(
      `SmallPrint/digests/${digest.weekId}_digest.md`,
      digest.markdown
    );
    let audioPath: string | undefined;
    if (audioBuffer) {
      audioPath = this.writeFile(`SmallPrint/digests/${digest.weekId}_briefing.mp3`, audioBuffer);
    }
    this.writeFile(
      `SmallPrint/digests/${digest.weekId}_digest.json`,
      JSON.stringify({ ...digest, boxPath: markdownPath, audioBoxPath: audioPath }, null, 2)
    );
    return { markdownPath, audioPath };
  }

  async listSnapshots(serviceId?: string): Promise<PolicySnapshot[]> {
    const root = this.fullPath("SmallPrint/policies");
    if (!fs.existsSync(root)) return [];
    const results: PolicySnapshot[] = [];
    const services = serviceId ? [serviceId] : fs.readdirSync(root);

    for (const svc of services) {
      const svcDir = path.join(root, svc);
      if (!fs.existsSync(svcDir) || !fs.statSync(svcDir).isDirectory()) continue;
      for (const docType of fs.readdirSync(svcDir)) {
        const docDir = path.join(svcDir, docType);
        if (!fs.statSync(docDir).isDirectory()) continue;
        for (const file of fs.readdirSync(docDir).filter((f) => f.endsWith(".md")).sort()) {
          const parsed = parseSnapshotMarkdown(
            fs.readFileSync(path.join(docDir, file), "utf8"),
            `/SmallPrint/policies/${svc}/${docType}/${file}`
          );
          if (parsed) results.push(parsed);
        }
      }
    }
    return results;
  }

  async listChanges(serviceId?: string): Promise<ChangeRecord[]> {
    const root = this.fullPath("SmallPrint/diffs");
    if (!fs.existsSync(root)) return [];
    const results: ChangeRecord[] = [];
    const services = serviceId ? [serviceId] : fs.readdirSync(root);

    for (const svc of services) {
      const svcDir = path.join(root, svc);
      if (!fs.existsSync(svcDir) || !fs.statSync(svcDir).isDirectory()) continue;
      for (const file of fs.readdirSync(svcDir).filter((f) => f.endsWith(".json")).sort()) {
        try {
          const parsed = JSON.parse(fs.readFileSync(path.join(svcDir, file), "utf8")) as ChangeRecord;
          results.push(parsed);
        } catch {
          // skip corrupt entry
        }
      }
    }
    return results.sort((a, b) => b.effectiveDate.localeCompare(a.effectiveDate));
  }

  async getLatestDigest(): Promise<DigestRecord | null> {
    const dir = this.fullPath("SmallPrint/digests");
    if (!fs.existsSync(dir)) return null;
    const files = fs
      .readdirSync(dir)
      .filter((f) => f.endsWith("_digest.json"))
      .sort();
    if (files.length === 0) return null;
    return JSON.parse(fs.readFileSync(path.join(dir, files[files.length - 1]), "utf8")) as DigestRecord;
  }

  async readDigestAudio(weekId: string): Promise<Buffer | null> {
    if (!/^[\w-]+$/.test(weekId)) return null;
    const file = this.fullPath(`SmallPrint/digests/${weekId}_briefing.mp3`);
    return fs.existsSync(file) ? fs.readFileSync(file) : null;
  }

  async saveRunLog(entry: RunLogEntry): Promise<string> {
    const existing = await this.listRunLogs();
    const updated = [entry, ...existing].slice(0, 50);
    return this.writeFile("SmallPrint/runs/run-log.json", JSON.stringify(updated, null, 2));
  }

  async listRunLogs(): Promise<RunLogEntry[]> {
    const target = this.fullPath("SmallPrint/runs/run-log.json");
    if (!fs.existsSync(target)) return [];
    try {
      return JSON.parse(fs.readFileSync(target, "utf8")) as RunLogEntry[];
    } catch {
      return [];
    }
  }

  async getLatestRunLog(): Promise<RunLogEntry | null> {
    const logs = await this.listRunLogs();
    return logs[0] ?? null;
  }

  async readStoredFile(relativePath: string): Promise<string | null> {
    const target = this.fullPath(relativePath);
    if (!fs.existsSync(target)) return null;
    return fs.readFileSync(target, "utf8");
  }
}

/**
 * Box API store routed strictly through the Fly Sprites Box Connector gateway.
 * Never reads or sends a raw Box token from the Sprite environment; the Connector
 * injects credentials outside the hardware-isolated VM.
 */
export class BoxConnectorStore implements EvidenceStore {
  readonly mode = "box_connector" as const;
  private readonly connectorBaseUrl: string;
  private readonly fetchImpl: FetchLike;
  private readonly localCache: LocalFakeBoxStore;
  private readonly folderIdCache = new Map<string, string>([["", "0"]]);

  constructor(connectorBaseUrl: string, cacheDir: string, fetchImpl: FetchLike = fetch) {
    this.connectorBaseUrl = connectorBaseUrl.replace(/\/+$/, "");
    this.fetchImpl = fetchImpl;
    this.localCache = new LocalFakeBoxStore(cacheDir);
  }

  private async ensureFolder(folderPath: string): Promise<string> {
    const clean = folderPath.replace(/^\/+|\/+$/g, "");
    if (this.folderIdCache.has(clean)) {
      return this.folderIdCache.get(clean)!;
    }

    const segments = clean.split("/").filter(Boolean);
    let parentId = "0";
    let running = "";

    for (const seg of segments) {
      running = running ? `${running}/${seg}` : seg;
      const cached = this.folderIdCache.get(running);
      if (cached) {
        parentId = cached;
        continue;
      }

      // Check existing items in parent folder
      const listRes = await this.fetchImpl(
        `${this.connectorBaseUrl}/2.0/folders/${parentId}/items?fields=id,name,type&limit=100`
      );
      if (listRes.ok) {
        const data = (await listRes.json()) as {
          entries?: Array<{ id: string; name: string; type: string }>;
        };
        const existing = data.entries?.find((e) => e.type === "folder" && e.name === seg);
        if (existing) {
          this.folderIdCache.set(running, existing.id);
          parentId = existing.id;
          continue;
        }
      }

      // Create folder via Box Connector
      const createRes = await this.fetchImpl(`${this.connectorBaseUrl}/2.0/folders`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: seg, parent: { id: parentId } })
      });
      if (createRes.ok) {
        const created = (await createRes.json()) as { id: string };
        this.folderIdCache.set(running, created.id);
        parentId = created.id;
      }
    }

    return parentId;
  }

  private async uploadFile(boxRelPath: string, content: string | Buffer): Promise<string> {
    const normalized = boxRelPath.replace(/^\/+/, "");
    const dir = path.posix.dirname(normalized);
    const filename = path.posix.basename(normalized);
    const parentId = await this.ensureFolder(dir);

    const form = new FormData();
    form.append("attributes", JSON.stringify({ name: filename, parent: { id: parentId } }));
    const bytes = typeof content === "string" ? Buffer.from(content, "utf8") : content;
    form.append("file", new Blob([new Uint8Array(bytes)]), filename);

    // Upload via Fly Sprites Box Connector (Connector handles OAuth/Bearer token)
    const uploadRes = await this.fetchImpl(`${this.connectorBaseUrl}/upload/files/content`, {
      method: "POST",
      body: form
    });

    if (uploadRes.status === 409) {
      // File already exists -> upload new version to preserve Box version history
      const conflict = (await uploadRes.json()) as {
        context_info?: { conflicts?: { id?: string } };
      };
      const fileId = conflict.context_info?.conflicts?.id;
      if (fileId) {
        const vForm = new FormData();
        vForm.append("attributes", JSON.stringify({ name: filename }));
        vForm.append("file", new Blob([new Uint8Array(bytes)]), filename);
        await this.fetchImpl(`${this.connectorBaseUrl}/upload/files/${fileId}/content`, {
          method: "POST",
          body: vForm
        });
      }
    }

    return `/${normalized}`;
  }

  async readWatchlist(defaultServices: ServiceSpec[]): Promise<ServiceSpec[]> {
    return this.localCache.readWatchlist(defaultServices);
  }

  async readRedLines(): Promise<RedLinesConfig> {
    return this.localCache.readRedLines();
  }

  async writeRedLines(markdown: string): Promise<string> {
    const localPath = await this.localCache.writeRedLines(markdown);
    await this.uploadFile("SmallPrint/my-red-lines.md", markdown);
    return localPath;
  }

  async getLatestSnapshot(serviceId: string, docType: PolicyDocType): Promise<PolicySnapshot | null> {
    return this.localCache.getLatestSnapshot(serviceId, docType);
  }

  async saveSnapshot(snapshot: PolicySnapshot): Promise<string> {
    const boxPath = await this.localCache.saveSnapshot(snapshot);
    await this.uploadFile(boxPath, formatSnapshotMarkdown(snapshot));
    return boxPath;
  }

  async saveDiffBundle(change: ChangeRecord): Promise<string> {
    const boxPath = await this.localCache.saveDiffBundle(change);
    await this.uploadFile(boxPath, JSON.stringify(change, null, 2));
    return boxPath;
  }

  async saveOptOutLetter(action: OptOutAction): Promise<string> {
    const boxPath = await this.localCache.saveOptOutLetter(action);
    await this.uploadFile(boxPath, action.letterMarkdown);
    return boxPath;
  }

  async saveDigest(
    digest: DigestRecord,
    audioBuffer?: Buffer
  ): Promise<{ markdownPath: string; audioPath?: string }> {
    const saved = await this.localCache.saveDigest(digest, audioBuffer);
    await this.uploadFile(saved.markdownPath, digest.markdown);
    if (saved.audioPath && audioBuffer) {
      await this.uploadFile(saved.audioPath, audioBuffer);
    }
    return saved;
  }

  async listSnapshots(serviceId?: string): Promise<PolicySnapshot[]> {
    return this.localCache.listSnapshots(serviceId);
  }

  async listChanges(serviceId?: string): Promise<ChangeRecord[]> {
    return this.localCache.listChanges(serviceId);
  }

  async getLatestDigest(): Promise<DigestRecord | null> {
    return this.localCache.getLatestDigest();
  }

  async readDigestAudio(weekId: string): Promise<Buffer | null> {
    return this.localCache.readDigestAudio(weekId);
  }

  async saveRunLog(entry: RunLogEntry): Promise<string> {
    const localPath = await this.localCache.saveRunLog(entry);
    const content = await this.localCache.readStoredFile(localPath);
    if (content) {
      await this.uploadFile("SmallPrint/runs/run-log.json", content);
    }
    return localPath;
  }

  async listRunLogs(): Promise<RunLogEntry[]> {
    return this.localCache.listRunLogs();
  }

  async getLatestRunLog(): Promise<RunLogEntry | null> {
    return this.localCache.getLatestRunLog();
  }

  async readStoredFile(relativePath: string): Promise<string | null> {
    return this.localCache.readStoredFile(relativePath);
  }
}

export function createEvidenceStore(): EvidenceStore {
  const mode = process.env.STORAGE_MODE ?? (process.env.BOX_CONNECTOR_URL ? "box" : "local");
  const localDir = process.env.LOCAL_BOX_DIR ?? ".local-box";
  if (mode === "box" && process.env.BOX_CONNECTOR_URL) {
    return new BoxConnectorStore(process.env.BOX_CONNECTOR_URL, localDir);
  }
  return new LocalFakeBoxStore(localDir);
}
