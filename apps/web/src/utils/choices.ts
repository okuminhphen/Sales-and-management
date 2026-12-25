/** One thing a customer chose, for example Cỡ: M. A product with a single SKU has none. */
export type Choice = { code: string; label: string; value: string };

export const choiceText = (choices: readonly Choice[]): string => choices.map(({ label, value }) => `${label}: ${value}`).join(" · ");

export const parseChoices = (value: unknown): Choice[] | null => {
  if (!Array.isArray(value)) return null;
  const choices = value.map((item: Partial<Choice> | null) => ({ code: item?.code, label: item?.label, value: item?.value }));
  return choices.every((choice): choice is Choice => Object.values(choice).every((text) => typeof text === "string" && text !== "")) ? choices : null;
};
