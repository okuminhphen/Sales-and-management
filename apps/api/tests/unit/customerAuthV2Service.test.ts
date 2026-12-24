import { describe, expect, it, vi } from "vitest";
import {
    CustomerAuthV2Service,
    type CustomerAuthV2Repository,
    type PasswordHasher,
    type VerificationTokenGateway,
} from "../../src/modules/identity-access/application/customer-auth-v2.service.js";

/** Fixtures without a shop land in happyshop, the first shop of every database. */
const happyshop = { storeId: "1" };

const passwordHasher: PasswordHasher = {
    hash: vi.fn(async (value: string) => `hash:${value}`),
    compare: vi.fn(async (value: string, hash: string) => hash === `hash:${value}`),
};

const createVerificationGateway = (): VerificationTokenGateway => ({
    claim: vi.fn(async () => ({ success: true } as const)),
    release: vi.fn(async () => true),
    finalize: vi.fn(async () => true),
});

const createRepository = (): CustomerAuthV2Repository => ({
    registerVerifiedCustomer: vi.fn(async () => ({
        kind: "created" as const,
        accountId: "9007199254740993",
        customerId: "9007199254740994",
    })),
    findCredentialByEmailOrPhone: vi.fn(async () => null),
    openProfile: vi.fn(async () => ({ customerId: "9007199254740995", customerStatus: "active" as const })),
    recordSuccessfulLogin: vi.fn(async () => undefined),
});

