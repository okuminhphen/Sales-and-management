import { intakeResult, type IntakeResult, type Usage } from "./assistant.contract.js";
import { fold, unsafeCopy, unsafeQuestion } from "./copy.js";
import { DesignerFailed } from "./store-designer.js";

const choices = [
    { industryCode: "fashion", label: "Thời trang và phụ kiện" },
    { industryCode: "electronics", label: "Điện tử" },
    { industryCode: "furniture", label: "Nội thất" },
    { industryCode: "general", label: "Hàng tiêu dùng hoặc nhiều ngành" },
] as const;

// A generic category can belong to several solutions. Do not infer the goods from the audience.
const generic = /\b(?:dong ho|phu kien|do deo(?: tay)?|do dung|qua tang|(?:do|mon|hang) cho (?:nha|gia dinh)|shop online|ban online)\b/g;
const startingOut = /\b(?:chua biet (?:lam sao|bat dau tu dau)|muon dang (?:len )?ban)\b/g;
const filler = /\b(?:ben minh|cua hang|shop|tiem|mo|minh|tui|toi|em|chi|co|may|ban|lam|cho|nha|moi|nhe|giup|ho|gium|dung|len|trang|dc|ko|online|va|voi|ma|a|muon)\b/g;

// A visual preference describes the page, not what the shop sells.
const styling = /\b(?:decor|giao dien|phong cach|don gian|nhe(?: nhang)?|dep|sang(?: trong)?|toi gian|thich|chon|mau|tong|tone|nen)\b/g;
const colours = /\b(?:xanh(?: la| duong| bien| reu| lam)?|hong|do|den|vang|tim|be|trang sua|(?:nen|mau|tong|tone) kem)\b/g;

function onlyGeneric(description: string) {
    // "Vậy thôi" is conversational. Folding it first would also erase "váy" and "thời".
    if (/(?<!\p{L})(?:túi|bàn|máy|dép|đèn)(?!\p{L})/iu.test(description)) return false;
    const words = fold(description.replace(/(?<!\p{L})(?:vậy|thôi)(?!\p{L})/giu, " "));
    const rest = words.replace(generic, " ");
    if (rest === words) return false;
    const remaining = rest.replace(startingOut, " ").replace(colours, " ").replace(styling, " ").replace(filler, " ");
    return !/[a-z0-9]/.test(remaining);
}

export function readIntake(description: string, raw: unknown, usage: Usage | null = null): IntakeResult {
    const result = intakeResult.parse(raw);
    const unsafe = result.outcome === "question"
        ? unsafeQuestion(result.question, description) || result.choices.some(c => unsafeCopy(c.label, description))
        : unsafeCopy(result.reason, description);
    if (unsafe) throw new DesignerFailed("INVALID_PROPOSAL", usage);
    if (result.outcome !== "suggestion") return result;
    const words = fold(description);
    if (onlyGeneric(description)) {
        return { outcome: "question", question: "Bạn bán mặt hàng nào là chính?", choices: [...choices] };
    }
    const name = result.name && words.includes(fold(result.name)) && !unsafeCopy(result.name, description) ? result.name : null;
    return { ...result, name };
}
