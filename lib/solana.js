const ALPHABET = "123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz";
const BASE58_INDEX = new Map([...ALPHABET].map((character, index) => [character, index]));

export function decodeBase58Address(address) {
  if (typeof address !== "string" || address.length < 32 || address.length > 44) return null;

  let value = 0n;
  for (const character of address) {
    const digit = BASE58_INDEX.get(character);
    if (digit === undefined) return null;
    value = value * 58n + BigInt(digit);
  }

  let bytes = 0;
  while (value > 0n) {
    bytes += 1;
    value >>= 8n;
  }
  for (const character of address) {
    if (character !== "1") break;
    bytes += 1;
  }

  return bytes === 32 ? address : null;
}

export function isSolanaAddress(address) {
  return decodeBase58Address(address) !== null;
}