describe("CustomerAuthV2Service", () => {
    it("allows an explicitly configured local registration without an email verification token", async () => {
        const verificationGateway = createVerificationGateway();
        const repository = createRepository();
        const service = new CustomerAuthV2Service({
            repository,
            verificationGateway,
            passwordHasher,
            emailVerificationRequired: false,
        });

        const result = await service.register(happyshop, {
            email: "local@example.test",
            phone: "0901234567",
            username: "local-user",
            password: "password123",
        });

        expect(result.kind).toBe("registered");
        expect(verificationGateway.claim).not.toHaveBeenCalled();
        expect(verificationGateway.finalize).not.toHaveBeenCalled();
        expect(verificationGateway.release).not.toHaveBeenCalled();
    });

    it("claims the normalized-email OTP before creating an Account/Customer and finalizes it only after commit", async () => {
        const verificationGateway = createVerificationGateway();
        const repository = createRepository();
        const service = new CustomerAuthV2Service({ repository, verificationGateway, passwordHasher });

        const result = await service.register(happyshop, {
            email: "  Mai.Nguyen@Example.Test ",
            phone: "0901234567",
            username: "Mai Nguyen",
            password: "password123",
            emailVerificationToken: "verification-token",
        });

        expect(result).toEqual({
            kind: "registered",
            accountId: "9007199254740993",
            customerId: "9007199254740994",
        });
        expect(verificationGateway.claim).toHaveBeenCalledWith("verification-token", "mai.nguyen@example.test");
        expect(repository.registerVerifiedCustomer).toHaveBeenCalledWith(happyshop, {
            email: "mai.nguyen@example.test",
            phone: "0901234567",
            username: "Mai Nguyen",
            passwordHash: "hash:password123",
        });
        expect(verificationGateway.finalize).toHaveBeenCalledWith("verification-token");
        expect(verificationGateway.release).not.toHaveBeenCalled();
    });

    it("releases a claimed OTP when the database rejects a duplicate email", async () => {
        const verificationGateway = createVerificationGateway();
        const repository = createRepository();
        vi.mocked(repository.registerVerifiedCustomer).mockResolvedValueOnce({ kind: "email_already_exists" });
        const service = new CustomerAuthV2Service({ repository, verificationGateway, passwordHasher });

        const result = await service.register(happyshop, {
            email: "customer@example.test",
            phone: "0901234567",
            username: "customer",
            password: "password123",
            emailVerificationToken: "verification-token",
        });

        expect(result).toEqual({ kind: "email_already_exists" });
        expect(verificationGateway.release).toHaveBeenCalledWith("verification-token");
        expect(verificationGateway.finalize).not.toHaveBeenCalled();
    });

    it("returns one opaque failure for wrong password and inactive account", async () => {
        const verificationGateway = createVerificationGateway();
        const repository = createRepository();
        vi.mocked(repository.findCredentialByEmailOrPhone)
            .mockResolvedValueOnce({
                accountId: "9007199254740993",
                email: "customer@example.test",
                passwordHash: "hash:wrong-password",
                accountStatus: "active",
                profile: { customerId: "9007199254740994", customerStatus: "active" },
                role: { code: "CUSTOMER", name: "Khách hàng" },
            })
            .mockResolvedValueOnce({
                accountId: "9007199254740993",
                email: "customer@example.test",
                passwordHash: "hash:password123",
                accountStatus: "locked",
                profile: { customerId: "9007199254740994", customerStatus: "active" },
                role: { code: "CUSTOMER", name: "Khách hàng" },
            });
        const service = new CustomerAuthV2Service({ repository, verificationGateway, passwordHasher });

        await expect(service.login(happyshop, { emailOrPhone: "customer@example.test", password: "password123" }))
            .resolves.toEqual({ kind: "invalid_credentials" });
        await expect(service.login(happyshop, { emailOrPhone: "customer@example.test", password: "password123" }))
            .resolves.toEqual({ kind: "invalid_credentials" });
        expect(repository.recordSuccessfulLogin).not.toHaveBeenCalled();
    });

    it("refuses a customer whose profile in this shop is closed", async () => {
        const repository = createRepository();
        const service = new CustomerAuthV2Service({ repository, verificationGateway: createVerificationGateway(), passwordHasher });
        for (const customerStatus of ["inactive", "anonymized"] as const) {
            vi.mocked(repository.findCredentialByEmailOrPhone).mockResolvedValueOnce({
                accountId: "9007199254740993", email: "customer@example.test", passwordHash: "hash:password123",
                accountStatus: "active", profile: { customerId: "9007199254740994", customerStatus }, role: { code: "CUSTOMER", name: "Khách hàng" },
            });
            await expect(service.login({ storeId: "7" }, { emailOrPhone: "customer@example.test", password: "password123" }))
                .resolves.toEqual({ kind: "invalid_credentials" });
        }
        expect(repository.openProfile).not.toHaveBeenCalled();
        expect(repository.recordSuccessfulLogin).not.toHaveBeenCalled();
    });

    it("opens the profile of a new shop only after the right password", async () => {
        const repository = createRepository();
        vi.mocked(repository.findCredentialByEmailOrPhone).mockResolvedValue({
            accountId: "9007199254740993", email: "customer@example.test", passwordHash: "hash:password123",
            accountStatus: "active", profile: null, role: { code: "CUSTOMER", name: "Khách hàng" },
        });
        const service = new CustomerAuthV2Service({ repository, verificationGateway: createVerificationGateway(), passwordHasher });
        const login = (password: string) => service.login({ storeId: "7" }, { emailOrPhone: "customer@example.test", password });

        await expect(login("wrong-password")).resolves.toEqual({ kind: "invalid_credentials" });
        expect(repository.openProfile).not.toHaveBeenCalled();
        await expect(login("password123")).resolves.toMatchObject({ kind: "authenticated", customerId: "9007199254740995" });
        expect(repository.openProfile).toHaveBeenCalledExactlyOnceWith({ storeId: "7" }, "9007199254740993");

        vi.mocked(repository.openProfile).mockRejectedValueOnce(new Error("database details"));
        await expect(login("password123")).resolves.toEqual({ kind: "authentication_unavailable" });
        expect(repository.recordSuccessfulLogin).toHaveBeenCalledOnce();
    });
});
