/** An error whose message is safe to show to the administrator (Romanian). */
export class AdminError extends Error {
  constructor(
    message: string,
    readonly field?: string,
    readonly caseId?: string,
  ) {
    super(message);
  }
}
