export function makeReceiptNumber() {
  return `RCPT-${Date.now()}`;
}
