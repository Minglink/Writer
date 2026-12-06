import type { DatabaseSync } from "node:sqlite";
import type { TrustedDomainInput } from "../../shared/contracts";
import { AppError } from "../errors";

export interface TrustedDomainRecord {
  readonly domain: string;
  readonly providerLabel: string;
  readonly enabled: boolean;
  readonly isBuiltin: boolean;
  readonly createdAt: string;
}

interface DomainRow {
  domain: string;
  provider_label: string;
  enabled: number;
  is_builtin: number;
  created_at: string;
}

export class DomainService {
  constructor(private readonly db: DatabaseSync) {}

  getEnabledDomainSet(): Set<string> {
    const rows = this.db
      .prepare("SELECT domain FROM trusted_llm_domains WHERE enabled = 1")
      .all() as Array<{ domain: string }>;
    return new Set(rows.map((r) => r.domain.toLowerCase()));
  }

  listAll(): TrustedDomainRecord[] {
    const rows = this.db
      .prepare(
        "SELECT * FROM trusted_llm_domains ORDER BY is_builtin DESC, domain ASC"
      )
      .all() as unknown as DomainRow[];
    return rows.map((r) => ({
      domain: r.domain,
      providerLabel: r.provider_label,
      enabled: Boolean(r.enabled),
      isBuiltin: Boolean(r.is_builtin),
      createdAt: r.created_at
    }));
  }

  addDomain(input: TrustedDomainInput): TrustedDomainRecord {
    const now = new Date().toISOString();
    this.db
      .prepare(
        `INSERT INTO trusted_llm_domains (domain, provider_label, enabled, is_builtin, created_at)
         VALUES (?, ?, 1, 0, ?)
         ON CONFLICT(domain) DO UPDATE SET provider_label = excluded.provider_label, enabled = 1`
      )
      .run(input.domain, input.providerLabel, now);
    return this.listAll().find(
      (item) => item.domain.toLowerCase() === input.domain.toLowerCase()
    )!;
  }

  setDomainEnabled(domain: string, enabled: boolean): void {
    this.db
      .prepare("UPDATE trusted_llm_domains SET enabled = ? WHERE domain = ?")
      .run(enabled ? 1 : 0, domain);
  }

  removeDomain(domain: string): void {
    const existing = this.db
      .prepare("SELECT is_builtin FROM trusted_llm_domains WHERE domain = ?")
      .get(domain) as { is_builtin: number } | undefined;
    if (!existing) return;
    if (existing.is_builtin) {
      throw new AppError(
        400,
        "cannot_delete_builtin_domain",
        "内置官方接口域名不可删除，如需禁用可关闭开关。"
      );
    }
    this.db
      .prepare("DELETE FROM trusted_llm_domains WHERE domain = ?")
      .run(domain);
  }
}
