import axios, { type AxiosInstance } from "axios";
import type { AddressDirectoryProvider, AddressDivision } from "../../modules/address/application/address-directory.service.js";

export type GhnAddressDirectoryConfig = {
    /** Either the gateway origin or the origin plus `/shiip/public-api`. */
    baseUrl: string;
    token: string;
    timeoutMs: number;
};

const PUBLIC_API_PATH = "/shiip/public-api";

export const normalizeGhnPublicApiUrl = (baseUrl: string): string => {
    const trimmed = baseUrl.trim().replace(/\/+$/, "");
    return trimmed.endsWith(PUBLIC_API_PATH) ? trimmed : `${trimmed}${PUBLIC_API_PATH}`;
};

const divisions = (payload: unknown): readonly AddressDivision[] => {
    const data = (payload as { data?: unknown } | null)?.data;
    if (!Array.isArray(data)) throw new TypeError("GHN master-data response is malformed.");
    return data as AddressDivision[];
};

/** GHN master-data adapter. Requests are bounded by a timeout; no response body is logged. */
export class GhnAddressDirectory implements AddressDirectoryProvider {
    private readonly http: AxiosInstance;

    constructor(config: GhnAddressDirectoryConfig) {
        this.http = axios.create({
            baseURL: normalizeGhnPublicApiUrl(config.baseUrl),
            timeout: config.timeoutMs,
            headers: { Token: config.token, "Content-Type": "application/json" },
        });
    }

    async provinces(): Promise<readonly AddressDivision[]> {
        return divisions((await this.http.get("/master-data/province")).data);
    }

    async districts(provinceId: number): Promise<readonly AddressDivision[]> {
        return divisions((await this.http.get("/master-data/district", { params: { province_id: provinceId } })).data);
    }

    async wards(districtId: number): Promise<readonly AddressDivision[]> {
        return divisions((await this.http.get("/master-data/ward", { params: { district_id: districtId } })).data);
    }
}
