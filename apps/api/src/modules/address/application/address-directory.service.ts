import { reportDependencyFailure } from "../../../observability/dependency-failure.js";

/** Administrative divisions as returned by the shipping provider (opaque to this module). */
export type AddressDivision = Readonly<Record<string, unknown>>;

/** Port for the external address master-data provider (GHN today). */
export interface AddressDirectoryProvider {
    provinces: () => Promise<readonly AddressDivision[]>;
    districts: (provinceId: number) => Promise<readonly AddressDivision[]>;
    wards: (districtId: number) => Promise<readonly AddressDivision[]>;
}

export type AddressDirectoryResult =
    | { kind: "divisions"; divisions: readonly AddressDivision[] }
    | { kind: "address_unavailable" };

type CacheEntry = { expiresAt: number; divisions: readonly AddressDivision[] };

const DEFAULT_TTL_MS = 12 * 60 * 60 * 1000;
const MAX_CACHE_ENTRIES = 2_000;

/**
 * Master data changes rarely, while the endpoints are public. Caching successful lookups
 * keeps provider quota and latency bounded; failures are never cached.
 */
export class AddressDirectoryService {
    private readonly cache = new Map<string, CacheEntry>();

    constructor(private readonly dependencies: {
        provider: AddressDirectoryProvider;
        ttlMs?: number;
        now?: () => number;
    }) {}

    provinces(): Promise<AddressDirectoryResult> {
        return this.lookup("provinces", () => this.dependencies.provider.provinces());
    }

    districts(provinceId: number): Promise<AddressDirectoryResult> {
        return this.lookup(`districts:${provinceId}`, () => this.dependencies.provider.districts(provinceId));
    }

    wards(districtId: number): Promise<AddressDirectoryResult> {
        return this.lookup(`wards:${districtId}`, () => this.dependencies.provider.wards(districtId));
    }

    private async lookup(key: string, load: () => Promise<readonly AddressDivision[]>): Promise<AddressDirectoryResult> {
        const now = (this.dependencies.now ?? Date.now)();
        const cached = this.cache.get(key);
        if (cached && cached.expiresAt > now) return { kind: "divisions", divisions: cached.divisions };
        try {
            const divisions = await load();
            if (this.cache.size >= MAX_CACHE_ENTRIES) this.cache.clear();
            this.cache.set(key, { expiresAt: now + (this.dependencies.ttlMs ?? DEFAULT_TTL_MS), divisions });
            return { kind: "divisions", divisions };
        } catch (error) {
            reportDependencyFailure("address.directory", error);
            return { kind: "address_unavailable" };
        }
    }
}
