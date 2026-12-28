/** Names and command lines can hold signs that would move the cursor or change colours. */
export const plain = (text: string): string => text.replace(/\p{Cc}/gu, "?");
